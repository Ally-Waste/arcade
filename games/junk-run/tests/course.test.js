import test from "node:test";
import assert from "node:assert/strict";
import { COURSE } from "../src/course.js";
import { pileOf, resolvePlace } from "../src/dispatch.js";
import { sampleHeight } from "../src/ground.js";
import { RULES, createRun } from "../src/run.js";
import { course, district, setup, stationDoor, world } from "../tools/simulate.mjs";

const { traffic, roads, guide } = setup();

const insideRing = (ring, x, z) => {
  let hit = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [xi, zi, xj, zj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};

test("every stop is a curb lane on a real street: off the sidewalk, out of buildings, a few metres from the curb", () => {
  for (const s of course.jobs) {
    assert.ok(!district.blocks.some((r) => insideRing(r, s.x, s.z)), `${s.name} is on a sidewalk`);
    assert.ok(!district.buildings.some((b) => insideRing(b.ring, s.x, s.z)), `${s.name} is inside a building`);
    const curb = Math.hypot(s.curb.x - s.x, s.curb.z - s.z);
    assert.ok(curb <= 3.01, `${s.name} is ${curb.toFixed(1)} m from its curb`);
    const behind = { x: s.curb.x + s.out.x * 1.2, z: s.curb.z + s.out.z * 1.2 };
    assert.ok(!district.buildings.some((b) => insideRing(b.ring, behind.x, behind.z)), `${s.name}: the pile would stand in a building`);
  }
});

test("a curb side flips which side of the street the ring sits on", () => {
  const place = ["POWELL ST", "SUTTER ST", "BUSH ST", 40];
  const right = resolvePlace(district, [...place, "right"]);
  const left = resolvePlace(district, [...place, "left"]);
  assert.ok(Math.hypot(right.x - left.x, right.z - left.z) > 4);
  assert.ok(right.out.x * left.out.x + right.out.z * left.out.z < -0.99);
});

test("a run is five stops, each a big pile of eight bulky pieces, and the box holds every pile", () => {
  assert.deepEqual(pileOf(["couch", "mattress", "tv"]), { items: ["couch", "mattress", "tv"], units: 6, lb: 250 });
  assert.equal(course.jobs.length, 5);
  for (const [job, [, , headline]] of course.jobs.map((j, i) => [j, COURSE.stops[i]])) {
    assert.equal(job.pile.items.length, 8, `${job.name} has ${job.pile.items.length} pieces`);
    for (const kind of headline) assert.ok(job.pile.items.includes(kind), `${job.name} shows its ${kind}`);
  }
  assert.equal(createRun(course).capacity, course.jobs.reduce((n, j) => n + j.pile.units, 0));
});

test("every stop sits on the legal side of its street, facing the way its traffic runs", () => {
  for (const j of course.jobs) {
    const fx = Math.sin(j.heading), fz = Math.cos(j.heading);
    const lane = roads.at(j.x, j.z, 1).find((h) => h.ux * fx + h.uz * fz > 0.7);
    assert.ok(lane, `${j.name}: no lane runs the way the stop faces`);
    assert.ok(lane.lateral > 0, `${j.name} is left of its street's centreline`);
  }
});

test("the course is the same for everyone, starts on Nob Hill, and is short: about 1.4 km by the shortest legal way", () => {
  const walked = guide.walk(course.start.x, course.start.z, course.start.heading);
  const total = walked.at(-1).metres;
  assert.ok(total > 1100 && total < 1700, `${Math.round(total)} m`);
  assert.deepEqual([...new Set(walked.map((w) => w.leg))], [0, 1, 2, 3, 4, 5], "every target in order");
  const names = new Set(walked.map((w) => w.edge.name));
  for (const street of ["CALIFORNIA ST", "MONTGOMERY ST", "MARKET ST", "02ND ST"]) assert.ok(names.has(street), `through ${street}`);
  const top = sampleHeight(district.terrain, course.start.x, course.start.z);
  const bottom = sampleHeight(district.terrain, course.transfer.x, course.transfer.z);
  assert.ok(top - bottom > 40, `${(top - bottom).toFixed(0)} m down from Nob Hill`);
});

test("the guide's way to each stop is legal: every street it takes, it takes the way its traffic runs", () => {
  for (const w of guide.walk(course.start.x, course.start.z, course.start.heading)) {
    const link = district.roads.links[w.edge.link];
    if (link.oneway === 0) continue;
    // A one-way street has an edge only in its own direction, so walking it at all is legal; the check is that the
    // edge exists in the lane graph as that direction.
    assert.ok(traffic.net.out[w.edge.from].includes(w.edge), `${w.edge.name} taken against its traffic`);
  }
});

test("the guide points down the route, and straight at a stop once it is close", () => {
  const s = course.start;
  const way = guide.route(0, s.x, s.z, s.heading);
  assert.ok(way.bearing.x * Math.sin(s.heading) + way.bearing.z * Math.cos(s.heading) > 0.9, "down California St from the start");
  assert.ok(way.metres > 150 && way.metres < 260, `${Math.round(way.metres)} m to the first stop`);
  const j = course.jobs[0];
  const near = guide.route(0, j.x - Math.sin(j.heading) * 15, j.z - Math.cos(j.heading) * 15, j.heading);
  assert.ok(near.bearing.x * Math.sin(j.heading) + near.bearing.z * Math.cos(j.heading) > 0.95, "straight on into the ring");
  // Facing the wrong way, it says turn round.
  const back = guide.route(1, j.x, j.z, j.heading + Math.PI);
  assert.ok(back.bearing.x * Math.sin(j.heading + Math.PI) + back.bearing.z * Math.cos(j.heading + Math.PI) < 0.5);
});

test("the station stands on level ground, with its door on the street the guide arrives by", () => {
  const site = course.transfer.station;
  let lo = Infinity, hi = -Infinity;
  for (let a = -17; a <= 17; a += 2)
    for (let o = -6; o <= 26; o += 2) {
      const q = site.at(a, o);
      const h = sampleHeight(district.terrain, q.x, q.z);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  assert.ok(hi - lo < 1, `the ground rises ${(hi - lo).toFixed(1)} m under the shed`);
  assert.ok(roads.at(stationDoor.x, stationDoor.z, 1).length > 0, "the door is on a street");
});

test("the transfer station is a shed off the street: its ring inside, the way in from the curb lane clear", () => {
  const site = course.transfer.station;
  const [a, o] = site.local(course.transfer.x, course.transfer.z);
  assert.ok(Math.abs(a) < 17 - 7.5 && o > 7.5 && o < 26 - 7.5, `the ring at ${a.toFixed(1)}, ${o.toFixed(1)} sits inside the shed`);
  const street = site.at(a, -site.sidewalk - 4);
  const y = sampleHeight(district.terrain, street.x, street.z) + 0.5;
  assert.ok(district.buildings.some((b) => site.covers(b.ring)), "the station takes the place of a building");
  assert.equal(world.walls.raycast(street.x, street.z, course.transfer.x, course.transfer.z, y), 1, "the drive in is open");
  const back = site.at(a, 30);
  assert.ok(world.walls.raycast(course.transfer.x, course.transfer.z, back.x, back.z, y) < 1, "the back wall stops the truck");
});
