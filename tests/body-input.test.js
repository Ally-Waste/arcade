import test from "node:test";
import assert from "node:assert/strict";
import { BodyDetector } from "../src/game/body-input.js";
import {
  ASPECT, NEAR, FAR, TAKEOFF, DEEP_TAKEOFF, STEP_END,
  landmarks, run, hop, squatJump, duck, step, wobble, walkInPlace,
} from "./body-motion.js";

const FRAME = 1000 / 30;
const types = (events) => events.map((e) => e.type);

test("stepping to your left moves left once, and back moves right once", () => {
  const events = run((t) => ({ side: step(t).side - step(t - 1.4).side }), 3);
  assert.deepEqual(types(events), ["left", "right"]);
  assert.equal(events[0].lane, 0);
  assert.equal(events[1].lane, 1);
  assert.ok(events[0].at < STEP_END, `left at ${events[0].at.toFixed(2)} s, step ends ${STEP_END} s`);
});

test("stepping to your right moves right, and a second step does nothing more", () => {
  const events = run((t) => ({ side: -step(t).side - step(t - 1).side }), 2.5);
  assert.deepEqual(types(events), ["right"]);
  assert.equal(events[0].lane, 2);
});

test("a hop jumps once, by takeoff, and the landing does not re-trigger", () => {
  const events = run(hop, 2.5);
  assert.deepEqual(types(events), ["jump"]);
  assert.ok(
    events[0].at <= TAKEOFF + 0.5 * FRAME / 1000,
    `jump at ${events[0].at.toFixed(3)} s, takeoff at ${TAKEOFF.toFixed(3)} s`,
  );
  assert.ok(events[0].lag > 0 && events[0].lag < 200, `lag ${events[0].lag.toFixed(0)} ms`);
});

test("a jump from a deep squat slides, then jumps just after takeoff", () => {
  const events = run(squatJump, 2);
  assert.deepEqual(types(events), ["slide", "jump"]);
  const late = events[1].at - DEEP_TAKEOFF;
  assert.ok(late > 0 && late < 0.1, `jump ${(late * 1000).toFixed(0)} ms after takeoff`);
});

test("a duck slides once, and standing back up is not a jump", () => {
  assert.deepEqual(types(run((t) => duck(t), 2.5)), ["slide"]);
  assert.deepEqual(types(run((t) => duck(t, 0.22), 2.5)), ["slide"]);
});

test("ducking twice slides twice", () => {
  const events = run((t) => {
    const a = duck(t),
      b = duck(t - 1.8);
    return { lift: a.lift + b.lift, bend: a.bend + b.bend };
  }, 4);
  assert.deepEqual(types(events), ["slide", "slide"]);
});

test("standing wobble and sway trigger nothing", () => {
  for (const seed of [1, 2, 3])
    assert.deepEqual(types(run(wobble, 10, { seed, noise: 0.008 })), [], `seed ${seed}`);
});

test("walking in place triggers nothing", () => {
  assert.deepEqual(types(run(walkInPlace, 8)), []);
});

test("the same motion reads the same at 2 m and at 3 m", () => {
  const motion = (t) => ({ ...hop(t), side: step(t - 1.6).side });
  const near = run(motion, 3, { scale: NEAR, noise: 0 });
  const far = run(motion, 3, { scale: FAR, noise: 0 });
  assert.deepEqual(types(near), ["jump", "left"]);
  assert.deepEqual(types(far), types(near));
  near.forEach((e, i) => assert.ok(Math.abs(e.at - far[i].at) < 1.5 * FRAME / 1000));
});

test("nothing fires before calibration, and reacquiring the body fires nothing", () => {
  const detector = new BodyDetector({ aspect: ASPECT });
  const body = { scale: NEAR, noise: 0, random: Math.random };
  let fired = 0;
  for (let t = 0; t < 600; t += FRAME)
    fired += detector.update({ t, landmarks: landmarks({ lift: 0.3, side: 0.6 }, body) }).length;
  assert.equal(detector.phase, "calibrating");
  for (let t = 600; t < 2000; t += FRAME) fired += detector.update({ t, landmarks: landmarks({}, body) }).length;
  assert.equal(detector.phase, "tracking");
  for (let t = 2000; t < 3000; t += FRAME) fired += detector.update({ t, landmarks: null }).length;
  for (let t = 3000; t < 3500; t += FRAME)
    fired += detector.update({ t, landmarks: landmarks({ lift: 0.06 }, body) }).length;
  assert.equal(fired, 0);
});

test("smoothing costs at most a frame of trigger time", (t) => {
  const motions = { jump: hop, left: step, slide: (s) => duck(s) };
  for (const [type, motion] of Object.entries(motions)) {
    const on = run(motion, 2, { smoothing: true }).find((e) => e.type === type);
    const off = run(motion, 2, { smoothing: false }).find((e) => e.type === type);
    const cost = (on.at - off.at) * 1000;
    t.diagnostic(`${type}: smoothed lag ${on.lag.toFixed(0)} ms, raw lag ${off.lag.toFixed(0)} ms, cost ${cost.toFixed(0)} ms`);
    assert.ok(cost <= FRAME + 1, `${type} smoothing cost ${cost.toFixed(0)} ms`);
  }
});
