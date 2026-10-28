import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeDistrict } from "../src/district-format.js";
import { CABLE, createCableCars, pointOn } from "../src/cable-cars.js";
import { STEP, createTruck, stepTruck } from "../src/truck.js";

const district = decodeDistrict(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url))));
const flat = { heightAt: () => 0, gradientAt: (x, z, out) => ((out.x = 0), (out.z = 0), out), walls: { pushCircle: (x, z, r, y, out) => ((out.depth = 0), out) } };
const away = { x: 5000, z: 5000, y: 0, heading: 0, vx: 0, vz: 0, yawRate: 0 };

test("cable cars run up and down their lines on the tracks, at the cable's speed, and turn round at the ends", () => {
  const cable = createCableCars(district);
  assert.deepEqual([...new Set(cable.cars.map((c) => c.line.name))].sort(), ["CALIFORNIA ST", "POWELL ST"]);
  const start = cable.cars.map((c) => c.dir);
  let top = 0;
  for (let i = 0; i < 600 / STEP; i++) {
    cable.step(STEP, away);
    for (const c of cable.cars) top = Math.max(top, c.v);
  }
  assert.ok(top <= 4.2 + 1e-6 && top > 4, `top speed ${top}`);
  assert.ok(cable.cars.some((c, i) => c.dir !== start[i]), "a car reached the end of its line and turned round");
  const line = new Set(["POWELL ST", "CALIFORNIA ST"].map((n) => district.names.indexOf(n)));
  for (const c of cable.cars) {
    let near = Infinity;
    for (const l of district.roads.links) {
      if (!line.has(l.name)) continue;
      for (let k = 2; k < l.pts.length; k += 2) {
        const ax = l.pts[k - 2], az = l.pts[k - 1], ex = l.pts[k] - ax, ez = l.pts[k + 1] - az;
        const t = Math.max(0, Math.min(1, ((c.x - ax) * ex + (c.z - az) * ez) / (ex * ex + ez * ez)));
        near = Math.min(near, Math.hypot(c.x - ax - ex * t, c.z - az - ez * t));
      }
    }
    assert.ok(near < 2.2, `cable car ${c.id} is ${near.toFixed(1)} m off its street's centreline`);
  }
});

test("a cable car stops well short of a truck on the rails ahead, waits, and goes on when it moves", () => {
  const cable = createCableCars(district);
  const car = cable.cars[0];
  car.dwell = 0;
  car.v = 4.2;
  car.s = 100;
  // The truck parked on the rails 30 m ahead.
  const spot = pointOn(car.track, car.s + 30, 0, {});
  const truck = { ...away, x: spot.x, z: spot.z, heading: spot.heading };
  let closest = Infinity;
  for (let i = 0; i < 20 / STEP; i++) {
    cable.step(STEP, truck);
    car.dwell = 0;
    closest = Math.min(closest, Math.hypot(car.x - truck.x, car.z - truck.z) - CABLE.half - 3.7);
  }
  assert.ok(car.v < 0.01 && car.waiting, "it waits");
  assert.ok(closest > CABLE.stand - 3, `it came within ${closest.toFixed(1)} m of the truck`);
  truck.x = truck.z = 5000;
  for (let i = 0; i < 5 / STEP; i++) {
    cable.step(STEP, truck);
    car.dwell = 0;
  }
  assert.ok(car.v > 3 && !car.waiting, "it went on");
});

test("a truck driven into a cable car is halted softly: no bounce, no bump, no hit", () => {
  const cable = createCableCars(district);
  const car = cable.cars[0];
  const h = car.heading;
  const rx = -Math.cos(h), rz = Math.sin(h);
  const truck = createTruck({ x: car.x + rx * 9, z: car.z + rz * 9, heading: Math.atan2(-rx, -rz) }, flat);
  truck.vx = -rx * 12;
  truck.vz = -rz * 12;
  let bump = 0;
  for (let i = 0; i < 1.5 / STEP; i++) {
    stepTruck(truck, { throttle: 0, brake: 0, steer: 0, handbrake: false }, STEP, flat);
    car.v = 0;
    car.dwell = 1;
    cable.step(STEP, truck);
    bump = Math.max(bump, truck.bump);
    assert.equal(truck.hit, null);
  }
  assert.equal(bump, 0, "the halt is not a hit");
  const along = (truck.x - car.x) * rx + (truck.z - car.z) * rz;
  assert.ok(along > CABLE.halfWidth, `the truck stopped ${along.toFixed(2)} m out from the car's middle`);
  assert.ok(Math.hypot(truck.vx, truck.vz) < 1, "and no faster than a crawl");
});
