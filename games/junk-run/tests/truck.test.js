import test from "node:test";
import assert from "node:assert/strict";
import { createWalls } from "../src/collision.js";
import { STEP, TUNING, createTruck, forwardSpeed, speedOf, stepTruck } from "../src/truck.js";

const bounds = { x0: -2000, z0: -2000, x1: 2000, z1: 2000 };
const worldOf = (height = () => 0, rings = []) => {
  const walls = createWalls(bounds);
  for (const [ring, top] of rings) walls.addRing(Float32Array.from(ring), top);
  const e = 0.5;
  return {
    walls,
    heightAt: height,
    gradientAt: (x, z, out) => {
      out.x = (height(x + e, z) - height(x - e, z)) / (2 * e);
      out.z = (height(x, z + e) - height(x, z - e)) / (2 * e);
      return out;
    },
  };
};
const drive = (truck, input, seconds, world) => {
  const trace = [];
  for (let i = 0; i < Math.round(seconds / STEP); i++) {
    stepTruck(truck, { throttle: 0, brake: 0, steer: 0, handbrake: false, ...input }, STEP, world);
    trace.push({ ...truck });
  }
  return trace;
};

test("full throttle on the flat approaches but never passes top speed", () => {
  const world = worldOf();
  const t = createTruck({ x: 0, z: 0, heading: 0 }, world);
  drive(t, { throttle: 1 }, 4, world);
  const at4 = speedOf(t);
  assert.ok(at4 > 18 && at4 < TUNING.maxSpeed, `4 s: ${at4}`);
  drive(t, { throttle: 1 }, 30, world);
  assert.ok(speedOf(t) < TUNING.maxSpeed);
  assert.ok(t.z > 100, "nose is +z at heading 0");
});

test("braking stops the truck, then holding brake reverses it", () => {
  const world = worldOf();
  const t = createTruck({ x: 0, z: 0, heading: 0 }, world);
  drive(t, { throttle: 1 }, 3, world);
  const trace = drive(t, { brake: 1 }, 4, world);
  const stoppedAt = trace.findIndex((s) => Math.abs(forwardSpeed(s)) < 0.3);
  assert.ok(stoppedAt > 0 && stoppedAt * STEP < 1.5, `stopped after ${stoppedAt * STEP}s`);
  assert.ok(forwardSpeed(t) < -2);
});

test("steering right turns clockwise seen from above", () => {
  const world = worldOf();
  const t = createTruck({ x: 0, z: 0, heading: 0 }, world);
  drive(t, { throttle: 1 }, 2, world);
  drive(t, { throttle: 1, steer: 1 }, 1, world);
  assert.ok(t.heading < -0.5, `heading ${t.heading}`);
  assert.ok(t.x < -5, "drifts toward the truck's right, which is -x at heading 0");
});

test("the handbrake lets the back step out", () => {
  const world = worldOf();
  const slip = (handbrake) => {
    const t = createTruck({ x: 0, z: 0, heading: 0 }, world);
    drive(t, { throttle: 1 }, 3, world);
    drive(t, { steer: 1, handbrake }, 0.6, world);
    const v = speedOf(t);
    return Math.abs(t.vz * Math.sin(t.heading) - t.vx * Math.cos(t.heading)) / v;
  };
  assert.ok(slip(true) > 3 * slip(false), `drift ${slip(true)} vs grip ${slip(false)}`);
});

test("a grade pulls the truck back when it coasts", () => {
  const world = worldOf((x, z) => 0.15 * z);
  const t = createTruck({ x: 0, z: 0, heading: 0 }, world);
  drive(t, {}, 2, world);
  assert.ok(forwardSpeed(t) < -1.5, `rolls back down a 15% grade: ${forwardSpeed(t)}`);
});

// A 15% climb that turns into a 15% drop over a short crown, like a San Francisco cross street.
const crest = (x, z) => (z < 100 ? 0.15 * z : z < 112 ? 15 + 0.15 * (z - 100) - (0.3 * (z - 100) ** 2) / 24 : 15 - 0.15 * (z - 112));

test("a crest at speed launches the truck; at a crawl it stays down", () => {
  const air = (throttleSeconds) => {
    const world = worldOf(crest);
    const t = createTruck({ x: 0, z: -40, heading: 0 }, world);
    let longest = 0;
    for (let i = 0; i < Math.round(12 / STEP); i++) {
      const throttle = i * STEP < throttleSeconds ? 1 : 0.2;
      stepTruck(t, { throttle, brake: 0, steer: 0, handbrake: false }, STEP, world);
      longest = Math.max(longest, t.airTime);
      if (t.z > 150) break;
    }
    return longest;
  };
  assert.ok(air(12) > 0.3, `fast air ${air(12)}`);
  assert.ok(air(0.5) < 0.05, `slow air ${air(0.5)}`);
});

