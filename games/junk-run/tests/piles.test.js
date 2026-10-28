import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import * as THREE from "three";
import { createCurbside } from "../src/curbside.js";
import { createDispatch } from "../src/dispatch.js";
import { decodeDistrict } from "../src/district-format.js";
import { buildPiles } from "../src/piles.js";
import { createWorld } from "../src/world.js";

const district = decodeDistrict(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url))));
const dispatch = createDispatch(district);
const world = createWorld(district, { station: dispatch.transfer.station });
const piles = buildPiles(dispatch, { heightAt: world.heightAt });
const at = new THREE.Vector3();

test("every stop's pile is built ahead of time: a big heap on the sidewalk, its front spilling into the gutter", () => {
  assert.equal(piles.length, dispatch.jobs.length);
  for (const { job, pieces } of piles) {
    assert.deepEqual(pieces.map((p) => p.kind).sort(), [...job.pile.items].sort(), `${job.name} builds every piece`);
    let nearest = Infinity, farthest = -Infinity;
    for (const p of pieces) {
      at.setFromMatrixPosition(p.home);
      const out = (at.x - job.curb.x) * job.out.x + (at.z - job.curb.z) * job.out.z;
      nearest = Math.min(nearest, out);
      farthest = Math.max(farthest, out);
    }
    assert.ok(nearest > -0.5 && nearest < 0.9, `${job.name}: the front rank is at the curb (${nearest.toFixed(2)} m)`);
    assert.ok(farthest < job.sidewalk + 0.2, `${job.name}: the heap stays off the building fronts`);
    assert.ok(pieces.every((p, i) => i === 0 || p.top <= pieces[i - 1].top), `${job.name}: the top of the heap clears first`);
  }
});

test("as the crew loads, the pile clears into the truck piece by piece, each piece lands once, and the last one says so", () => {
  const scene = new THREE.Scene();
  const curbside = createCurbside(scene, world, piles, { tipping: dispatch.transfer.station.floor, recycle: dispatch.transfer.station.recycle });
  const job = dispatch.jobs[0];
  const run = { target: { kind: "pickup", ...job }, phase: "driving", progress: 0 };
  const truck = { x: job.x, z: job.z, y: world.heightAt(job.x, job.z), heading: job.heading };
  const visible = () => piles[0].pieces.filter((p) => p.mesh.visible).length;
  curbside.update(run, truck, [], 0);
  assert.equal(visible(), piles[0].pieces.length, "the whole pile waits at the curb");
  const landed = [];
  const counts = [];
  for (let k = 1; k <= 20; k++) {
    run.progress = k / 20;
    landed.push(...curbside.update(run, truck, [], k / 20));
    counts.push(visible());
  }
  assert.ok(counts.every((n, i) => i === 0 || n <= counts[i - 1]) && counts.at(-1) === 0, `pieces left: ${counts.join(" ")}`);
  assert.ok(counts.some((n) => n > 0 && n < piles[0].pieces.length), "it clears a piece at a time");
  assert.deepEqual(landed.map((l) => l.kind).sort(), [...job.pile.items].sort());
  assert.deepEqual(landed.map((l) => Boolean(l.last)), landed.map((_, i) => i === landed.length - 1));
});

test("at the station everything hauled tumbles out: the appliances to the recycling bay, the rest onto the tipping floor", () => {
  const scene = new THREE.Scene();
  const { floor, recycle } = dispatch.transfer.station;
  const curbside = createCurbside(scene, world, piles, { tipping: floor, recycle });
  const run = { target: { kind: "transfer", ...dispatch.transfer }, phase: "over", progress: 0 };
  const truck = { x: dispatch.transfer.x, z: dispatch.transfer.z, y: world.heightAt(dispatch.transfer.x, dispatch.transfer.z), heading: 0 };
  const hauled = piles.flatMap((p) => p.pieces);
  const landed = [];
  landed.push(...curbside.update(run, truck, [{ type: "dumped", piles: dispatch.jobs.map((j) => j.pile) }], 0));
  assert.ok(curbside.dumping);
  for (let t = 0.05; t < 8; t += 0.05) landed.push(...curbside.update(run, truck, [], t));
  assert.ok(!curbside.dumping);
  assert.deepEqual(landed.map((l) => l.kind).sort(), hauled.map((p) => p.kind).sort(), "a crash for every piece");
  const within = (p, f) => Math.hypot(p.x - f.x, p.z - f.z) < Math.hypot(f.width, f.depth) / 2 + 1;
  const appliances = new Set(["fridge", "washer", "dryer"]);
  assert.ok(hauled.some((p) => appliances.has(p.kind)), "the shift hauls appliances");
  for (const p of hauled) {
    assert.ok(p.mesh.visible);
    at.setFromMatrixPosition(p.mesh.matrix);
    assert.ok(within(at, appliances.has(p.kind) ? recycle : floor), `the ${p.kind} landed in the wrong place`);
  }
});
