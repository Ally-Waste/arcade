import test from "node:test";
import assert from "node:assert/strict";
import {
  SequenceDirector,
  SEQUENCES,
  composeSequence,
  speedAt,
} from "../src/game/sequences.js";
import { RunnerModel, seededRandom, STEP } from "../src/game/model.js";
const obstacle = (event) => !["bag", "magnet"].includes(event.type);

test("authored phrases preserve rhythm, escape lanes, recovery space, and pickup visibility", () => {
  for (const template of SEQUENCES)
    for (const start of [90, 600, 2200, 10000])
      for (const mirror of [false, true]) {
        const p = composeSequence(template, start, 5, mirror);
        assert.equal(p.beats[0].lane, 1);
        assert.equal(p.beats.at(-1).lane, 1);
        assert.ok(p.spacing / speedAt(p.end) >= 0.88);
        assert.ok((p.nextStart - p.end) / speedAt(p.nextStart) >= 1.5);
        for (const [i, beat] of p.beats.entries()) {
          const hazards = p.events.filter(
            (e) => obstacle(e) && e.distance === beat.distance,
          );
          if (beat.forced) {
            // A forced row fills every lane with the same clearable obstacle.
            assert.equal(hazards.length, 3);
            assert.ok(hazards.every((e) => e.type === (beat.action === "jump" ? "box" : "bar")));
            assert.equal(beat.escape, beat.lane);
          } else {
            assert.ok(!hazards.some((e) => e.lane === beat.escape));
            assert.ok(hazards.length >= 1 && hazards.length <= 2);
          }
          assert.ok(Math.abs(beat.lane - beat.escape) <= 1);
          if (i) assert.ok(Math.abs(beat.lane - p.beats[i - 1].lane) <= 1);
          if (beat.action !== "run")
            assert.ok(hazards.some((e) => e.lane === beat.lane));
        }
        for (const e of p.events) {
          assert.ok([0, 1, 2].includes(e.lane));
          assert.ok(Number.isFinite(e.distance));
          if (!obstacle(e))
            assert.ok(
              !p.events.some(
                (h) =>
                  obstacle(h) &&
                  h.lane === e.lane &&
                  Math.abs(e.distance - h.distance) < 5,
              ),
            );
          if (e.distance > p.end) assert.ok(!obstacle(e));
        }
        assert.equal(new Set(p.events.map((e) => e.id)).size, p.events.length);
      }
});

test("seeded director teaches in order, unlocks all patterns, and avoids consecutive repeats", () => {
  for (let seed = 0; seed < 60; seed++) {
    const a = new SequenceDirector(seededRandom(seed)),
      b = new SequenceDirector(seededRandom(seed));
    const phrases = Array.from({ length: 60 }, () => a.next());
    assert.deepEqual(
      phrases,
      Array.from({ length: 60 }, () => b.next()),
    );
    assert.deepEqual(
      phrases.slice(0, 3).map((p) => p.template),
      ["weave", "jumps", "slides"],
    );
    assert.equal(
      new Set(phrases.slice(0, 12).map((p) => p.template)).size,
      SEQUENCES.length,
    );
    for (let i = 1; i < phrases.length; i++) {
      assert.notEqual(phrases[i].template, phrases[i - 1].template);
      assert.ok(
        phrases[i].events[0].distance > phrases[i - 1].events.at(-1).distance,
      );
      assert.ok(
        phrases[i].start >=
          SEQUENCES.find((p) => p.id === phrases[i].template).minDistance,
      );
    }
  }
});

test("lookahead streams exact events once, stays bounded, and is independent of update frequency", () => {
  const collect = (step) => {
    const d = new SequenceDirector(seededRandom(50));
    const events = [];
    for (let distance = 0; distance <= 10000; distance += step) {
      const batch = d.takeThrough(distance);
      assert.ok(batch.every((e) => e.distance <= distance + 90));
      events.push(...batch);
      assert.ok(d.pending.length < 40);
      assert.ok(d.phrases.length <= 3);
    }
    return events;
  };
  const fine = collect(0.5),
    coarse = collect(5);
  assert.deepEqual(fine, coarse);
  assert.equal(new Set(fine.map((e) => e.id)).size, fine.length);
});

