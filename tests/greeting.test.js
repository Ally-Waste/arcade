import test from "node:test";
import assert from "node:assert/strict";
import { EYE_LIMIT, HEAD_TURN, WAVE, eyeAngles, eyeTurn, headTurn, waveTimer } from "../src/game/greeting.js";

const degrees = (radians) => (radians * 180) / Math.PI;
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

function run(timer, seconds, greeting = true, dt = 1 / 60) {
  const frames = [];
  for (let t = 0; t < seconds - 1e-9; t += dt) frames.push(timer.step(dt, greeting));
  return frames;
}
const starts = (frames, dt = 1 / 60) =>
  frames.flatMap((on, i) => (on && !frames[i - 1] ? [Math.round(i * dt * 100) / 100] : []));

test("the first wave starts 2.5 s into the title screen and repeats every 7 to 10 s", () => {
  const frames = run(waveTimer(2, () => 0.5), 40);
  const times = starts(frames);
  assert.equal(times[0], WAVE.first);
  for (let i = 1; i < times.length; i++) {
    const gap = times[i] - times[i - 1];
    assert.ok(gap >= WAVE.gapMin - 0.02 && gap < WAVE.gapMax, `gap ${gap}`);
  }
  assert.ok(times.length >= 4);
});

test("a wave lets go of full weight one fade before the clip ends", () => {
  const frames = run(waveTimer(2, () => 0), 6);
  const held = frames.filter(Boolean).length / 60;
  near(Math.round(held * 100) / 100, 2 - WAVE.fadeOut);
});

test("leaving the title screen stops the wave and restarts the 2.5 s wait", () => {
  const timer = waveTimer(2, () => 0);
  run(timer, 3);
  assert.equal(timer.step(1 / 60, false), false);
  const frames = run(timer, 5);
  assert.equal(starts(frames)[0], WAVE.first);
});

test("eye angles measure the turn from the bone's forward axis toward the target", () => {
  const ahead = eyeAngles({ x: 0, y: 1, z: 0 });
  near(ahead.yaw, 0);
  near(ahead.pitch, 0);
  near(eyeAngles({ x: -Math.tan(0.05), y: 1, z: 0 }).yaw, 0.05);
  near(eyeAngles({ x: 0, y: 1, z: Math.tan(0.06) }).pitch, 0.06);
});

const still = { yaw: 0, pitch: 0 };
test("a target inside the socket is reached by the eyes alone", () => {
  const angles = { yaw: 0.05, pitch: -0.03 };
  assert.deepEqual(headTurn(angles), still);
  const eyes = eyeTurn(angles, still);
  near(eyes.yaw, 0.05);
  near(eyes.pitch, -0.03);
});

test("a camera far above and to the side turns the head and leaves the eyes a few degrees", () => {
  const angles = { yaw: (-20 * Math.PI) / 180, pitch: (22 * Math.PI) / 180 };
  const head = headTurn(angles);
  near(head.yaw, angles.yaw + HEAD_TURN.lead);
  near(head.pitch, angles.pitch - HEAD_TURN.lead);
  const eyes = eyeTurn(angles, head);
  near(eyes.yaw, -HEAD_TURN.lead);
  near(eyes.pitch, HEAD_TURN.lead);
  const far = headTurn({ yaw: Math.PI / 2, pitch: -Math.PI / 2 });
  near(far.yaw, HEAD_TURN.yaw);
  near(far.pitch, -HEAD_TURN.pitch);
});

test("the eyes clamp to 10 degrees of yaw and 8 of pitch, even for a target behind", () => {
  for (const direction of [
    { x: 5, y: 1, z: 0 },
    { x: -5, y: 1, z: 4 },
    { x: 0.1, y: -1, z: -3 },
  ]) {
    const { yaw, pitch } = eyeTurn(eyeAngles(direction), still);
    assert.ok(Math.abs(degrees(yaw)) <= 10 + 1e-9);
    assert.ok(Math.abs(degrees(pitch)) <= 8 + 1e-9);
  }
  near(eyeTurn(eyeAngles({ x: 5, y: 1, z: 0 }), still).yaw, -EYE_LIMIT.yaw);
  near(eyeTurn(eyeAngles({ x: 0, y: 1, z: -9 }), still).pitch, -EYE_LIMIT.pitch);
  near(eyeTurn(still, { yaw: 0, pitch: 0.5 }).pitch, -EYE_LIMIT.pitch);
});
