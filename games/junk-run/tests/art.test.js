import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeArt } from "../src/art-format.js";
import { decodeDistrict } from "../src/district-format.js";

const art = decodeArt(new Uint8Array(gunzipSync(readFileSync(new URL("../src/data/art.bin.gz", import.meta.url)))));
const district = decodeDistrict(new Uint8Array(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url)))));

test("the art file covers the district and carries every building with its masses", () => {
  const { box } = art;
  const d = district.bounds;
  assert.ok(box.x0 < d.x0 && box.z0 < d.z0 && box.x1 > d.x1 && box.z1 > d.z1);
  assert.equal(art.buildings.length, 15735);
  const withMasses = art.buildings.filter((b) => b.masses.length > 0).length;
  assert.ok(withMasses > 15000, `${withMasses} buildings have masses`);
  for (const b of art.buildings.slice(0, 200)) {
    assert.ok(b.roof >= b.base - 0.5 && b.peak >= b.roof - 0.5, "base <= roof <= peak");
    assert.ok(art.types.includes(b.type) && art.palettes.includes(b.palette));
  }
});

test("the district's buildings are the art's, footprint for footprint", () => {
  const key = (ring) => `${Math.round(ring[0] * 10)},${Math.round(ring[1] * 10)}`;
  const inArt = new Set(art.buildings.map((b) => key(b.ring)));
  const missing = district.buildings.filter((b) => !inArt.has(key(b.ring))).length;
  assert.equal(missing, 0);
});

test("ground, trees and landmarks decode to plausible values", () => {
  const t = art.terrain;
  assert.equal(t.heights.length, t.w * t.h);
  const peak = t.heights.reduce((a, b) => Math.max(a, b));
  assert.ok(peak > 100 && peak < 140, `highest ground ${peak}`);
  assert.equal(art.mask.data.length, art.mask.w * art.mask.h);
  assert.ok(art.trees.length / 4 > 20000);
  for (const name of ["Transamerica Pyramid", "Salesforce Tower", "San Francisco Ferry Building", "Grace Cathedral", "Coit Tower"]) assert.ok(art.landmarks[name]?.ring, name);
  assert.ok(art.bayBridge.towers.length >= 4);
});
