import test from "node:test";
import assert from "node:assert/strict";
import { pileOf } from "../src/dispatch.js";
import { RULES, boxUnits, crash, createRun, press, rating, ringCover, stepRun } from "../src/run.js";

// Three stops, then the station: 3 + 2 + 3 = 8 units.
const couch = pileOf(["couch"]); // 3 units, 150 lb
const mattress = pileOf(["mattress"]); // 2, 60 lb
const fridge = pileOf(["fridge"]); // 3, 250 lb
const job = (name, x, z, pile) => ({ name, x, z, pile });
const dispatch = {
  jobs: [job("A", 0, 100, couch), job("B", 100, 0, mattress), job("C", 0, -100, fridge)],
  transfer: { name: "Station", x: -100, z: 0 },
};
const start = { x: 0, z: 0 };
const STEP = 1 / 120;
const at = (s, { dx = 0, speed = 0, heading = 0, bump = 0 } = {}) => ({ x: s.x + dx, z: s.z, heading, vx: speed, vz: 0, grounded: true, airTime: 0, bump });
const wait = (run, truck, seconds) => {
  const events = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) events.push(...stepRun(run, truck, STEP));
  return events;
};
const types = (events) => events.map((e) => e.type);
const awarded = (e) => e.awards.reduce((n, a) => n + a.points, 0);
const driving = (rules = RULES) => {
  const run = createRun(dispatch, start, rules);
  press(run, "start");
  wait(run, at(dispatch.transfer), rules.countdown + 0.01);
  return run;
};
// Parks in the current target's ring until it loads.
const serve = (run) => types(wait(run, at(run.target), RULES.loadFull + 0.02));

test("a shift opens on the title, counts down on start, then runs the 60 s clock", () => {
  const run = createRun(dispatch, start);
  assert.equal(run.phase, "title");
  assert.deepEqual(types(wait(run, at(start), 5)), [], "the title waits for Enter");
  assert.equal(run.clock, 60);
  assert.deepEqual(types(press(run, "start")), ["countdown"]);
  assert.deepEqual(types(wait(run, at(start), RULES.countdown + 0.01)), ["go"]);
  assert.equal(run.phase, "driving");
  assert.ok(run.clock > 59.9 && run.clock <= 60);
});

test("pause freezes the clock and the load, and resume returns to the same phase", () => {
  const run = driving();
  wait(run, at(dispatch.jobs[0]), 0.5);
  const { clock, progress } = run;
  assert.deepEqual(types(press(run, "pause")), ["paused"]);
  assert.deepEqual(types(wait(run, at(dispatch.jobs[0]), 10)), []);
  assert.equal(run.clock, clock);
  assert.equal(run.progress, progress);
  assert.deepEqual(types(press(run, "resume")), ["resumed"]);
  assert.equal(run.phase, "driving");
  assert.deepEqual(types(wait(run, at(dispatch.jobs[0]), 0.6)), ["loaded"]);

  const counting = createRun(dispatch, start);
  assert.deepEqual(press(counting, "pause"), [], "nothing to pause on the title");
  press(counting, "start");
  press(counting, "pause");
  press(counting, "resume");
  assert.equal(counting.phase, "countdown");
});

test("ring cover tells fully inside from partly inside", () => {
  const run = createRun(dispatch, start);
  assert.equal(ringCover(run, at(dispatch.jobs[0])), "fully");
  assert.equal(ringCover(run, at(dispatch.jobs[0], { dx: 6 })), "partly");
  assert.equal(ringCover(run, at(dispatch.jobs[0], { dx: 12 })), "out");
});

test("fully inside loads in a second, partly inside takes three, rolling never loads", () => {
  let run = driving();
  assert.deepEqual(types(wait(run, at(dispatch.jobs[0], { speed: 4 }), 3)), []);
  assert.deepEqual(types(wait(run, at(dispatch.jobs[0]), 0.9)), []);
  assert.deepEqual(types(wait(run, at(dispatch.jobs[0]), 0.15)), ["loaded"]);
  assert.equal(run.target.name, "B");

  run = driving();
  assert.deepEqual(types(wait(run, at(dispatch.jobs[0], { dx: 6 }), 2.8)), []);
  assert.deepEqual(types(wait(run, at(dispatch.jobs[0], { dx: 6 }), 0.3)), ["loaded"]);
});

