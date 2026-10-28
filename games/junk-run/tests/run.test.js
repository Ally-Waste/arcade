import test from "node:test";
import assert from "node:assert/strict";
import { pileOf } from "../src/dispatch.js";
import { RULES, boxUnits, createRun, press, ringCover, stepRun } from "../src/run.js";

// Three stops, then the station: 3 + 2 + 3 = 8 units.
const couch = pileOf(["couch"]); // 3 units
const mattress = pileOf(["mattress"]); // 2
const fridge = pileOf(["fridge"]); // 3
const job = (name, x, z, pile) => ({ name, x, z, pile });
const course = {
  jobs: [job("A", 0, 100, couch), job("B", 100, 0, mattress), job("C", 0, -100, fridge)],
  transfer: { name: "Station", x: -100, z: 0 },
};
const STEP = 1 / 120;
const at = (s, { dx = 0, speed = 0, heading = 0, bump = 0 } = {}) => ({ x: s.x + dx, z: s.z, heading, vx: speed, vz: 0, grounded: true, airTime: 0, bump });
const away = { x: 500, z: 500 };
const wait = (run, truck, seconds) => {
  const events = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) events.push(...stepRun(run, truck, STEP));
  return events;
};
const types = (events) => events.map((e) => e.type);
const driving = () => {
  const run = createRun(course);
  press(run, "start");
  wait(run, at(away), RULES.countdown + 0.01);
  return run;
};
// Parks in the current target's ring until it loads.
const serve = (run) => wait(run, at(run.target), RULES.loadFull + 0.02);

test("a run opens on the title, counts down on start, then the stopwatch runs from GO", () => {
  const run = createRun(course);
  assert.equal(run.phase, "title");
  assert.deepEqual(types(wait(run, at(away), 5)), [], "the title waits for Enter");
  assert.deepEqual(types(press(run, "start")), ["countdown"]);
  assert.deepEqual(types(wait(run, at(away), RULES.countdown - 0.1)), []);
  assert.equal(run.time, 0, "the watch waits for GO");
  assert.deepEqual(types(wait(run, at(away), 0.2)), ["go"]);
  assert.equal(run.phase, "driving");
  wait(run, at(away), 10);
  assert.ok(Math.abs(run.time - 10.1) < 0.05, `${run.time} s on the watch`);
});

test("pause freezes the watch and the load, and resume returns to the same phase", () => {
  const run = driving();
  wait(run, at(course.jobs[0]), 0.5);
  const { time, progress } = run;
  assert.deepEqual(types(press(run, "pause")), ["paused"]);
  assert.deepEqual(types(wait(run, at(course.jobs[0]), 10)), []);
  assert.equal(run.time, time);
  assert.equal(run.progress, progress);
  assert.deepEqual(types(press(run, "resume")), ["resumed"]);
  assert.equal(run.phase, "driving");
  assert.deepEqual(types(wait(run, at(course.jobs[0]), 0.6)), ["loaded"]);

  const counting = createRun(course);
  assert.deepEqual(press(counting, "pause"), [], "nothing to pause on the title");
  press(counting, "start");
  press(counting, "pause");
  press(counting, "resume");
  assert.equal(counting.phase, "countdown");
});

test("ring cover tells fully inside from partly inside", () => {
  const run = createRun(course);
  assert.equal(ringCover(run, at(course.jobs[0])), "fully");
  assert.equal(ringCover(run, at(course.jobs[0], { dx: 6 })), "partly");
  assert.equal(ringCover(run, at(course.jobs[0], { dx: 12 })), "out");
});

test("fully inside loads in a second, partly inside takes three, rolling never loads", () => {
  let run = driving();
  assert.deepEqual(types(wait(run, at(course.jobs[0], { speed: 4 }), 3)), []);
  assert.deepEqual(types(wait(run, at(course.jobs[0]), 0.9)), []);
  assert.deepEqual(types(wait(run, at(course.jobs[0]), 0.15)), ["loaded"]);
  assert.equal(run.target.name, "B");

  run = driving();
  assert.deepEqual(types(wait(run, at(course.jobs[0], { dx: 6 }), 2.8)), []);
  assert.deepEqual(types(wait(run, at(course.jobs[0], { dx: 6 }), 0.3)), ["loaded"]);
});

test("stops count only in order: a later stop's ring and the station do nothing until it is their turn", () => {
  const run = driving();
  assert.deepEqual(types(wait(run, at(course.jobs[1]), 3)), [], "B before A");
  assert.deepEqual(types(wait(run, at(course.transfer), 3)), [], "the station before the stops");
  assert.equal(run.next, 0);
  assert.deepEqual(types(serve(run)), ["loaded"]);
  assert.equal(run.target.name, "B");
});

