import test from "node:test";
import assert from "node:assert/strict";
import { TRICKS, createCombo, createSense, detectTricks, stepCombo } from "../src/tricks.js";

const STEP = 1 / 120;
const truck = (over = {}) => ({ x: 0, z: 0, heading: 0, vx: 0, vz: 15, grounded: true, airTime: 0, ...over });
const run = (sense, frames) => frames.flatMap((t) => detectTricks(sense, t, STEP));
const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test("airtime counts on landing, and only a real jump", () => {
  const sense = createSense();
  const hop = [...repeat(20, (i) => truck({ grounded: false, airTime: (i + 1) * STEP })), truck()];
  assert.deepEqual(run(sense, hop), [], "a 0.17 s hop is not a trick");
  const jump = [...repeat(48, (i) => truck({ grounded: false, airTime: (i + 1) * STEP })), truck()];
  assert.deepEqual(run(sense, jump), ["air"]);
  assert.deepEqual(run(sense, repeat(10, () => truck())), [], "counted once");
});

test("a drift counts once it has been held for a second", () => {
  const sense = createSense();
  const sliding = () => truck({ vx: -5, vz: 12 }); // 23° between the nose and the travel, at 13 m/s
  assert.deepEqual(run(sense, [...repeat(100, sliding), ...repeat(60, () => truck())]), [], "0.8 s and let go");
  assert.deepEqual(run(sense, repeat(130, sliding)), ["drift"]);
  assert.deepEqual(run(sense, repeat(240, sliding)), [], "one drift, one trick");
  assert.deepEqual(run(createSense(), repeat(130, () => truck({ vx: -5, vz: 3 }))), [], "too slow to be a drift");
  assert.deepEqual(run(createSense(), repeat(240, () => truck({ vx: -2.2, vz: 20 }))), [], "a hard corner on grip is not a drift");
  const swing = [...repeat(60, sliding), ...repeat(18, () => truck()), ...repeat(70, () => truck({ vx: 5, vz: 12 }))];
  assert.deepEqual(run(createSense(), swing), ["drift"], "swinging the slide the other way keeps it going");
});

test("tricks raise the multiplier to ×4, it holds without tricks, and a crash resets it", () => {
  const combo = createCombo();
  assert.equal(stepCombo(combo, STEP, ["air"], 0), "up");
  assert.equal(stepCombo(combo, STEP, ["drift", "near"], 0), "up");
  assert.equal(stepCombo(combo, STEP, ["air"], 0), "up");
  assert.equal(combo.level, 4, "capped at ×4");
  assert.equal(combo.best, 4);
  const changes = [];
  for (let i = 0; i < 30 * 120; i++) changes.push(stepCombo(combo, STEP, [], 0));
  assert.deepEqual(changes.filter(Boolean), [], "it waits for the stop to bank it");
  assert.equal(combo.level, 4);
  assert.equal(stepCombo(combo, STEP, [], 1), null, "a scrape is not a crash");
  assert.equal(stepCombo(combo, STEP, [], TRICKS.crash), "lost");
  assert.equal(combo.level, 1);
  assert.equal(combo.best, 4);
});