// Drive the real fixed-step physics through stitched phrases, including max
// speed. This checks timing and actual collision outcomes, not just a map's
// claim that a lane is safe. No invincibility or state overrides are used.
for (const escapeOnly of [false, true]) {
  test(`real gameplay clears stitched sequences using ${escapeOnly ? "open escape lanes" : "the jump / slide bag line"}`, () => {
    for (const seed of [1, 42, 420, 929]) {
      const planned = new SequenceDirector(seededRandom(seed));
      const phrases = Array.from({ length: 24 }, () => planned.next());
      const beats = phrases.flatMap((p) => p.beats);
      let dodges = 0;
      const model = new RunnerModel((event) => {
        if (event.type === "dodge") dodges++;
      });
      model.start(seed);
      let cursor = 0,
        triggered = -1;
      while (
        model.distance < phrases.at(-1).end + 35 &&
        model.state === "running"
      ) {
        while (
          cursor < beats.length &&
          model.distance > beats[cursor].distance + 6
        )
          cursor++;
        const beat = beats[cursor];
        if (beat && model.distance >= beat.distance - 16) {
          const lane = escapeOnly ? beat.escape : beat.lane;
          while (model.lane !== lane)
            model.command(model.lane < lane ? "right" : "left");
          // A forced row has no escape lane by design; the action is the only line.
          if (
            (!escapeOnly || beat.forced) &&
            beat.action !== "run" &&
            triggered !== cursor &&
            (beat.distance - model.distance) / model.speed <= 0.34
          ) {
            model.command(beat.action);
            triggered = cursor;
          }
        }
        model.update(STEP);
        assert.equal(
          model.lives,
          3,
          `seed ${seed}, ${beat?.action} at ${beat?.distance}, distance ${model.distance}`,
        );
      }
      assert.equal(model.state, "running");
      assert.equal(model.speed, 25);
      assert.equal(
        model.services.safeCommunities,
        Math.floor(model.distance / 280),
      );
      if (!escapeOnly) {
        assert.ok(model.bags > 200);
        assert.ok(model.services.cleanSweeps >= 20);
        assert.ok(
          dodges >= 10,
          "recommended route must actually clear jump / slide obstacles",
        );
      }
    }
  });
}

// Pacing requirements are expressed in elapsed play time, not just distances.
test("difficulty reaches mixed patterns by 22 seconds, top speed by 32, and forces actions after the lessons", () => {
  const director = new SequenceDirector(seededRandom(42));
  const phrases = Array.from({length: 7}, () => director.next());
  assert.deepEqual(phrases.slice(0,3).map(p=>p.beats.length),[3,3,3]);
  assert.equal(phrases[3].template,"sweep");
  const timeAt = (target) => {
    let distance=0,time=0;
    while(distance<target) { distance+=speedAt(distance)*STEP; time+=STEP; }
    return time;
  };
  assert.ok(timeAt(phrases[0].start)>=5, "retain a readable opening");
  assert.ok(timeAt(phrases[3].start)<=22, "mixed skills should arrive promptly");
  assert.ok(timeAt(520)<=32, "speed cap should arrive within about half a minute");
  assert.equal(speedAt(520),25);
  assert.equal(speedAt(-10),12);
  assert.ok(phrases.slice(0,3).every(p => p.beats.every(b => !b.forced)), "lessons keep an escape lane");
  const mature = composeSequence(SEQUENCES[0],2000,10);
  assert.ok(mature.spacing/25 < 1.0);
  // Recovery is floored at 42 m so pickups never crowd the next trail: 1.68 s at the cap.
  assert.ok((mature.nextStart-mature.end)/25 < 1.7);
  assert.ok(mature.beats.slice(1).every(beat => mature.events.filter(e=>obstacle(e)&&e.distance===beat.distance).length===2));
  const forced = composeSequence(SEQUENCES[1],900,8);
  assert.ok(forced.beats.some(b => b.forced), "late jump phrases force a jump");
  assert.ok(forced.beats.filter(b => b.forced).every(b => forced.events.filter(e=>obstacle(e)&&e.distance===b.distance).length===3));
});
