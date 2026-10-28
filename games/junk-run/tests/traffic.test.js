import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeDistrict } from "../src/district-format.js";
import { TRAFFIC, createTraffic, pointOn, signalAt } from "../src/traffic.js";
import { TRICKS, createSense, detectTricks, createCombo, stepCombo } from "../src/tricks.js";
import { STEP, createTruck, stepTruck } from "../src/truck.js";
import { createWorld } from "../src/world.js";
import { insideRing } from "../src/streets.js";

const district = decodeDistrict(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url))));
const world = createWorld(district);
const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const onIsland = (x, z) => district.blocks.some((r) => insideRing(r, x, z));
const inBuilding = (x, z) =>
  district.buildings.some((b) => Math.abs(b.ring[0] - x) < 120 && Math.abs(b.ring[1] - z) < 120 && insideRing(b.ring, x, z));

// A traffic with only what a test places, on a flat world so the truck sits still.
const flat = { ...world, heightAt: () => 0, gradientAt: (x, z, out) => ((out.x = 0), (out.z = 0), out) };
function quiet(signalNodes = new Set()) {
  return createTraffic(district, { heightAt: () => 0, walls: world.walls, signalNodes, rules: { ...TRAFFIC, cars: [1, 1], buses: 0 } });
}
const parked = (x, z, heading) => ({ ...createTruck({ x, z, heading }, flat), y: 0, groundY: 0 });

test("lanes run on the roadway, right of the centre on two-way streets", () => {
  const traffic = quiet();
  let samples = 0;
  let off = 0;
  for (const e of traffic.net.edges) {
    for (const offset of e.lanes) {
      if (!e.alley && e.lanes.length && e.width > 9 && district.roads.links[e.link].oneway === 0) assert.ok(offset > 0, `${e.name}: a two-way lane left of centre`);
      for (let s = 2; s < e.len - 2; s += 10) {
        const p = pointOn(e, s, offset, {});
        samples++;
        if (onIsland(p.x, p.z)) off++;
      }
    }
  }
  assert.ok(off / samples < 0.03, `${off} of ${samples} lane samples on a curb island`);
});

test("a minute of traffic around a parked truck moves, keeps out of buildings, and never charges a parked truck for a hit", () => {
  const traffic = createTraffic(district, { heightAt: world.heightAt, walls: world.walls, signalNodes: new Set() });
  const truck = createTruck(district.start, world);
  traffic.populate(truck);
  let moved = 0;
  let samples = 0;
  let worst = 0;
  let inside = 0;
  for (let i = 0; i < 60 / STEP; i++) {
    stepTruck(truck, { ...IDLE, handbrake: true }, STEP, world);
    traffic.step(STEP, truck, { elapsed: i * STEP });
    worst = Math.max(worst, truck.bump);
    if (i % 600 !== 0) continue;
    for (const v of traffic.vehicles) {
      if (!v.live) continue;
      samples++;
      moved += v.v;
      if (inBuilding(v.x, v.z)) inside++;
    }
  }
  const live = traffic.vehicles.filter((v) => v.live);
  assert.ok(live.length >= TRAFFIC.cars[0], `${live.length} vehicles live`);
  assert.ok(inside / samples < 0.01, `${inside} of ${samples} samples inside a building`);
  assert.ok(moved / samples > 4, `mean speed ${(moved / samples).toFixed(1)} m/s`);
  assert.ok(worst < TRICKS.crash, `the parked truck was charged a ${worst.toFixed(1)} m/s hit`);
});

