import test from "node:test";
import { SAFETY } from "../src/safety.js";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeDistrict } from "../src/district-format.js";
import { TRAFFIC, createTraffic, pointOn, signalAt } from "../src/traffic.js";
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
  return createTraffic(district, { heightAt: () => 0, signalNodes, rules: { ...TRAFFIC, cars: [1, 1], buses: 0 } });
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
  const traffic = createTraffic(district, { heightAt: world.heightAt, signalNodes: new Set() });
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
  // A car shoving the truck moves it a little; that is never the truck's collision.
  assert.ok(worst < SAFETY.collision, `the parked truck was charged a ${worst.toFixed(1)} m/s hit`);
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
  // Step to the start of a red for this approach, then put the car 35 m back from the line.
  let guard = 0;
  while (signalAt(edge, signalled.time) === "red" && guard++ < 4000) signalled.step(STEP, truck);
  while (signalAt(edge, signalled.time) !== "red" && guard++ < 8000) signalled.step(STEP, truck);
  car.runsReds = false;
  signalled.place(car, edge, 0, Math.max(0, edge.len - edge.setback - 35));
  car.runRed = false;
  car.v = 8;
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

test("the truck ploughs through a car: it keeps most of its speed, the car is sent sliding and spinning, then pulls back into its lane", () => {
  const traffic = quiet();
  const car = traffic.vehicles.find((v) => v.kind === "sedan");
  const e = traffic.net.edges.find((x) => !x.alley && x.len > 120 && x.lanes.length >= 1);
  traffic.place(car, e, 0, e.len / 2);
  car.v = 6;
  const h = car.heading;
  const rx = -Math.cos(h), rz = Math.sin(h);
  // Into its side at 12 m/s.
  const ram = parked(car.x + rx * 10, car.z + rz * 10, Math.atan2(-rx, -rz));
  ram.vx = -rx * 12;
  ram.vz = -rz * 12;
  let hardest = 0;
  let farthest = 0;
  for (let i = 0; i < 0.6 / STEP; i++) {
    stepTruck(ram, IDLE, STEP, flat);
    for (const hit of traffic.step(STEP, ram)) hardest = Math.max(hardest, hit.speed);
    farthest = Math.max(farthest, Math.hypot(car.offX, car.offZ));
  }
  assert.ok(hardest >= 8, `the contact was reported at ${hardest.toFixed(1)} m/s`);
  assert.ok(Math.hypot(ram.vx, ram.vz) > 7, `the truck kept ${Math.hypot(ram.vx, ram.vz).toFixed(1)} m/s`);
  assert.ok(farthest > 2, `the car slid ${farthest.toFixed(1)} m`);
  assert.notEqual(car.yaw, 0, "it spun");
  assert.ok(traffic.honks.some((k) => k.id === car.id), "its driver honked");
  // Left alone, it comes to rest and eases back to its lane.
  const away = parked(car.x + 400, car.z, 0);
  for (let i = 0; i < 8 / STEP; i++) traffic.step(STEP, away);
  assert.ok(Math.hypot(car.offX, car.offZ) < 0.3 && Math.abs(car.yaw) < 0.05, `back in lane: ${Math.hypot(car.offX, car.offZ).toFixed(2)} m off, yaw ${car.yaw.toFixed(2)}`);
});

test("a bus barely gives, and a cable car not at all: the truck comes off worse", () => {
  const traffic = createTraffic(district, { heightAt: () => 0, signalNodes: new Set(), rules: { ...TRAFFIC, cars: [0, 0], buses: 1 } });
  const bus = traffic.vehicles.find((x) => x.kind === "bus");
  const e = traffic.net.edges.find((x) => !x.alley && x.len > 120 && x.lanes.length >= 1);
  traffic.place(bus, e, 0, e.len / 2);
  bus.v = 0;
  const cable = traffic.vehicles.find((x) => x.kind === "cable");
  for (const v of [bus, cable]) {
    const h = v.heading;
    const rx = -Math.cos(h), rz = Math.sin(h);
    const ram = parked(v.x + v.offX + rx * 9, v.z + v.offZ + rz * 9, Math.atan2(-rx, -rz));
    ram.y = v.y;
    ram.groundY = v.y;
    ram.vx = -rx * 12;
    ram.vz = -rz * 12;
    for (let i = 0; i < 0.8 / STEP; i++) {
      stepTruck(ram, IDLE, STEP, flat);
      ram.y = v.y;
      traffic.step(STEP, ram);
    }
    assert.ok(Math.hypot(ram.vx, ram.vz) < 6, `${v.kind}: the truck kept ${Math.hypot(ram.vx, ram.vz).toFixed(1)} m/s`);
  }
});
