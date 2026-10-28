import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeDistrict } from "../src/district-format.js";
import { LANDMARKS, matchFootprints, placeLandmarks } from "../src/landmarks.js";
import { facadeFor, neighbourhood, toFrame } from "../src/look.js";
import { landAt } from "../src/scenery.js";

const district = decodeDistrict(new Uint8Array(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url)))));

test("real coordinates land on the district frame: the origin and the spike's corners", () => {
  const o = toFrame(district.frame, district.frame.lat0, district.frame.lon0);
  assert.ok(Math.abs(o.x) < 1e-6 && Math.abs(o.z) < 1e-6);
  const nw = toFrame(district.frame, 37.7977, -122.418);
  const se = toFrame(district.frame, 37.7797, -122.393);
  assert.ok(Math.abs(nw.x - district.bounds.x0) < 20 && Math.abs(nw.z - district.bounds.z0) < 20, JSON.stringify(nw));
  assert.ok(Math.abs(se.x - district.bounds.x1) < 20 && Math.abs(se.z - district.bounds.z1) < 20, JSON.stringify(se));
});

test("neighbourhoods follow Market St, Kearny, Powell and Bush", () => {
  assert.equal(neighbourhood(0, 300), "soma");
  assert.equal(neighbourhood(-60, -700), "fidi");
  assert.equal(neighbourhood(-420, -600), "chinatown");
  assert.equal(neighbourhood(-480, 83), "union-square");
  assert.equal(neighbourhood(-1000, -350), "nob-hill");
  assert.equal(neighbourhood(-800, 100), "tenderloin");
});

test("facades: towers wear glass, low SoMa blocks brick, and the pick is stable", () => {
  assert.ok(["glass", "ribbon"].includes(facadeFor("midrise", "downtown", 100, -300, 120, 7).style));
  assert.equal(facadeFor("warehouse", "soma", 200, 400, 14, 3).style, "loft");
  assert.deepEqual(facadeFor("flats", "victorian", -1000, -350, 11, 42), facadeFor("flats", "victorian", -1000, -350, 11, 42));
});

test("each rebuilt landmark finds its own footprint within 40 m of where it really stands", () => {
  const at = placeLandmarks(district.frame);
  const matched = matchFootprints(district);
  for (const [name, spec] of Object.entries(LANDMARKS)) {
    if (!spec.footprint) continue;
    const b = district.buildings[matched[name].n];
    assert.ok(b, `${name} has a footprint`);
    assert.ok(matched[name].d < 40, `${name} is ${matched[name].d.toFixed(0)} m from its real position`);
    const { x, z } = at[name];
    assert.ok(x > district.bounds.x0 && x < district.bounds.x1 && z > district.bounds.z0 && z < district.bounds.z1, `${name} is inside the district`);
  }
  assert.ok(district.buildings[matched.fairmont.n].height > 30);
});

test("the shoreline puts the city on land and the bridge's far end in the bay", () => {
  assert.ok(landAt(0, 0));
  assert.ok(landAt(-1300, -900));
  const at = placeLandmarks(district.frame);
  assert.ok(!landAt(at.yerbaBuena.x - 600, at.yerbaBuena.z));
  assert.ok(!landAt(1500, -1500));
});