test("each stop records its split, and the dump stops the watch with the run's time", () => {
  const run = driving();
  wait(run, at(away), 5);
  const first = serve(run).find((e) => e.type === "loaded");
  assert.equal(first.index, 0);
  assert.ok(Math.abs(first.split - (5 + RULES.loadFull)) < 0.05, `${first.split}`);
  wait(run, at(away), 7);
  serve(run);
  serve(run);
  assert.equal(boxUnits(run), run.capacity, "every pile in the box");
  assert.equal(run.target.kind, "transfer");
  const end = serve(run);
  assert.deepEqual(types(end), ["dumped", "over"]);
  assert.equal(end[0].index, 3);
  assert.equal(end[1].time, run.time);
  assert.deepEqual(run.splits.length, 4, "three stops and the finish");
  assert.ok(run.splits.every((s, i) => i === 0 || s > run.splits[i - 1]), "splits rise");
  assert.equal(run.splits.at(-1), run.time);
  assert.ok(run.finished);
  assert.equal(run.phase, "over");
  assert.equal(run.stops, 3);
  const stopped = run.time;
  wait(run, at(away), 5);
  assert.equal(run.time, stopped, "the watch stays stopped");
  assert.deepEqual(press(run, "pause"), []);
});

test("settling fully inside the ring first time is nailed; rolling through it first, or stopping half in, is not", () => {
  let run = driving();
  assert.equal(serve(run).find((e) => e.type === "loaded").nailed, true);

  run = driving();
  const target = run.target;
  wait(run, at(target, { speed: 9 }), 0.1);
  wait(run, at(target, { dx: 12, speed: 9 }), 0.1);
  assert.equal(serve(run).find((e) => e.type === "loaded").nailed, false, "it overshot");

  run = driving();
  const half = wait(run, at(run.target, { dx: 6 }), RULES.loadPartial + 0.05).find((e) => e.type === "loaded");
  assert.equal(half.nailed, false, "it stopped half in");
});

test("a run counts its barrier contacts once each; a scrape is not one", () => {
  const run = driving();
  wait(run, at(away, { bump: RULES.contact - 0.5 }), 1);
  assert.equal(run.contacts, 0, "a scrape");
  for (let i = 0; i < 30; i++) wait(run, at(away, { bump: RULES.contact + 1 }), STEP);
  assert.equal(run.contacts, 1, "a contact that goes on is one");
  wait(run, at(away), 1);
  wait(run, at(away, { bump: RULES.contact + 1 }), STEP);
  assert.equal(run.contacts, 2);
});

test("a restart is a fresh run: the watch, the splits, the box and the contacts start again", () => {
  const run = driving();
  wait(run, at(away, { bump: RULES.contact + 1 }), STEP);
  serve(run);
  const again = createRun(course, RULES, "countdown");
  assert.equal(again.phase, "countdown");
  assert.deepEqual([again.time, again.splits.length, again.box.length, again.contacts, again.next], [0, 0, 0, 0, 0]);
  assert.equal(again.target.name, "A");
});

// The truck sweeping 90° at `speed` round a corner centred at the origin, 12 m out; slip: rad of sideways travel.
function corner({ speed = 8, slip = 0, bump = 0 } = {}) {
  const run = driving();
  const events = [];
  for (let a = 0; a <= Math.PI / 2; a += 0.004 * speed) {
    const h = -a, vh = h + slip;
    const truck = { x: 12 * Math.cos(a), z: 12 * Math.sin(a), heading: h, vx: speed * Math.sin(vh), vz: speed * Math.cos(vh), grounded: true, airTime: 0, bump, y: 0 };
    events.push(...stepRun(run, truck, 0.05));
  }
  return events.filter((e) => e.type === "trick").map((e) => e.kind);
}

test("a corner taken at speed all the way, without sliding or touching anything, is a clean line", () => {
  assert.deepEqual(corner({ speed: 11 }), ["line"]);
  assert.deepEqual(corner({ speed: 6 }), [], "too slow");
  assert.ok(!corner({ speed: 11, slip: 0.3 }).includes("line"), "a slide is not a line");
  assert.deepEqual(corner({ speed: 11, bump: 1 }), [], "touched a barrier");
});

test("a run down the shortcut counts once it is well in, once per visit", () => {
  const run = driving();
  const tricks = [];
  for (let i = 0; i < 300; i++) {
    const x = i * 0.5;
    const truck = { x, z: 0, heading: Math.PI / 2, vx: 10, vz: 0, grounded: true, airTime: 0, bump: 0, y: 0 };
    tricks.push(...stepRun(run, truck, 0.05, { onShortcut: (px) => px < 60 || px > 100, gradeAt: () => 0 }).filter((e) => e.type === "trick").map((e) => e.kind));
  }
  assert.deepEqual(tricks, ["shortcut", "shortcut"]);
});

test("a steep climb without stalling or a contact is grit; a stall on the way is not", () => {
  const climb = (stallAt = -1) => {
    const run = driving();
    const out = [];
    for (let i = 0; i < 200; i++) {
      const steep = i < 140;
      const v = i === stallAt ? 1 : 8;
      const truck = { x: 0, z: -i, y: Math.min(i, 140) * 0.18 * 0.8, heading: Math.PI, vx: 0, vz: -v, grounded: true, airTime: 0, bump: 0 };
      out.push(...stepRun(run, truck, 0.1, { onShortcut: () => false, gradeAt: () => (steep ? 0.18 : 0) }).filter((e) => e.kind === "grit"));
    }
    return out;
  };
  assert.equal(climb().length, 1);
  assert.deepEqual(climb(60), [], "it stalled half way up");
});
