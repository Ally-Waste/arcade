import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createDispatch, resolvePlace } from "../src/dispatch.js";
import { decodeDistrict } from "../src/district-format.js";
import { sampleHeight } from "../src/ground.js";
import { RULES } from "../src/run.js";

const district = decodeDistrict(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url))));
const dispatch = createDispatch(district);
const stops = [...dispatch.jobs, dispatch.transfer];
const height = (s) => sampleHeight(district.terrain, s.x, s.z);

const inside = (ring, x, z) => {
  let hit = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [xi, zi, xj, zj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};

test("every stop is a curb lane on a real street: off the sidewalk, out of buildings, a few metres from the curb", () => {
  for (const s of stops) {
    assert.ok(!district.blocks.some((r) => inside(r, s.x, s.z)), `${s.name} is on a sidewalk`);
    assert.ok(!district.buildings.some((b) => inside(b.ring, s.x, s.z)), `${s.name} is inside a building`);
    const curb = Math.hypot(s.curb.x - s.x, s.curb.z - s.z);
    assert.ok(curb <= 3.01, `${s.name} is ${curb.toFixed(1)} m from its curb`);
    const behind = { x: s.curb.x + s.out.x * 1.2, z: s.curb.z + s.out.z * 1.2 };
    assert.ok(!district.buildings.some((b) => inside(b.ring, behind.x, behind.z)), `${s.name}: the item would stand in a building`);
  }
});

test("a curb side flips which side of the street the ring sits on", () => {
  const place = ["POWELL ST", "SUTTER ST", "BUSH ST", 40];
  const right = resolvePlace(district, [...place, "right"]);
  const left = resolvePlace(district, [...place, "left"]);
  assert.ok(Math.hypot(right.x - left.x, right.z - left.z) > 4);
  assert.ok(right.out.x * left.out.x + right.out.z * left.out.z < -0.99);
});

test("the first stop is 800 ft straight down Market from the start", () => {
  const first = dispatch.jobs[0];
  const d = Math.hypot(first.x - district.start.x, first.z - district.start.z);
  assert.ok(Math.abs(d - 244) < 12, `${d} m`);
  const bearing = Math.atan2(first.x - district.start.x, first.z - district.start.z);
  assert.ok(Math.abs(Math.atan2(Math.sin(bearing - district.start.heading), Math.cos(bearing - district.start.heading))) < 0.05);
});

test("each box fills exactly, so the arrow turns to the station only with a full box", () => {
  let units = 0;
  const boxes = [];
  for (const job of dispatch.jobs) {
    if (units + job.item.units > RULES.capacity) {
      boxes.push(units);
      units = 0;
    }
    units += job.item.units;
  }
  boxes.push(units);
  assert.deepEqual(boxes, boxes.map(() => RULES.capacity));
  const loop = dispatch.jobs.slice(0, dispatch.loopFrom).reduce((n, j) => n + j.item.units, 0);
  assert.equal(loop % RULES.capacity, 0, "the loop starts on a fresh box");
});

test("the ramp starts on the flats along Market, climbs Nob Hill later, and ends each box near the station", () => {
  const [a, b, c, d] = dispatch.jobs;
  assert.ok([a, b, c, d].every((s) => height(s) < 20), "the first box is on the flats");
  assert.ok(a.name.startsWith("Market") && b.name.startsWith("Market"));
  assert.ok(Math.max(...dispatch.jobs.map(height)) > 70, "a stop near the top of Nob Hill");
  const later = dispatch.jobs.slice(2);
  assert.ok(later.filter((s) => height(s) > 20).length >= Math.floor(later.length / 3), "one stop in three is up a hill from the third on");
  assert.ok(stops.every((s) => s.z <= dispatch.transfer.z), "the station is the district's southernmost stop");
  let units = 0;
  for (const [k, job] of dispatch.jobs.entries()) {
    units += job.item.units;
    if (units < RULES.capacity) continue;
    units = 0;
    const d = Math.hypot(job.x - dispatch.transfer.x, job.z - dispatch.transfer.z);
    assert.ok(d < 800, `${job.name}, the last stop of a box, is ${Math.round(d)} m from the station`);
    assert.ok(k < 3 || d > 150, "every box after the first makes a real dump run");
  }
});
