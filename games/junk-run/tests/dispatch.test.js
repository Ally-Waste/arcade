import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { STOPS, createDispatch, pileOf, resolvePlace } from "../src/dispatch.js";
import { decodeDistrict } from "../src/district-format.js";
import { sampleHeight } from "../src/ground.js";
import { createRun } from "../src/run.js";
import { createWorld } from "../src/world.js";

const district = decodeDistrict(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url))));
const dispatch = createDispatch(district);
const stops = dispatch.jobs;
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
    assert.ok(!district.buildings.some((b) => inside(b.ring, behind.x, behind.z)), `${s.name}: the pile would stand in a building`);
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

test("every stop is a pile of several pieces, its weight and units theirs added up, heavier piles bigger", () => {
  assert.deepEqual(pileOf(["couch", "mattress", "tv"]), { items: ["couch", "mattress", "tv"], units: 6, lb: 250 });
  for (const job of dispatch.jobs) assert.ok(job.pile.items.length >= 2, `${job.name} is a pile, not one piece`);
  const piles = dispatch.jobs.map((j) => j.pile).sort((a, b) => a.lb - b.lb);
  assert.ok(piles.every((p, i) => i === 0 || p.units >= piles[i - 1].units - 1), "weight and size rise together");
  assert.equal(STOPS.length, dispatch.jobs.length);
});

test("a shift is five stops, and the box holds every pile, so it is full at the last one", () => {
  assert.equal(dispatch.jobs.length, 5);
  const run = createRun(dispatch, district.start);
  assert.equal(run.capacity, dispatch.jobs.reduce((n, j) => n + j.pile.units, 0));
});

test("every pile is big: eight bulky pieces, its headline ones among them, and all of them count", () => {
  for (const [job, [, , headline]] of dispatch.jobs.map((j, i) => [j, STOPS[i]])) {
    assert.equal(job.pile.items.length, 8, `${job.name} has ${job.pile.items.length} pieces`);
    for (const kind of headline) assert.ok(job.pile.items.includes(kind), `${job.name} shows its ${kind}`);
    assert.ok(job.pile.lb >= 400 && job.pile.lb <= 900, `${job.name} weighs ${job.pile.lb} lb`);
  }
});

test("the route starts flat on Market, climbs Powell, takes an alley, and ends near the station", () => {
  const [first, ...rest] = dispatch.jobs;
  assert.ok(first.name.startsWith("Market") && height(first) < 20, "the first stop is on the flats along Market");
  assert.ok(rest.some((s) => height(s) > 25), "a stop up Nob Hill");
  const alleys = new Set(district.roads.links.filter((l) => l.flags & 32).map((l) => district.names[l.name]));
  assert.ok(STOPS.some(([, [street]]) => alleys.has(street)), "a stop in an alley");
  const last = dispatch.jobs[dispatch.jobs.length - 1];
  assert.ok(Math.hypot(last.x - dispatch.transfer.x, last.z - dispatch.transfer.z) < 600, "the last stop is near the station");
});

test("the transfer station is a shed off the street: its ring inside, the way in from the curb lane clear", () => {
  const site = dispatch.transfer.station;
  const [a, o] = site.local(dispatch.transfer.x, dispatch.transfer.z);
  assert.ok(Math.abs(a) < 17 - 7.5 && o > 7.5 && o < 26 - 7.5, `the ring at ${a.toFixed(1)}, ${o.toFixed(1)} sits inside the shed`);
  const plain = createWorld(district);
  const world = createWorld(district, { station: site });
  const street = site.at(a, -site.sidewalk - 4);
  const y = sampleHeight(district.terrain, street.x, street.z) + 0.5;
  assert.ok(plain.walls.raycast(street.x, street.z, dispatch.transfer.x, dispatch.transfer.z, y) < 1, "a building stood there before the station");
  assert.equal(world.walls.raycast(street.x, street.z, dispatch.transfer.x, dispatch.transfer.z, y), 1, "the drive in is open");
  const back = site.at(a, 30);
  assert.ok(world.walls.raycast(dispatch.transfer.x, dispatch.transfer.z, back.x, back.z, y) < 1, "the back wall stops the truck");
});