test("the rank compares the time taken with par, the straight line at 30 mph", () => {
  const par = 100 / RULES.parSpeed; // A is 100 m from the start: 7.5 s
  const rankAfter = (seconds) => {
    const run = driving();
    wait(run, at(dispatch.transfer), seconds - RULES.loadFull);
    const loaded = wait(run, at(dispatch.jobs[0]), RULES.loadFull + 0.02).find((e) => e.type === "loaded");
    return [loaded.rank, loaded.bonus];
  };
  assert.deepEqual(rankAfter(par - 0.5), ["Fast", 30]);
  assert.deepEqual(rankAfter(par * 1.3), ["OK", 20]);
  assert.deepEqual(rankAfter(par * 2), ["Slow", 8]);
});

test("after the last stop the box is full and the arrow turns to the station, where the dump ends the shift", () => {
  const run = driving();
  for (const name of ["A", "B", "C"]) {
    assert.equal(run.target.name, name);
    assert.deepEqual(serve(run), ["loaded"]);
  }
  assert.equal(boxUnits(run), run.capacity);
  assert.equal(run.target.kind, "transfer");
  const score = run.score;
  const clock = run.clock;
  const events = wait(run, at(dispatch.transfer), RULES.loadFull + 0.02);
  assert.deepEqual(types(events), ["dumped", "over"]);
  const dumped = events[0];
  assert.equal(dumped.units, 8);
  assert.equal(dumped.finish, Math.ceil(clock - RULES.loadFull) * RULES.finishBonus, "a bonus for every second left");
  assert.equal(run.score, score + dumped.finish + dumped.payout);
  assert.ok(run.finished && events[1].finished);
  assert.equal(run.phase, "over");
  assert.equal(run.stops, 3);
  assert.equal(run.hauled, couch.lb + mattress.lb + fridge.lb);
});

test("stopping banks the multiplier: it multiplies the whole payout, weight and bonuses, then starts again at ×1", () => {
  const run = driving();
  run.combo.level = 3;
  const loaded = wait(run, at(dispatch.jobs[0]), RULES.loadFull + 0.02).find((e) => e.type === "loaded");
  assert.equal(loaded.lb, couch.lb);
  assert.equal(loaded.base, couch.lb + awarded(loaded));
  assert.equal(loaded.multiplier, 3);
  assert.equal(loaded.payout, 3 * loaded.base);
  assert.equal(run.score, loaded.payout);
  assert.equal(run.combo.level, 1, "banked: the next leg starts at ×1");
  const before = run.score;
  const next = wait(run, at(run.target), RULES.loadFull + 0.02).find((e) => e.type === "loaded");
  assert.equal(next.multiplier, 1);
  assert.equal(run.score, before + mattress.lb + awarded(next));
});

test("a crash loses only the multiplier not yet banked", () => {
  const run = driving();
  run.combo.level = 4;
  const first = wait(run, at(dispatch.jobs[0]), RULES.loadFull + 0.02).find((e) => e.type === "loaded");
  const banked = run.score;
  assert.equal(first.multiplier, 4);
  run.combo.level = 3;
  wait(run, at(dispatch.transfer, { bump: RULES.tricks.crash + 1 }), STEP);
  assert.equal(run.combo.level, 1);
  assert.equal(run.score, banked, "what was banked stays");
  const second = wait(run, at(run.target), RULES.loadFull + 0.02).find((e) => e.type === "loaded");
  assert.equal(second.multiplier, 1);
});

