import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeArt } from "../src/art-format.js";
import { decodeDistrict } from "../src/district-format.js";
import { sampleHeight } from "../src/ground.js";
import { coveredBuildings, landmarkFrames, pointInFlatRing, roofParkSites, toLocal, toWorld, transitOpenings, waterLevelOf } from "../src/sf/landmark-sites.js";
import { blockLocator, treeSites } from "../src/sf/tree-sites.js";

const art = decodeArt(new Uint8Array(gunzipSync(readFileSync(new URL("../src/data/art.bin.gz", import.meta.url)))));
const district = decodeDistrict(new Uint8Array(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url)))));
const groundAt = (x, z) => sampleHeight(art.terrain, x, z);
const frames = landmarkFrames(art, groundAt);
const covering = new Set(["Transamerica Pyramid", "Salesforce Tower", "San Francisco Ferry Building", "Coit Tower", "San Francisco City Hall", "Oracle Park", "Grace Cathedral", "Chase Center"]);
const centroid = (r) => {
  let x = 0, z = 0;
  for (let k = 0; k < r.length; k += 2) [x, z] = [x + r[k], z + r[k + 1]];
  return [x / (r.length / 2), z / (r.length / 2)];
};

test("every landmark site in the art gets a model frame standing on its own outline", () => {
  assert.equal(frames.length, Object.keys(art.landmarks).length);
  for (const { name, s, f } of frames) {
    assert.ok(pointInFlatRing(s.ring, f.cx, f.cz) || name.startsWith("Cable Car"), `${name}'s origin is inside its outline`);
    assert.ok(f.y <= s.base && f.y > s.base - 3, `${name} stands at most 3 m under its site's base`);
    const [x, z] = toWorld(f, ...toLocal(f, s.ring[0], s.ring[1]));
    assert.ok(Math.hypot(x - s.ring[0], z - s.ring[1]) < 1e-6, "model and world frames invert");
  }
});

test("the covering landmarks replace their own footprints and nothing else", () => {
  const rings = frames.filter(({ name }) => covering.has(name)).map(({ s }) => s.ring);
  const covers = coveredBuildings(art.buildings, rings);
  for (const i of covers) assert.equal(art.buildings[i].type, "landmark");
  for (const { name, s } of frames.filter(({ name }) => covering.has(name))) {
    const own = art.buildings.findIndex((b) => b.type === "landmark" && pointInFlatRing(s.ring, ...centroid(b.ring)));
    if (own >= 0) assert.ok(covers.has(own), `${name} covers footprint ${own}`);
  }
  const ghirardelli = art.landmarks["Ghirardelli Square"].ring;
  for (const i of covers) assert.ok(!pointInFlatRing(ghirardelli, ...centroid(art.buildings[i].ring)), "Ghirardelli's buildings stay buildings");
  assert.equal(covers.size, 7);
});

test("the Transit Center opens over the two streets that run under it", () => {
  const { s, f } = frames.find(({ name }) => name === "Salesforce Transit Center");
  const ring = [];
  for (let i = 0; i < s.ring.length; i += 2) ring.push(toLocal(f, s.ring[i], s.ring[i + 1]));
  const openings = transitOpenings(art, f, ring, groundAt);
  assert.equal(openings.length, 2);
  for (const [x0, x1, floor] of openings) {
    assert.ok(x1 - x0 > 12 && x1 - x0 < 40, `an opening ${x1 - x0} m wide`);
    assert.ok(floor > 7, "a truck fits under it");
  }
});

test("street trees stand on sidewalks, never in the district's roadway", () => {
  const { sites, offSidewalk } = treeSites(art.trees, blockLocator(art.blocks), groundAt);
  assert.ok(sites.length > 22000, `${sites.length} trees placed`);
  assert.ok(offSidewalk < 5500, `${offSidewalk} trees left out`);
  // the district's own curb islands are what its ground draws as sidewalk and the truck's road test reads
  const onDistrictSidewalk = blockLocator(district.blocks.map((ring) => ({ ring })));
  const d = district.bounds;
  const inDistrict = sites.filter((s) => s.x > d.x0 && s.x < d.x1 && s.z > d.z0 && s.z < d.z1);
  assert.ok(inDistrict.length > 3000);
  assert.deepEqual(inDistrict.filter((s) => !onDistrictSidewalk(s.x, s.z)), []);
});

test("Salesforce Park's trees stand on the park, on the Transit Center's roof", () => {
  const park = art.landmarks["Salesforce Park"], tc = art.landmarks["Salesforce Transit Center"];
  const sites = roofParkSites(art);
  assert.ok(sites.length > 40);
  for (const s of sites) {
    assert.ok(pointInFlatRing(park.ring, s.x, s.z));
    assert.ok(Math.abs(s.y - (tc.base + tc.topH)) < 1);
  }
});

test("the bay's level is the hydro-flattened water", () => {
  assert.ok(Math.abs(waterLevelOf(art.terrain) - -1.1) < 0.15);
});
