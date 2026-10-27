import test from "node:test";
import assert from "node:assert/strict";
import { ITEMS, RULES, createRun, ringCover, stepRun } from "../src/run.js";

const stops = [
  { name: "A", x: 0, z: 100, kind: "pickup" },
  { name: "B", x: 100, z: 0, kind: "pickup" },
  { name: "C", x: 0, z: -100, kind: "pickup" },
  { name: "D", x: 100, z: 100, kind: "pickup" },
  { name: "Drop", x: -100, z: 0, kind: "dropoff" },
];
const start = { x: 0, z: 0 };
const at = (s, { dx = 0, speed = 0, heading = 0 } = {}) => ({ x: s.x + dx, z: s.z, heading, vx: speed, vz: 0 });
const wait = (run, truck, seconds, dt = 1 / 120) => {
  const events = [];
  for (let i = 0; i < Math.round(seconds / dt); i++) events.push(...stepRun(run, truck, dt));
  return events.map((e) => e.type);
};
const started = () => {
  const run = createRun(stops, start);
  wait(run, at(stops[4]), RULES.countdown + 0.01);
  return run;
};

test("the 60 s clock starts after the countdown", () => {
  const run = createRun(stops, start);
  assert.deepEqual(wait(run, at(stops[4]), RULES.countdown + 0.01), ["go"]);
  assert.equal(run.phase, "driving");
  assert.ok(run.clock > 59.9 && run.clock <= 60);
});

test("ring cover tells fully inside from partly inside", () => {
  const run = createRun(stops, start);
  assert.equal(ringCover(run, at(stops[0])), "fully");
  assert.equal(ringCover(run, at(stops[0], { dx: 6 })), "partly");
  assert.equal(ringCover(run, at(stops[0], { dx: 12 })), "out");
});

test("fully inside loads in a second, partly inside takes three, rolling never loads", () => {
  let run = started();
  assert.deepEqual(wait(run, at(stops[0], { speed: 4 }), 3), []);
  assert.deepEqual(wait(run, at(stops[0]), 0.9), []);
  assert.deepEqual(wait(run, at(stops[0]), 0.15), ["loaded"]);
  assert.equal(run.target.name, "B");

  run = started();
  assert.deepEqual(wait(run, at(stops[0], { dx: 6 }), 2.8), []);
  assert.deepEqual(wait(run, at(stops[0], { dx: 6 }), 0.3), ["loaded"]);
});

test("arriving under par is Fast and buys the most time", () => {
  const run = started();
  const ranks = [];
  for (const truck of [at(stops[0])]) {
    for (let i = 0; i < 200; i++) for (const e of stepRun(run, truck, 1 / 120)) if (e.type === "loaded") ranks.push(e);
  }
  assert.equal(ranks[0].rank, "Fast");
  assert.equal(ranks[0].bonus, 8);
  // B is 141 m from A: par 10.5 s. Taking 20 s is Slow.
  wait(run, at(stops[4]), 19);
  const late = [];
  for (let i = 0; i < 200; i++) for (const e of stepRun(run, at(stops[1]), 1 / 120)) if (e.type === "loaded") late.push(e);
  assert.equal(late[0].rank, "Slow");
});

test("when the next item will not fit, the stop is the transfer station, which empties the box", () => {
  const run = started();
  const units = [];
  for (let k = 0; k < 3; k++) {
    units.push(run.target.item.units);
    wait(run, at(run.target), RULES.loadFull + 0.05);
  }
  assert.deepEqual(units, ITEMS.slice(0, 3).map((i) => i.units));
  assert.equal(run.load, 6);
  assert.equal(run.target.kind, "dropoff", "a 3-unit fridge does not fit in the 2 units left");
  const clock = run.clock;
  assert.deepEqual(wait(run, at(stops[4]), RULES.loadFull + 0.05), ["dumped"]);
  assert.equal(run.load, 0);
  assert.ok(run.clock > clock + 6 * RULES.dumpBonus - 1.1);
  assert.equal(run.target.name, "D");
});

test("the shift ends when the clock runs out", () => {
  const run = started();
  assert.deepEqual(wait(run, at(stops[4], { speed: 9 }), 61), ["over"]);
  assert.equal(run.phase, "over");
  assert.equal(run.clock, 0);
});
