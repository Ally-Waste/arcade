import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeArt } from "../src/art-format.js";
import { decodeDistrict } from "../src/district-format.js";
import { sampleHeight } from "../src/ground.js";
import { WALL_KINDS, createStreets, massGrid, planBuildings, wallKind } from "../src/sf/building-plan.js";

const art = decodeArt(new Uint8Array(gunzipSync(readFileSync(new URL("../src/data/art.bin.gz", import.meta.url)))));
const district = decodeDistrict(new Uint8Array(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url)))));
const d = district.bounds;
const inDistrict = (x, z) => x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1;
const groundAt = (x, z) => sampleHeight(inDistrict(x, z) ? district.terrain : art.terrain, x, z);
const square = (x0, z0, x1, z1) => [x0, z0, x1, z0, x1, z1, x0, z1];

test("the roadway is everywhere off the curb islands and out of the bay", () => {
  const streets = createStreets([{ ring: square(0, 0, 100, 100) }, { ring: square(120, 0, 220, 100) }], [square(300, 0, 400, 100)]);
  assert.ok(streets.blockAt(50, 50));
  assert.equal(streets.onRoadway(50, 50), false);
  assert.equal(streets.onRoadway(110, 50), true, "the street between two blocks");
  assert.equal(streets.onRoadway(350, 50), false, "the bay");
});

test("walls against a neighbour are party walls, walls onto the street are fronts, the rest rear walls", () => {
  const streets = createStreets([{ ring: square(0, 0, 100, 100) }]);
  // two row houses side by side along the block's south edge (z = 100), 10 m deep
  const b = (cx) => ({ theta: 0, masses: Float32Array.of(cx, 92, 8, 10) });
  const { all, massAt } = massGrid([b(46), b(54)], new Set());
  const m = all[0][0];
  const kind = (lx, lz) => wallKind(m, lx, lz, false, massAt, streets.onRoadway);
  assert.equal(kind(1, 0), WALL_KINDS.lotLine, "east wall against the neighbour");
  assert.equal(kind(0, 1), WALL_KINDS.entry, "south wall onto the street");
  assert.equal(kind(0, -1), WALL_KINDS.rear, "north wall onto the yard");
  assert.equal(wallKind(m, 0, 1, true, massAt, streets.onRoadway), WALL_KINDS.shop, "a parcel with retail floor space");
});

test("every building of the core stands on the drawn ground, with fronts on the street and details on the row houses", () => {
  const covers = new Set([0, 1, 2]);
  const plan = planBuildings(art, { groundAt, covers });
  const lowest = new Map();
  for (const box of plan.buckets.flat()) if (box.i !== undefined) lowest.set(box.i, Math.min(lowest.get(box.i) ?? Infinity, box.y - box.h / 2));
  let floating = 0;
  let checked = 0;
  art.buildings.forEach((b, i) => {
    if (covers.has(i) || b.masses.length === 0) return assert.equal(lowest.has(i), false, `building ${i} is not drawn as boxes`);
    const cs = Math.cos(b.theta), sn = Math.sin(b.theta);
    for (let k = 0; k < b.masses.length; k += 4) {
      const [cx, cz, w, dd] = b.masses.subarray(k, k + 4);
      for (const [u, v] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5], [0, 0]]) {
        const x = cx + u * w * cs + v * dd * sn, z = cz - u * w * sn + v * dd * cs;
        checked++;
        if (lowest.get(i) > groundAt(x, z) + 0.01) floating++;
      }
    }
  });
  assert.equal(floating, 0, `${floating} of ${checked} mass corners float`);
  assert.equal(plan.outlines.length, art.buildings.filter((b, i) => !covers.has(i) && b.masses.length === 0).length);
  const faces = plan.buckets.flat().flatMap((b) => b.faces);
  const share = (kind) => faces.filter((f) => f === kind).length / faces.length;
  assert.ok(share(WALL_KINDS.shop) + share(WALL_KINDS.entry) > 0.3, "street fronts");
  assert.ok(share(WALL_KINDS.lotLine) > 0.1, "party walls");
  for (const kind of ["bays", "garages", "steps", "gables", "spires"]) assert.ok(plan.details[kind].length > 50, `${kind}: ${plan.details[kind].length}`);
  assert.ok(plan.buckets.slice(3).every((b) => b.length > 50), "curtain-wall towers in all three glass styles");
});