test("a hard hit or a reset to the road drops the multiplier to ×1; a scrape does not", () => {
  const run = driving();
  run.combo.level = 3;
  wait(run, at(dispatch.transfer, { bump: 1 }), STEP);
  assert.equal(run.combo.level, 3);
  const hit = wait(run, at(dispatch.transfer, { bump: 5 }), STEP);
  assert.deepEqual(hit.filter((e) => e.type === "combo").map((e) => e.change), ["lost"]);
  assert.equal(run.combo.level, 1);
  run.combo.level = 2;
  assert.deepEqual(types(crash(run)), ["combo"]);
  assert.equal(run.combo.level, 1);
});

test("the shift ends early when the clock runs out", () => {
  const run = driving();
  const events = wait(run, at(dispatch.transfer, { speed: 9, heading: Math.PI / 2 }), 61);
  assert.deepEqual(types(events), ["over"]);
  assert.equal(events[0].finished, false, "short of the dump");
  assert.equal(run.phase, "over");
  assert.equal(run.finished, false);
  assert.equal(run.clock, 0);
  assert.deepEqual(press(run, "pause"), []);
});

test("clean stops in a row pay a rising bonus, and a crash ends the streak", () => {
  const run = driving();
  const clean = (e) => e.awards.find((a) => a.kind === "clean");
  const first = wait(run, at(run.target), RULES.loadFull + 0.02).find((e) => e.type === "loaded");
  assert.deepEqual(clean(first), { kind: "clean", streak: 1, points: RULES.clean });
  const second = wait(run, at(run.target), RULES.loadFull + 0.02).find((e) => e.type === "loaded");
  assert.deepEqual(clean(second), { kind: "clean", streak: 2, points: 2 * RULES.clean });
  wait(run, at(dispatch.transfer, { bump: RULES.tricks.crash + 1 }), STEP);
  const third = wait(run, at(run.target), RULES.loadFull + 0.02).find((e) => e.type === "loaded");
  assert.equal(clean(third), undefined, "a crash on the way: no clean bonus");
  assert.equal(run.streak, 0);
  assert.equal(run.bestStreak, 2);
  const dumped = wait(run, at(run.target), RULES.loadFull + 0.02).find((e) => e.type === "dumped");
  assert.deepEqual(clean(dumped), { kind: "clean", streak: 1, points: RULES.clean }, "a new streak starts");
});

test("settling fully inside the ring first time is smooth; rolling through it first, or stopping half in, is not", () => {
  const smooth = (e) => e.awards.some((a) => a.kind === "smooth");
  let run = driving();
  assert.ok(smooth(wait(run, at(run.target), RULES.loadFull + 0.02).find((e) => e.type === "loaded")));

  run = driving();
  const target = run.target;
  wait(run, at(target, { speed: 9 }), 0.1);
  wait(run, at(target, { dx: 12, speed: 9 }), 0.1);
  assert.ok(!smooth(wait(run, at(target), RULES.loadFull + 0.02).find((e) => e.type === "loaded")), "it overshot");

  run = driving();
  const half = wait(run, at(run.target, { dx: 6 }), RULES.loadPartial + 0.05).find((e) => e.type === "loaded");
  assert.ok(!smooth(half), "it stopped half in");
});

// The truck sweeping 90° at `speed` round a corner centred at the origin, 12 m out; slip: rad of sideways travel.
function corner(ground, { speed = 8, slip = 0 } = {}) {
  const run = driving();
  const events = [];
  for (let a = 0; a <= Math.PI / 2; a += 0.004 * speed) {
    const h = -a, vh = h + slip;
    const truck = { x: 12 * Math.cos(a), z: 12 * Math.sin(a), heading: h, vx: speed * Math.sin(vh), vz: speed * Math.cos(vh), grounded: true, airTime: 0, bump: 0, y: 0 };
    events.push(...stepRun(run, truck, 0.05, { onSidewalk: () => false, onAlley: () => false, gradeAt: () => 0, ...ground }));
  }
  return events;
}
const kinds = (events) => events.filter((e) => e.type === "turn" || e.type === "trick").map((e) => e.kind ?? e.type);

