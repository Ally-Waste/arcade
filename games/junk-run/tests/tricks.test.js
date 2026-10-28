import test from "node:test";
import assert from "node:assert/strict";
import { TRICKS, createCombo, createSense, detectTricks, stepCombo } from "../src/tricks.js";

const STEP = 1 / 120;
const truck = (over = {}) => ({ x: 0, z: 0, heading: 0, vx: 0, vz: 15, grounded: true, airTime: 0, ...over });
const run = (sense, frames, obstacles) => frames.flatMap((t) => detectTricks(sense, t, STEP, obstacles));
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

test("passing close to an obstacle at speed is a near miss; touching it or crawling past is not", () => {
  // A post beside the road, 0.5 m clear of the truck's side (1.25 m from its centreline), passed at 15 m/s.
  const post = { id: "post", x: 1.95, z: 0, r: 0.2 };
  const pass = (sense, { vz = 15, x = 0, postX = post.x } = {}) =>
    repeat(240, (i) => detectTricks(sense, truck({ x, vz, z: -30 + i * vz * STEP }), STEP, [{ ...post, x: postX }])).flat();
  assert.deepEqual(pass(createSense()), ["near"]);
  assert.deepEqual(pass(createSense(), { postX: 4 }), [], "too far");
  assert.deepEqual(pass(createSense(), { vz: 5 }), [], "too slow");
  assert.deepEqual(pass(createSense(), { x: 0.7 }), [], "touched it");
  const sense = createSense();
  assert.deepEqual(pass(sense), ["near"]);
  assert.deepEqual(pass(sense), [], "the same post inside the cooldown");
  repeat(TRICKS.nearCooldown * 120, () => detectTricks(sense, truck(), STEP, []));
  assert.deepEqual(pass(sense), ["near"], "again after the cooldown");
});

test("tricks raise the multiplier to ×4; four quiet seconds drop it a step; a crash resets it", () => {
  const combo = createCombo();
  assert.equal(stepCombo(combo, STEP, ["air"], 0), "up");
  assert.equal(stepCombo(combo, STEP, ["drift", "near"], 0), "up");
  assert.equal(stepCombo(combo, STEP, ["air"], 0), "up");
  assert.equal(combo.level, 4, "capped at ×4");
  assert.equal(combo.best, 4);
  let changes = [];
  for (let i = 0; i < 3.9 * 120; i++) changes.push(stepCombo(combo, STEP, [], 0));
  assert.deepEqual(changes.filter(Boolean), []);
  for (let i = 0; i < 0.2 * 120; i++) changes.push(stepCombo(combo, STEP, [], 0));
  assert.deepEqual(changes.filter(Boolean), ["down"]);
  assert.equal(combo.level, 3);
  assert.equal(stepCombo(combo, STEP, [], 1), null, "a scrape is not a crash");
  assert.equal(stepCombo(combo, STEP, [], TRICKS.crash), "lost");
  assert.equal(combo.level, 1);
  assert.equal(combo.best, 4);
});
