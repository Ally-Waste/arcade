import test from "node:test";
import assert from "node:assert/strict";
import { course, simulate, world } from "../tools/simulate.mjs";
import { RULES, createRun, press, stepRun } from "../src/run.js";
import { STEP, createTruck, stepTruck } from "../src/truck.js";
import { along, createPilot } from "../tools/autopilot.mjs";

const district = world.district;
const insideRing = (ring, x, z) => {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [xi, zi, xj, zj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
};
const standing = district.buildings.filter((b) => !course.transfer.station.covers(b.ring));
const insideBuilding = (x, z) =>
  standing.some((b) => {
    const r = b.ring;
    let near = false;
    for (let k = 0; k < r.length && !near; k += 2) near = Math.abs(r[k] - x) < 80 && Math.abs(r[k + 1] - z) < 80;
    return near && insideRing(r, x, z);
  });

test("on real streets, key-press steering drives the whole time trial, up Nob Hill and down to the dump, on the course", () => {
  const truck = createTruck(course.start, world);
  const run = createRun(course, RULES);
  press(run, "start");
  while (run.phase === "countdown") stepRun(run, truck, STEP);
  const controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  const door = course.transfer.station.at(-6, -course.transfer.sidewalk - 7);
  let pilot = null;
  let target = null;
  let keys = {};
  let progress = 0;
  let minY = Infinity;
  let maxY = -Infinity;
  let air = 0;
  for (let i = 0; i < 300 / STEP && run.phase === "driving"; i++) {
    if (run.target !== target) {
      target = run.target;
      const leg = along(course.line, truck, target, progress, target.kind === "transfer" ? door : null);
      progress = leg.at;
      pilot = createPilot(leg.route, 1.5);
    }
    if (i % 4 === 0) keys = pilot.keys(truck, target, i * STEP);
    const want = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    controls.steer += (want - controls.steer) * (1 - Math.exp(-(want === 0 ? 10 : 5) * STEP));
    controls.throttle = keys.gas ? 1 : 0;
    controls.brake = keys.brake ? 1 : 0;
    stepTruck(truck, controls, STEP, world);
    stepRun(run, truck, STEP, world);
    minY = Math.min(minY, truck.y);
    maxY = Math.max(maxY, truck.y);
    air = Math.max(air, truck.airTime);
    if (i % 60 === 0) {
      assert.ok(!insideBuilding(truck.x, truck.z), `inside a building at ${truck.x}, ${truck.z}`);
      assert.ok(course.inside(truck.x, truck.z) || course.transfer.station.inside(truck.x, truck.z), `off the course at ${truck.x.toFixed(0)}, ${truck.z.toFixed(0)}`);
    }
  }
  assert.equal(run.stops, 5);
  assert.ok(run.finished, "it dumped at the station");
  assert.equal(run.splits.length, 6);
  assert.ok(maxY - minY > 40, `climbed ${(maxY - minY).toFixed(0)} m`);
  assert.ok(air > 0.4, `${air.toFixed(2)} s of air`);
});

test("the course takes a quick stand-in driver about two minutes, and the shortcut is quicker, by a little", () => {
  const main = simulate(1.8);
  const cut = simulate(1.8, { shortcut: true });
  assert.ok(main.finished && cut.finished, `${JSON.stringify(main.stuckAt)} ${JSON.stringify(cut.stuckAt)}`);
  assert.ok(main.time > 90 && main.time < 140, `main route ${main.time} s`);
  assert.ok(cut.time < main.time && cut.time > main.time - 15, `shortcut ${cut.time} s against ${main.time} s`);
  assert.ok(main.tricks.grit >= 1 && main.tricks.air >= 1, `the climb and the jumps: ${JSON.stringify(main.tricks)}`);
});
