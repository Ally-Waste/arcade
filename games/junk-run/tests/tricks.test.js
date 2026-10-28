import test from "node:test";
import assert from "node:assert/strict";
import { createSense, detectTricks } from "../src/tricks.js";

const STEP = 1 / 120;
const truck = (over = {}) => ({ x: 0, z: 0, heading: 0, vx: 0, vz: 15, grounded: true, airTime: 0, ...over });
const run = (sense, frames) => frames.flatMap((t) => detectTricks(sense, t, STEP));
const repeat = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test("airtime counts on landing, and only a real jump", () => {
  const sense = createSense();
  const hop = [...repeat(20, (i) => truck({ grounded: false, airTime: (i + 1) * STEP })), truck()];
  assert.deepEqual(run(sense, hop), [], "a 0.17 s hop is not air");
  const jump = [...repeat(48, (i) => truck({ grounded: false, airTime: (i + 1) * STEP })), truck()];
  assert.deepEqual(run(sense, jump), ["air"]);
  assert.deepEqual(run(sense, repeat(10, () => truck())), [], "counted once");
});

test("a drift counts once it has been held for a second", () => {
  const sense = createSense();
  const sliding = () => truck({ vx: -5, vz: 12 }); // 23° between the nose and the travel, at 13 m/s
  assert.deepEqual(run(sense, [...repeat(100, sliding), ...repeat(60, () => truck())]), [], "0.8 s and let go");
  assert.deepEqual(run(sense, repeat(130, sliding)), ["drift"]);
  assert.deepEqual(run(sense, repeat(240, sliding)), [], "one drift, once");
  assert.deepEqual(run(createSense(), repeat(130, () => truck({ vx: -5, vz: 3 }))), [], "too slow to be a drift");
  assert.deepEqual(run(createSense(), repeat(240, () => truck({ vx: -2.2, vz: 20 }))), [], "a hard corner on grip is not a drift");
  const swing = [...repeat(60, sliding), ...repeat(18, () => truck()), ...repeat(70, () => truck({ vx: 5, vz: 12 }))];
  assert.deepEqual(run(createSense(), swing), ["drift"], "swinging the slide the other way keeps it going");
});