test("cable cars run up and down their lines on the tracks, at the cable's speed", () => {
  const traffic = quiet();
  const cars = traffic.vehicles.filter((v) => v.kind === "cable");
  assert.deepEqual([...new Set(cars.map((c) => c.line.name))].sort(), ["CALIFORNIA ST", "POWELL ST"]);
  const truck = parked(5000, 5000, 0);
  const start = cars.map((c) => c.dir);
  let top = 0;
  for (let i = 0; i < 600 / STEP; i++) {
    traffic.step(STEP, truck);
    for (const c of cars) top = Math.max(top, c.v);
  }
  assert.ok(top <= 4.2 + 1e-6 && top > 4, `top speed ${top}`);
  assert.ok(cars.some((c, i) => c.dir !== start[i]), "a car reached the end of its line and turned round");
  const line = new Set(["POWELL ST", "CALIFORNIA ST"].map((n) => district.names.indexOf(n)));
  for (const c of cars) {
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

test("a driver stops at a red light, and goes on the green", () => {
  const traffic = quiet();
  const e = traffic.net.edges.find((x) => !x.alley && x.len > 80 && traffic.net.out[x.to].length > 2);
  const signalled = quiet(new Set([e.to]));
  const edge = signalled.net.edges[e.id];
  assert.ok(edge.signal);
  const car = signalled.vehicles.find((v) => v.kind === "sedan");
  // The truck waits off to the side, out of the car's path but near enough that it stays live.
  const beside = pointOn(edge, edge.len / 2, -40, {});
  const truck = parked(beside.x, beside.z, 0);
  // Step to the start of a red for this approach, then put the car 50 m back from the line.
  let guard = 0;
  while (signalAt(edge, signalled.time) !== "red" && guard++ < 4000) signalled.step(STEP, truck);
  car.runsReds = false;
  signalled.place(car, edge, 0, Math.max(0, edge.len - edge.setback - 50));
  car.runRed = false;
  car.v = 10;
  const line = edge.len - edge.setback;
  let stoppedAt = null;
  for (let i = 0; i < 30 / STEP; i++) {
    const light = signalAt(edge, signalled.time);
    signalled.step(STEP, truck);
    if (car.edge !== edge) break;
    if (light === "red" && car.v < 0.1 && stoppedAt === null) stoppedAt = car.s + car.half;
  }
  assert.ok(stoppedAt !== null && stoppedAt <= line + 0.5 && stoppedAt > line - 8, `stopped with its nose at ${stoppedAt?.toFixed(1)}, the line at ${line.toFixed(1)}`);
  assert.notEqual(car.edge, edge, "it went on when the light changed");
});

test("passing a car close at speed is a near miss; hitting it is a crash that costs speed and the multiplier", () => {
  const traffic = quiet();
  const car = traffic.vehicles.find((v) => v.kind === "sedan");
  const e = traffic.net.edges.find((x) => !x.alley && x.len > 120 && x.lanes.length >= 1);
  traffic.place(car, e, 0, e.len / 2);
  car.v = 0;
  car.v0 = 0.001;
  const h = car.heading;
  const fx = Math.sin(h), fz = Math.cos(h);
  const rx = -fz, rz = fx;

  // Alongside, 0.4 m between the truck's side and the car's, at 15 m/s.
  const side = car.halfWidth + TRICKS.radius + 0.4;
  const pass = parked(car.x - fx * 30 + rx * side, car.z - fz * 30 + rz * side, h);
  pass.vx = fx * 15;
  pass.vz = fz * 15;
  const sense = createSense();
  const found = [];
  for (let i = 0; i < 4 / STEP; i++) {
    stepTruck(pass, { ...IDLE, throttle: 0.3 }, STEP, flat);
    traffic.step(STEP, pass);
    found.push(...detectTricks(sense, pass, STEP, traffic.obstacles(pass), TRICKS));
  }
  assert.deepEqual(found, ["near"]);

  // Head on into its side at 15 m/s.
  traffic.place(car, e, 0, e.len / 2);
  car.v = 0;
  const ram = parked(car.x + rx * 12, car.z + rz * 12, Math.atan2(-rx, -rz));
  ram.vx = -rx * 15;
  ram.vz = -rz * 15;
  const combo = createCombo();
  combo.level = 3;
  let crashed = false;
  for (let i = 0; i < 1.5 / STEP; i++) {
    stepTruck(ram, IDLE, STEP, flat);
    traffic.step(STEP, ram);
    if (stepCombo(combo, STEP, [], ram.bump, TRICKS) === "lost") crashed = true;
  }
  assert.ok(crashed && combo.level === 1, "the hit reset the multiplier");
  assert.ok(Math.hypot(ram.vx, ram.vz) < 12, `the truck kept ${Math.hypot(ram.vx, ram.vz).toFixed(1)} m/s`);
  assert.ok(Math.hypot(car.offX, car.offZ) > 1, "the car was knocked out of its lane");
});