test("a turn through a corner off the sidewalk pays a little; clipping the sidewalk on the way does not", () => {
  assert.deepEqual(corner({}).filter((e) => e.type === "turn"), [{ type: "turn", points: RULES.turn.points }]);
  assert.deepEqual(kinds(corner({ onSidewalk: (x, z) => Math.hypot(x, z) > 13.3 })), [], "the outside corners swung over the curb");
});

test("a corner taken at speed all the way, without sliding or touching anything, is a perfect line", () => {
  assert.deepEqual(kinds(corner({}, { speed: 11 })), ["turn", "line"]);
  assert.deepEqual(kinds(corner({}, { speed: 6 })), ["turn"], "too slow for a line");
  assert.ok(!kinds(corner({}, { speed: 11, slip: 0.3 })).includes("line"), "a slide is not a line");
});

test("a run down an alley is a shortcut, once per alley", () => {
  const run = driving();
  const tricks = [];
  // 60 m down an alley along x < 100, at 10 m/s, then out and back in.
  for (let i = 0; i < 300; i++) {
    const x = i * 0.5;
    const truck = { x, z: 0, heading: Math.PI / 2, vx: 10, vz: 0, grounded: true, airTime: 0, bump: 0, y: 0 };
    tricks.push(...stepRun(run, truck, 0.05, { onSidewalk: () => false, onAlley: (px) => px < 60 || px > 100, gradeAt: () => 0 }).filter((e) => e.type === "trick").map((e) => e.kind));
  }
  assert.deepEqual(tricks, ["shortcut", "shortcut"], "the first alley, then the second");
});

test("a steep climb without stalling or a hit is grit; a stall on the way is not", () => {
  const climb = (stallAt = -1) => {
    const run = driving();
    const out = [];
    // 20 m up at an 18% grade, then flat over the crest.
    for (let i = 0; i < 200; i++) {
      const steep = i < 140;
      const v = i === stallAt ? 1 : 8;
      const truck = { x: 0, z: -i, y: Math.min(i, 140) * 0.18 * 0.8, heading: Math.PI, vx: 0, vz: -v, grounded: true, airTime: 0, bump: 0 };
      out.push(...stepRun(run, truck, 0.1, { onSidewalk: () => false, onAlley: () => false, gradeAt: () => (steep ? 0.18 : 0) }).filter((e) => e.type === "grit"));
    }
    return out;
  };
  const clean = climb();
  assert.equal(clean.length, 1);
  assert.equal(clean[0].points, RULES.grit.points);
  assert.deepEqual(climb(60), [], "it stalled half way up");
});

test("the property manager's rating: five stars only for on time, every curb clear and no hits", () => {
  const perfect = { dispatch, stops: 3, onTime: 4, hits: 0 };
  assert.equal(rating(perfect), 5);
  assert.equal(rating({ ...perfect, hits: 1 }), 4, "one hit");
  assert.equal(rating({ ...perfect, onTime: 2 }), 4, "two late");
  assert.equal(rating({ ...perfect, stops: 1, onTime: 1 }), 2, "out of time after one stop");
  assert.equal(rating({ dispatch, stops: 0, onTime: 0, hits: 5 }), 1);
});

test("a shift counts its hits once each, and on-time arrivals for the rating", () => {
  const run = driving();
  for (let i = 0; i < 30; i++) wait(run, at(dispatch.transfer, { bump: RULES.tricks.crash + 1 }), STEP);
  assert.equal(run.hits, 1, "a contact that goes on is one hit");
  wait(run, at(dispatch.transfer), 1);
  wait(run, at(dispatch.transfer, { bump: RULES.tricks.crash + 1 }), STEP);
  assert.equal(run.hits, 2);
  serve(run);
  assert.equal(run.onTime, 1, "the first stop, inside par");
  wait(run, at(dispatch.transfer), 20);
  serve(run);
  assert.equal(run.onTime, 1, "the second, long after it");
});