test("landing reports an impact", () => {
  const world = worldOf();
  const t = createTruck({ x: 0, z: 0, heading: 0 }, world);
  t.y = 3;
  t.grounded = false;
  let impact = 0;
  for (let i = 0; i < 120; i++) {
    stepTruck(t, { throttle: 0, brake: 0, steer: 0, handbrake: false }, STEP, world);
    impact = Math.max(impact, t.impact);
  }
  assert.ok(impact > 5, `impact ${impact}`);
  assert.ok(t.grounded);
});

test("a wall bounces the truck back at any speed without tunnelling", () => {
  // A 0.4 m thick wall across the road at z = 30.
  const wall = [[-50, 30, 50, 30, 50, 30.4, -50, 30.4], 20];
  for (const speed of [8, 20, 33, 60]) {
    const world = worldOf(() => 0, [wall]);
    const t = createTruck({ x: 0, z: 15, heading: 0 }, world);
    t.vz = speed;
    const trace = drive(t, {}, 2, world);
    const deepest = Math.max(...trace.map((s) => s.z + 2.45 * Math.cos(s.heading)));
    assert.ok(deepest < 30, `${speed} m/s: nose reached ${deepest}`);
    assert.ok(t.vz < 0, `${speed} m/s: bounced back (${t.vz})`);
    assert.ok(trace.some((s) => s.bump > speed * 0.5));
  }
});

test("a glancing hit spins the truck and keeps most of its speed", () => {
  const wall = [[-50, 30, 50, 30, 50, 31, -50, 31], 20];
  const world = worldOf(() => 0, [wall]);
  const heading = (70 * Math.PI) / 180; // 20 degrees into the wall
  const t = createTruck({ x: 0, z: 20, heading }, world);
  t.vx = 20 * Math.sin(heading);
  t.vz = 20 * Math.cos(heading);
  const trace = drive(t, {}, 3, world);
  const hit = trace.findIndex((s) => s.bump > 0);
  assert.ok(hit > 0);
  assert.ok(Math.abs(trace[hit].yawRate) > 1, `spun: ${trace[hit].yawRate}`);
  const after = trace[hit + Math.round(0.5 / STEP)];
  assert.ok(speedOf(after) > 0.6 * speedOf(trace[hit - 1]), `kept ${speedOf(after)} of ${speedOf(trace[hit - 1])}`);
  assert.ok(Math.max(...trace.map((s) => s.z)) < 30);
});

test("a truck in the air clears a roof below it", () => {
  const shed = [[-10, 20, 10, 20, 10, 30, -10, 30], 1];
  const world = worldOf(() => 0, [shed]);
  const t = createTruck({ x: 0, z: 0, heading: 0 }, world);
  t.vz = 25;
  t.y = 6;
  t.vy = 6;
  t.grounded = false;
  drive(t, {}, 2, world);
  assert.ok(t.z > 40, `z ${t.z}`);
});

test("walls face outward whichever way a footprint winds", () => {
  for (const ring of [[0, 0, 10, 0, 10, 10, 0, 10], [0, 0, 0, 10, 10, 10, 10, 0]]) {
    const walls = createWalls(bounds);
    walls.addRing(Float32Array.from(ring), 10);
    const out = walls.pushCircle(5, -0.5, 1, 0);
    assert.ok(Math.abs(out.z + 0.5) < 1e-6 && out.nz < -0.99, `pushed out the -z side: ${JSON.stringify(out)}`);
    const inside = walls.pushCircle(5, 0.4, 1, 0);
    assert.ok(inside.z < -1.3, `centre just inside is pushed out: ${inside.z}`);
  }
});

test("a ray stops at the first wall it crosses", () => {
  const walls = createWalls(bounds);
  walls.addRing(Float32Array.from([10, -5, 20, -5, 20, 5, 10, 5]), 30);
  assert.ok(Math.abs(walls.raycast(0, 0, 40, 0, 2) - 0.25) < 1e-6);
  assert.equal(walls.raycast(0, 0, 40, 0, 35), 1, "passes over the roof");
  assert.equal(walls.raycast(0, 10, 40, 10, 2), 1);
});
