import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeDistrict } from "../src/district-format.js";
import { TRICKS, createSense, detectTricks } from "../src/tricks.js";
import { STEP, createTruck, stepTruck } from "../src/truck.js";
import { createWorld } from "../src/world.js";

const district = decodeDistrict(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url))));
const world = createWorld(district);
const MPH = 1 / 2.237;

// A street's centreline between two of its cross streets, as one polyline.
function block(street, from, to) {
  const id = (name) => district.names.indexOf(name);
  const node = (a, b) => {
    const seen = new Map();
    for (const l of district.roads.links)
      for (const n of [l.a, l.b]) {
        const m = (seen.get(n) ?? 0) | (l.name === id(a) ? 1 : 0) | (l.name === id(b) ? 2 : 0);
        seen.set(n, m);
        if (m === 3) return n;
      }
  };
  const mine = district.roads.links.filter((l) => l.name === id(street));
  const [start, end] = [node(street, from), node(street, to)];
  // Breadth first along the street's own links, from one cross street to the other.
  const via = new Map([[start, null]]);
  for (let queue = [start]; queue.length && !via.has(end); ) {
    const at = queue.shift();
    for (const l of mine) {
      const next = l.a === at ? l.b : l.b === at ? l.a : null;
      if (next === null || via.has(next)) continue;
      via.set(next, { l, from: at });
      queue.push(next);
    }
  }
  const legs = [];
  for (let at = end; at !== start; at = via.get(at).from) legs.unshift(via.get(at));
  const pts = [];
  for (const { l, from: at } of legs) {
    const seq = [];
    for (let k = 0; k < l.pts.length; k += 2) seq.push([l.pts[k], l.pts[k + 1]]);
    if (l.a !== at) seq.reverse();
    for (const [x, z] of pts.length ? seq.slice(1) : seq) pts.push(x, z);
  }
  return pts;
}

// Holds a speed along the line, steering onto it, and returns the air tricks and the longest spell off the ground.
function drive(pts, mph) {
  const speed = mph * MPH;
  const t = createTruck({ x: pts[0], z: pts[1], heading: Math.atan2(pts[2] - pts[0], pts[3] - pts[1]) }, world);
  t.vx = Math.sin(t.heading) * speed;
  t.vz = Math.cos(t.heading) * speed;
  const sense = createSense();
  let k = 2;
  let tricks = 0;
  let longest = 0;
  for (let i = 0; i < 90 / STEP; i++) {
    while (k < pts.length - 2 && Math.hypot(pts[k] - t.x, pts[k + 1] - t.z) < 6) k += 2;
    if (Math.hypot(pts[pts.length - 2] - t.x, pts[pts.length - 1] - t.z) < 10) break;
    const want = Math.atan2(pts[k] - t.x, pts[k + 1] - t.z);
    const err = Math.atan2(Math.sin(want - t.heading), Math.cos(want - t.heading));
    const v = Math.hypot(t.vx, t.vz);
    stepTruck(t, { throttle: v < speed ? 1 : 0, brake: v > speed + 1 ? 0.3 : 0, steer: Math.max(-1, Math.min(1, -err * 3)), handbrake: false }, STEP, world);
    longest = Math.max(longest, t.airTime);
    tricks += detectTricks(sense, t, STEP, [], TRICKS).filter((x) => x === "air").length;
  }
  return { tricks, longest };
}

const HILLS = [
  ["POWELL ST", "GEARY ST", "CALIFORNIA ST", 40],
  ["MASON ST", "GEARY ST", "CALIFORNIA ST", 35],
  ["JONES ST", "SUTTER ST", "SACRAMENTO ST", 35],
  ["TAYLOR ST", "SUTTER ST", "SACRAMENTO ST", 35],
];

for (const [street, from, to, mph] of HILLS) {
  test(`cresting ${street} at ${mph} mph gets air worth a trick, both ways, and never a runaway float`, () => {
    const up = block(street, from, to);
    const down = [];
    for (let k = up.length - 2; k >= 0; k -= 2) down.push(up[k], up[k + 1]);
    for (const [way, pts] of [["up", up], ["down", down]]) {
      const { tricks, longest } = drive(pts, mph);
      assert.ok(tricks >= 1, `${way}: ${tricks} air tricks, longest ${longest.toFixed(2)} s`);
      assert.ok(longest < 1.4, `${way}: ${longest.toFixed(2)} s in the air`);
    }
  });
}

test("the flats keep the truck on the ground at speed", () => {
  for (const [street, from, to] of [["FOLSOM ST", "02ND ST", "05TH ST"], ["MISSION ST", "02ND ST", "05TH ST"], ["HOWARD ST", "02ND ST", "05TH ST"]]) {
    const { tricks, longest } = drive(block(street, from, to), 50);
    assert.equal(tricks, 0, `${street}: ${longest.toFixed(2)} s off the ground`);
  }
});
