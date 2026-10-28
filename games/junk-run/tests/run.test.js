import test from "node:test";
import assert from "node:assert/strict";
import { pileOf } from "../src/dispatch.js";
import { RULES, boxUnits, crash, createRun, press, ringCover, stepRun } from "../src/run.js";

// Box one is 3 + 2 + 3 = 8 units; then 1, 3 and 1 more. The list loops back to D.
const couch = pileOf(["couch"]); // 3 units, 150 lb
const mattress = pileOf(["mattress"]); // 2, 60 lb
const fridge = pileOf(["fridge"]); // 3, 250 lb
const bags = pileOf(["bags"]); // 1
const job = (name, x, z, pile) => ({ name, x, z, pile });
const dispatch = {
  jobs: [job("A", 0, 100, couch), job("B", 100, 0, mattress), job("C", 0, -100, fridge), job("D", 100, 100, bags), job("E", -50, 50, couch), job("F", 50, -50, bags)],
  loopFrom: 3,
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
  assert.deepEqual(rankAfter(par - 0.5), ["Fast", 20]);
  assert.deepEqual(rankAfter(par * 1.3), ["OK", 12]);
  assert.deepEqual(rankAfter(par * 2), ["Slow", 5]);
});

test("a full box sends the truck to the transfer station, which empties it for its rank and 2 s a unit", () => {
  const run = driving();
  for (const name of ["A", "B", "C"]) {
    assert.equal(run.target.name, name);
    assert.deepEqual(serve(run), ["loaded"]);
  }
  assert.equal(boxUnits(run), 8);
  assert.equal(run.target.kind, "transfer");
  const clock = run.clock;
  const dumped = wait(run, at(dispatch.transfer), RULES.loadFull + 0.02).find((e) => e.type === "dumped");
  assert.equal(dumped.units, 8);
  assert.equal(dumped.rank, "Fast", "parked straight in the bay");
  assert.equal(dumped.bonus, 20 + 16);
  assert.equal(boxUnits(run), 0);
  assert.ok(Math.abs(run.clock - (clock + 36 - RULES.loadFull)) < 0.05);
  assert.equal(run.target.name, "D");
  assert.equal(run.stops, 3);
  assert.equal(run.hauled, couch.lb + mattress.lb + fridge.lb);
});

test("a pile that will not fit sends the truck to the station first, and the list loops past the teaching stops", () => {
  const run = driving({ ...RULES, capacity: 6 });
  serve(run); // couch, 3
  serve(run); // mattress, 5: the 3-unit fridge will not fit in 6
  assert.equal(run.target.kind, "transfer");
  serve(run);
  assert.equal(run.target.name, "C");
  for (const name of ["C", "D"]) {
    assert.equal(run.target.name, name);
    serve(run);
  }
  assert.equal(run.target.kind, "transfer", "4 units in, the couch would make 7");
  serve(run);
  serve(run); // E
  serve(run); // F, the last job
  assert.equal(run.target.name, "D", "after F the list loops to D");
});

test("each pile scores its weight times the multiplier", () => {
  const run = driving();
  run.combo.level = 3;
  const loaded = wait(run, at(dispatch.jobs[0]), RULES.loadFull + 0.02).find((e) => e.type === "loaded");
  assert.equal(loaded.points, 450);
  assert.equal(run.score, 450);
  run.combo.level = 1;
  serve(run);
  assert.equal(run.score, 450 + mattress.lb);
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

test("the shift ends when the clock runs out", () => {
  const run = driving();
  assert.deepEqual(types(wait(run, at(dispatch.transfer, { speed: 9, heading: Math.PI / 2 }), 61)), ["over"]);
  assert.equal(run.phase, "over");
  assert.equal(run.clock, 0);
  assert.deepEqual(press(run, "pause"), []);
});
