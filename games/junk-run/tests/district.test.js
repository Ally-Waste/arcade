import test from "node:test";
import assert from "node:assert/strict";
import { decodeDistrict, encodeDistrict } from "../src/district-format.js";
import { cutBuildings, cutRoads, intersection, parseGeoData, resampleTerrain } from "../tools/district-lib.mjs";

const bounds = { x0: -100, z0: -100, x1: 100, z1: 100 };
const plane = (cell, w, h, f) => {
  const heights = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) heights[j * w + i] = f(-200 + i * cell, -200 + j * cell);
  return { cell, originX: -200, originZ: -200, w, h, heights };
};

test("GEO is read from the generated script as data", () => {
  const text = '// header\n(function () {\nwindow.NYC = window.NYC || {};\nwindow.NYC.GEO = {"version":2,"roadGraph":{"nodes":[1,2]}};\n})();\n';
  assert.deepEqual(parseGeoData(text).roadGraph.nodes, [1, 2]);
});

test("terrain resampling keeps a sloped plane and covers the bounds exactly", () => {
  const src = plane(2, 201, 201, (x, z) => 10 + 0.1 * x - 0.05 * z);
  const t = resampleTerrain(src, bounds, 4);
  assert.equal(t.w, 51);
  assert.equal(t.h, 51);
  assert.equal(t.originX, -100);
  assert.ok(Math.abs(t.heights[0] - (10 - 10 + 5)) < 1e-4);
  assert.ok(Math.abs(t.heights[t.w * t.h - 1] - (10 + 10 - 5)) < 1e-4);
});

test("road cut drops freeways, tunnels and links outside the box, and renumbers nodes", () => {
  const rg = {
    nodes: [0, 0, 50, 0, 500, 0, 0, 50, 0, -50],
    names: ["MARKET ST", "I-80", "FAR ST", "2ND ST"],
    links: [
      [0, 1, 0, 20, 2, 0, [25, 1], 0, 0, 0],
      [0, 4, 1, 15, 2, 1, [], 1, 0, 0], // freeway
      [2, 2, 2, 10, 1, 0, [600, 0], 0, 0, 0], // outside
      [0, 3, 3, 12, 1, -1, [], 2, 0, 0], // tunnel
      [1, 3, 3, 12, 1, -1, [], 32, 0, 0], // alley: kept
    ],
  };
  const roads = cutRoads(rg, bounds);
  assert.equal(roads.links.length, 2);
  assert.deepEqual(Array.from(roads.links[0].pts), [0, 0, 25, 1, 50, 0]);
  assert.deepEqual(roads.names, ["MARKET ST", "2ND ST"]);
  assert.equal(roads.links[1].oneway, -1);
  assert.equal(roads.nodes.length / 2, 3);
  assert.deepEqual(intersection(roads, "MARKET ST", "2ND ST"), { node: 1, x: 50, z: 0 });
  assert.equal(intersection(roads, "MARKET ST", "NOWHERE ST"), null);
});

test("buildings are kept by centroid and get a minimum height", () => {
  const ring = (cx) => Float32Array.from([cx - 5, -5, cx + 5, -5, cx + 5, 5, cx - 5, 5]);
  const out = cutBuildings(
    [
      { ring: ring(0), base: 10, roof: 11, palette: 1, type: 2 },
      { ring: ring(98), base: 10, roof: 40, palette: 0, type: 0 },
      { ring: ring(120), base: 10, roof: 40, palette: 0, type: 0 },
    ],
    bounds,
  );
  assert.equal(out.length, 2);
  assert.equal(out[0].height, 3);
  assert.equal(out[1].height, 30);
});

test("the district file round-trips within its quantisation", () => {
  const terrain = plane(4, 30, 20, (x, z) => 3 + Math.sin(x / 17) * 20 + z * 0.3);
  const district = {
    bounds,
    frame: { lat0: 37.78, lon0: -122.4 },
    waterLevel: -1.07,
    start: { x: 1, z: 2, heading: 0.5 },
    stops: [{ name: "A & B", x: 3, z: 4, kind: "pickup" }],
    names: ["A", "B"],
    palettes: ["p0", "p1", "p2", "p3"],
    types: ["t"],
    source: "test",
    terrain,
    roads: { nodes: Float32Array.from([0, 0, 10.04, -3.33]), links: [{ a: 0, b: 1, name: 1, width: 12.3, oneway: -1, flags: 32, pts: Float32Array.from([0, 0, 5.55, -1.21, 10.04, -3.33]) }] },
    blocks: [Float32Array.from([0, 0, 10, 0, 10, 10])],
    parks: [],
    buildings: [{ ring: Float32Array.from([-20.06, 5, -10, 5, -10, 15.55]), base: 12.34, height: 40.5, palette: 3, type: 7 }],
  };
  const back = decodeDistrict(encodeDistrict(district));
  for (let k = 0; k < terrain.heights.length; k++) assert.ok(Math.abs(back.terrain.heights[k] - terrain.heights[k]) <= 0.011);
  assert.deepEqual(back.stops, district.stops);
  assert.equal(back.roads.links[0].oneway, -1);
  assert.equal(back.roads.links[0].flags, 32);
  assert.ok(Math.abs(back.roads.links[0].width - 12.3) < 0.051);
  const close = (a, b) => a.length === b.length && Array.from(a).every((v, i) => Math.abs(v - b[i]) <= 0.051);
  assert.ok(close(back.roads.links[0].pts, district.roads.links[0].pts));
  assert.ok(close(back.buildings[0].ring, district.buildings[0].ring));
  assert.ok(close(back.blocks[0], district.blocks[0]));
  assert.ok(Math.abs(back.buildings[0].base - 12.34) < 0.051);
  assert.equal(back.buildings[0].type, 7);
  assert.deepEqual(back.palettes, district.palettes);
});
