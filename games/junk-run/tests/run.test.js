import test from "node:test";
import assert from "node:assert/strict";
import { pileOf } from "../src/dispatch.js";
import { RULES, boxUnits, createRun, penalize, press, ringCover, stepRun } from "../src/run.js";
import { INFRACTIONS } from "../src/safety.js";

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

test("the time is the score: an infraction is a ticket that costs safety points, never seconds", () => {
  const run = driving();
  wait(run, at(away), 4);
  const before = run.time;
  const events = penalize(run, "redLight");
  assert.deepEqual(events, [{ type: "infraction", kind: "redLight", points: INFRACTIONS.redLight.points }]);
  assert.equal(run.time, before, "the watch is untouched");
  assert.equal(run.safety, 100 - INFRACTIONS.redLight.points);
  for (let i = 0; i < 20; i++) penalize(run, "collision");
  assert.equal(run.safety, 0, "the score never goes below zero");
  assert.equal(run.infractions.length, 21, "every ticket is kept for the scoresheet");
  assert.deepEqual(Object.keys(run.infractions[0]), ["kind", "time", "points"]);
});

test("tickets count only while driving, and a stop reached without one is a clean leg", () => {
  const run = createRun(course);
  assert.deepEqual(penalize(run, "speeding"), [], "not on the title");
  press(run, "start");
  wait(run, at(away), RULES.countdown + 0.01);
  assert.equal(serve(run).find((e) => e.type === "loaded").clean, true);
  wait(run, at(away), 1);
  penalize(run, "speeding");
  assert.equal(serve(run).find((e) => e.type === "loaded").clean, false);
  assert.equal(serve(run).find((e) => e.type === "loaded").clean, true, "each leg starts clean");
  const end = serve(run).find((e) => e.type === "over");
  assert.deepEqual(end, { type: "over", time: run.time, safety: run.safety });
});

test("a restart is a fresh run: the watch, the splits, the box and the safety score start again", () => {
  const run = driving();
  penalize(run, "collision");
  serve(run);
  const again = createRun(course, RULES, "countdown");
  assert.equal(again.phase, "countdown");
  assert.deepEqual([again.time, again.splits.length, again.box.length, again.safety, again.infractions.length, again.next], [0, 0, 0, 100, 0, 0]);
  assert.equal(again.target.name, "A");
});

test("a forgiving crew: creeping off keeps the load going, pulling away past halfway still counts, and a short load drains back instead of vanishing", () => {
  // Half a second in, the truck creeps off at 3 m/s: the crew keeps loading and finishes.
  let run = driving();
  wait(run, at(run.target), RULES.loadFull * 0.5);
  const creep = wait(run, at(run.target, { dx: 3, speed: 3 }), RULES.loadPartial * 0.5 + 0.05);
  assert.ok(types(creep).includes("loaded"), "loaded while creeping off");
  // Pulling away fast at 70%: the crew hustles the rest in, and says so.
  run = driving();
  wait(run, at(run.target), RULES.loadFull * 0.7);
  const fled = wait(run, at(run.target, { dx: 40, speed: 15 }), STEP * 2);
  const loaded = fled.find((e) => e.type === "loaded");
  assert.ok(loaded && loaded.hustled, "counted, hustled");
  assert.equal(run.stops, 1);
  // Pulling away at 30%: not loaded, and the progress drains rather than snapping to nothing.
  run = driving();
  wait(run, at(run.target), RULES.loadFull * 0.3);
  wait(run, at(run.target, { dx: 40, speed: 15 }), 0.2);
  assert.equal(run.stops, 0);
  assert.ok(run.progress > 0.1 && run.progress < 0.3, `drained to ${run.progress.toFixed(2)}`);
  // Back in the ring, it finishes from there.
  const left = run.progress;
  const back = wait(run, at(run.target), RULES.loadFull * (1 - left) + 0.03);
  assert.ok(types(back).includes("loaded"), "finished from where it was");
});
