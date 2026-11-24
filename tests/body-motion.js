import { BodyDetector } from "../src/game/body-input.js";

export const ASPECT = 16 / 9;
export const NEAR = 0.55,
  FAR = 0.37;

function rng(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 2 ** 32;
    return seed / 2 ** 32;
  };
}
const gaussian = (random) =>
  Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random());

export function landmarks(
  { side = 0, lift = 0, bend = 0, arms = 0, armL = arms, armR = arms },
  { scale, noise, random },
) {
  const points = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.2 }));
  const hipY = 0.75 - lift * scale;
  const shoulderY = hipY - 0.5 * scale + bend * scale;
  // Facing the camera, the player's left is the image's right.
  const cx = 0.5 + (side * scale) / ASPECT;
  const half = (0.2 * scale) / ASPECT,
    hipHalf = (0.15 * scale) / ASPECT;
  const put = (i, x, y) => {
    points[i] = {
      x: x + (gaussian(random) * noise * scale) / ASPECT,
      y: y + gaussian(random) * noise * scale,
      visibility: 0.99,
    };
  };
  put(11, cx + half, shoulderY);
  put(12, cx - half, shoulderY);
  put(23, cx + hipHalf, hipY);
  put(24, cx - hipHalf, hipY);
  const steadyWrist = (x, arm) => ({ x, y: shoulderY + 0.5 * scale - arm * 1.05 * scale, visibility: 0.99 });
  points[15] = steadyWrist(cx + half * 1.2, armL);
  points[16] = steadyWrist(cx - half * 1.2, armR);
  return points;
}

export const body = ({ scale = NEAR, noise = 0.004, seed = 7 } = {}) => ({
  scale,
  noise,
  random: rng(seed),
});

export function run(
  motion,
  seconds,
  { scale = NEAR, noise = 0.004, seed = 7, fps = 30, ...config } = {},
) {
  const frame = 1000 / fps;
  const detector = new BodyDetector({ aspect: ASPECT, ...config });
  const person = body({ scale, noise, seed });
  const events = [];
  let t = 0;
  for (; t < 2000; t += frame) detector.update({ t, landmarks: landmarks({}, person) });
  if (detector.phase !== "tracking") throw new Error("not calibrated after standing still");
  const start = t;
  for (; t - start < seconds * 1000; t += frame) {
    const out = detector.update({ t, landmarks: landmarks(motion((t - start) / 1000), person) });
    for (const e of out) events.push({ ...e, at: (e.t - start) / 1000 });
  }
  return events;
}

const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
export const ramp = (t, start, duration) => smooth((t - start) / duration);

const V0 = 1.4,
  DIP = 0.12,
  PUSH = (2 * DIP) / V0;
export const TAKEOFF = 0.7 + PUSH;
export function hop(t) {
  const g = 9.8,
    flight = (2 * V0) / g;
  if (t < 0.5) return { lift: 0 };
  if (t < 0.7) return { lift: -DIP * ramp(t, 0.5, 0.2) };
  if (t < TAKEOFF) {
    const a = t - 0.7;
    return { lift: -DIP + ((V0 / PUSH) * a * a) / 2 };
  }
  if (t < TAKEOFF + flight) {
    const a = t - TAKEOFF;
    return { lift: V0 * a - (g * a * a) / 2 };
  }
  return { lift: -0.1 * Math.sin(Math.PI * Math.min(1, (t - TAKEOFF - flight) / 0.35)) };
}

export function duck(t, standUp = 0.35) {
  const down = ramp(t, 0.3, 0.35) - ramp(t, 1.3, standUp);
  return { lift: -0.25 * down, bend: 0.15 * down };
}

export const step = (t) => ({ side: 0.55 * ramp(t, 0.2, 0.4) });
export const STEP_END = 0.6;

export const wobble = (t) => ({
  side: 0.04 * Math.sin(2 * Math.PI * 0.4 * t),
  lift: 0.015 * Math.sin(2 * Math.PI * 0.7 * t),
  bend: 0.03 * Math.sin(2 * Math.PI * 0.3 * t),
});

export const walkInPlace = (t) => ({
  side: 0.04 * Math.sin(2 * Math.PI * t),
  lift: 0.035 * Math.abs(Math.sin(2 * Math.PI * t)),
  bend: 0.02 * Math.abs(Math.sin(2 * Math.PI * t)),
});

const DEEP_V0 = 2,
  DEEP_DIP = 0.25,
  DEEP_PUSH = (2 * DEEP_DIP) / DEEP_V0;
export const DEEP_TAKEOFF = 0.8 + DEEP_PUSH;
export function squatJump(t) {
  const flight = (2 * DEEP_V0) / 9.8;
  const bend = 0.1 * (ramp(t, 0.5, 0.3) - ramp(t, 0.8, DEEP_PUSH));
  if (t < 0.8) return { lift: -DEEP_DIP * ramp(t, 0.5, 0.3), bend };
  if (t < DEEP_TAKEOFF) {
    const a = t - 0.8;
    return { lift: -DEEP_DIP + ((DEEP_V0 / DEEP_PUSH) * a * a) / 2, bend };
  }
  const a = Math.min(t - DEEP_TAKEOFF, flight);
  return { lift: DEEP_V0 * a - (9.8 * a * a) / 2 };
}
