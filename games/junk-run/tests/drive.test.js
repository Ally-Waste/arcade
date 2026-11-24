import test from "node:test";
import assert from "node:assert/strict";
import { course, simulate, world } from "../tools/simulate.mjs";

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

test("a careful stand-in driver finishes the whole road test on empty streets with a perfect safety score", () => {
  let steps = 0;
  let minY = Infinity, maxY = -Infinity;
  const r = simulate({ pace: 1, cars: false, onStep: (t) => {
    if (steps++ % 60 === 0) assert.ok(!insideBuilding(t.x, t.z), `inside a building at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`);
    minY = Math.min(minY, t.y);
    maxY = Math.max(maxY, t.y);
  } });
  assert.ok(r.finished, JSON.stringify(r.stuckAt));
  assert.equal(r.stops, 5);
  assert.equal(r.splits.length, 6);
  assert.deepEqual(r.infractions, {}, "keeping to the limit, the lights and its lane earns no tickets");
  assert.equal(r.safety, 100);
  assert.ok(r.time > 120 && r.time < 200, `${r.time} s`);
  assert.ok(maxY - minY > 40, `came down ${(maxY - minY).toFixed(0)} m`);
});

test("the timed lights carry a driver keeping a legal pace: no red light stops it for long", () => {
  let held = 0;
  simulate({ pace: 1, cars: false, onStep: (t, run) => {
    if (Math.hypot(t.vx, t.vz) < 0.5 && run.inRing === "out" && run.progress === 0) held += 1 / 120;
  } });
  assert.ok(held < 25, `${held.toFixed(1)} s held at lights`);
});

test("flooring it is faster, and the examiner tickets every bit of it", () => {
  const careful = simulate({ pace: 1, cars: false });
  const reckless = simulate({ pace: 1.4, cars: false, reckless: true });
  assert.ok(reckless.finished);
  assert.ok(reckless.time < careful.time - 30, `${reckless.time} s against ${careful.time} s`);
  assert.ok(reckless.infractions.speeding >= 5, JSON.stringify(reckless.infractions));
  assert.ok(reckless.safety < 50, `safety ${reckless.safety}`);
});

test("in traffic, a careful stand-in driver finishes without running a red or speeding, with a scrape or two at most", () => {
  // The truck now ploughs on through a touch instead of stopping dead, so squeezing past an oncoming bus on a narrow
  // street can count as a collision even for a careful driver.
  const r = simulate({ pace: 1, seed: 9 });
  assert.ok(r.finished, JSON.stringify(r.stuckAt));
  assert.ok((r.infractions.collision ?? 0) <= 3, JSON.stringify(r.infractions));
  assert.ok(!r.infractions.redLight && !r.infractions.speeding, JSON.stringify(r.infractions));
});

test("in traffic, driving wild is about twice as fast as driving carefully", () => {
  const careful = simulate({ pace: 1, seed: 9 });
  const wild = simulate({ pace: 1.4, reckless: true, seed: 9 });
  assert.ok(wild.finished && wild.time < careful.time * 0.65, `${wild.time} s wild against ${careful.time} s careful`);
});
