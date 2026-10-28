import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeDistrict } from "../src/district-format.js";
import { createDispatch } from "../src/dispatch.js";
import { RULES, createRun, stepRun } from "../src/run.js";
import { STEP, createTruck, stepTruck } from "../src/truck.js";
import { createWorld } from "../src/world.js";
import { createPilot, plan } from "../tools/autopilot.mjs";
import { simulate } from "../tools/simulate.mjs";

const district = decodeDistrict(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url))));
const world = createWorld(district);
const graph = { nodes: Array.from(district.roads.nodes), links: district.roads.links.map((l) => ({ a: l.a, b: l.b, pts: Array.from(l.pts) })) };

const insideRing = (ring, x, z) => {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [xi, zi, xj, zj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
const insideBuilding = (x, z) =>
  district.buildings.some((b) => {
    const r = b.ring;
    let near = false;
    for (let k = 0; k < r.length && !near; k += 2) near = Math.abs(r[k] - x) < 80 && Math.abs(r[k + 1] - z) < 80;
    return near && insideRing(r, x, z);
  });

test("the committed district holds the box and the hills", () => {
  assert.equal(district.buildings.length > 4000, true);
  const top = district.terrain.heights.reduce((a, b) => Math.max(a, b));
  assert.ok(top > 100, `Nob Hill reaches ${top} m`);
});

test("on real streets, key-press steering serves two boxes, up Powell and back down to Market, never inside a building", () => {
  const truck = createTruck(district.start, world);
  const run = createRun(createDispatch(district), district.start, { ...RULES, clock: 600 }, "countdown");
  while (run.phase === "countdown") stepRun(run, truck, STEP);
  const controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  let pilot = null;
  let target = null;
  let keys = {};
  let minY = Infinity;
  let maxY = -Infinity;
  let air = 0;
  for (let i = 0; i < 360 / STEP && run.stops < 8; i++) {
    if (run.target !== target) {
      target = run.target;
      pilot = createPilot(plan(graph, truck, target));
    }
    if (i % 4 === 0) keys = pilot.keys(truck, target);
    const want = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    controls.steer += (want - controls.steer) * (1 - Math.exp(-(want === 0 ? 10 : 5) * STEP));
    controls.throttle = keys.gas ? 1 : 0;
    controls.brake = keys.brake ? 1 : 0;
    stepTruck(truck, controls, STEP, world);
    stepRun(run, truck, STEP);
    minY = Math.min(minY, truck.y);
    maxY = Math.max(maxY, truck.y);
    air = Math.max(air, truck.airTime);
    if (i % 60 === 0) assert.ok(!insideBuilding(truck.x, truck.z), `inside a building at ${truck.x}, ${truck.z}`);
  }
  assert.equal(run.stops, 8);
  assert.ok(maxY - minY > 25, `climbed ${maxY - minY} m`);
  assert.ok(air > 0.3, `longest air ${air} s`);
});

test("the clock economy: the autopilot's shift lasts two to four minutes at pace 1, and no pace runs away", () => {
  const steady = simulate(1);
  assert.ok(steady.seconds >= 120 && steady.seconds <= 240, `pace 1: ${steady.seconds} s`);
  assert.ok(steady.dumps >= 1, "it reaches the transfer station");
  const careful = simulate(0.8);
  assert.ok(careful.seconds >= 90 && careful.seconds <= steady.seconds, `pace 0.8: ${careful.seconds} s`);
  const quick = simulate(1.7);
  assert.ok(quick.seconds <= 360, `pace 1.7: ${quick.seconds} s`);
});
