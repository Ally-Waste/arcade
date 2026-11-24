// Cuts the art file out of slop-sanfrancisco's processed data (MIT code; DataSF, USGS and OSM data): every building in
// its detailed core with the fields its facades are styled from, the core's ground at 8 m, ground classes, street
// trees, curbs, parks, piers, water, the landmark sites and the Bay Bridge.
//
//   node games/junk-run/tools/extract-art.mjs <path to a slop-sanfrancisco checkout>
//
// Reads js/sf-geodata.js (as JSON, never executed), data/terrain-core.bin, data/buildings-core.bin and
// data/groundmask-core.bin. Writes games/junk-run/src/data/art.bin.gz; reruns write the same bytes.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { encodeArt } from "../src/art-format.js";
import { ROAD_FLAGS, decodeTerrain, parseGeoData, readSfb1, resampleTerrain, ringOverlaps } from "./district-lib.mjs";

// The district file's box, where the ground classes stay at 1 m (plus a margin the camera sees across).
const DISTRICT = { x0: -1400, z0: -1000, x1: 800, z1: 1000 };
const FINE_MARGIN = 120;
const TERRAIN_CELL = 8;
const COARSE_CELL = 4;

const source = process.argv[2];
if (!source) throw new Error("usage: extract-art.mjs <slop-sanfrancisco checkout>");
const read = (p) => readFileSync(path.join(source, p));
const geo = parseGeoData(read("js/sf-geodata.js").toString("utf8"));
const core = geo.box;
const box = { x0: Math.floor(core.x0 / TERRAIN_CELL) * TERRAIN_CELL, z0: Math.floor(core.z0 / TERRAIN_CELL) * TERRAIN_CELL, x1: Math.ceil(core.x1 / TERRAIN_CELL) * TERRAIN_CELL, z1: Math.ceil(core.z1 / TERRAIN_CELL) * TERRAIN_CELL };

// Every building record, with all of its fields (docs/formats.md, sf-buildings version 3).
const sfb = readSfb1(read("data/buildings-core.bin"));
const H = sfb.header;
const F = H.fields.length;
const table = new Float32Array(sfb.buf, sfb.offset, H.tableFloats);
const verts = new Float32Array(sfb.buf, sfb.offset + H.tableFloats * 4, H.vertexFloats);
const massPool = new Float32Array(sfb.buf, sfb.offset + (H.tableFloats + H.vertexFloats) * 4, H.massFloats);
const field = Object.fromEntries(H.fields.map((name, i) => [name, i]));
const MF = H.massFields.length;
const buildings = [];
for (let k = 0; k < H.count; k++) {
  const r = (name) => table[k * F + field[name]];
  const start = r("ringStart");
  const ms = r("massStart");
  const mc = r("massCount");
  const masses = [];
  for (let i = 0; i < mc; i++) for (const f of ["cx", "cz", "w", "d"]) masses.push(massPool[(ms + i) * MF + H.massFields.indexOf(f)]);
  buildings.push({
    ring: Array.from(verts.subarray(2 * start, 2 * (start + r("ringCount")))),
    base: r("base"),
    roof: r("roof"),
    peak: r("peak"),
    theta: r("theta"),
    masses,
    shops: r("shops"),
    type: H.types[r("type")],
    palette: H.palettes[r("palette")],
    bays: r("bays"),
    garage: r("garage"),
    era: H.eras[r("era")],
    frontW: r("frontW"),
    row: r("row"),
    storeyH: r("storeyH"),
    stories: r("stories"),
    facade: H.facades[r("facade")],
    podium: r("podium"),
  });
}

// Ground classes: 1 m over the district and its margin, and the class at the centre of each 4 m cell elsewhere.
const gm = readSfb1(read("data/groundmask-core.bin"));
const G = gm.header;
const classes = new Uint8Array(gm.buf, gm.offset, G.w * G.h);
const classAt = (x, z) => {
  const i = Math.floor((x - G.originX) / G.cell);
  const j = Math.floor((z - G.originZ) / G.cell);
  return i < 0 || j < 0 || i >= G.w || j >= G.h ? 0 : classes[j * G.w + i];
};
const grid = (b, cell) => {
  const w = Math.round((b.x1 - b.x0) / cell);
  const h = Math.round((b.z1 - b.z0) / cell);
  const data = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[j * w + i] = classAt(b.x0 + (i + 0.5) * cell, b.z0 + (j + 0.5) * cell);
  return { cell, originX: b.x0, originZ: b.z0, w, h, data, classes: G.classes };
};
const fine = { x0: DISTRICT.x0 - FINE_MARGIN, z0: DISTRICT.z0 - FINE_MARGIN, x1: DISTRICT.x1 + FINE_MARGIN, z1: DISTRICT.z1 + FINE_MARGIN };

const inBox = (x, z) => x >= box.x0 && x <= box.x1 && z >= box.z0 && z <= box.z1;
const trees = [];
for (let k = 0; k < geo.trees.length; k += 4) if (inBox(geo.trees[k], geo.trees[k + 1])) trees.push(...geo.trees.slice(k, k + 4));

// Streets over the core for paint and furniture: drivable links, signals at their nodes, which link ends face a stop
// sign (GEO.roadGraph control and stopMask, tools/geo-roadgraph.mjs in the source), the neighbourhood of each link,
// Muni stops and trolleybus wires.
const RG = geo.roadGraph;
const NOT_DRIVABLE = ROAD_FLAGS.freeway | ROAD_FLAGS.tunnel | ROAD_FLAGS.ramp | ROAD_FLAGS.pedestrian | ROAD_FLAGS.private;
const incident = Array.from({ length: RG.nodes.length / 2 }, () => []);
RG.links.forEach(([a, b], li) => {
  incident[a].push(li);
  incident[b].push(li);
});
const stopFacing = (node, li) => {
  const slot = incident[node].indexOf(li);
  return slot >= 0 && slot < 31 && ((RG.stopMask[node] >> slot) & 1) === 1;
};
const nodeMap = new Map();
const streetNodes = [];
const signals = [];
const nodeOf = (n) => {
  if (!nodeMap.has(n)) {
    nodeMap.set(n, streetNodes.length / 2);
    streetNodes.push(RG.nodes[2 * n], RG.nodes[2 * n + 1]);
    signals.push(RG.control[n] === 1 ? 1 : 0);
  }
  return nodeMap.get(n);
};
const links = [];
RG.links.forEach(([a, b, nameIdx, width, lanes, dir, inner, flags], li) => {
  if (flags & NOT_DRIVABLE) return;
  const pts = [RG.nodes[2 * a], RG.nodes[2 * a + 1], ...inner, RG.nodes[2 * b], RG.nodes[2 * b + 1]];
  let any = false;
  for (let k = 0; k < pts.length && !any; k += 2) any = inBox(pts[k], pts[k + 1]);
  if (!any) return;
  links.push({ a: nodeOf(a), b: nodeOf(b), name: RG.names[nameIdx], width, lanes, oneway: Math.sign(dir), flags, pts, stopA: stopFacing(a, li), stopB: stopFacing(b, li), nhood: RG.nhoods[RG.linkNhood[li]] ?? "" });
});
const muni = [];
for (let k = 0; k < geo.muniStops.length; k += 3) if (inBox(geo.muniStops[k], geo.muniStops[k + 1])) muni.push(...geo.muniStops.slice(k, k + 3));
const trolley = geo.trolley.filter((t) => {
  for (let k = 0; k < t.pts.length; k += 2) if (inBox(t.pts[k], t.pts[k + 1])) return true;
  return false;
});

const landmarks = Object.fromEntries(Object.entries(geo.landmarks).filter(([, v]) => v.slug && inBox(v.x, v.z)));

const art = {
  box,
  types: H.types,
  palettes: H.palettes,
  eras: H.eras,
  facades: H.facades,
  treeClasses: ["0", "1", "2", "3", "4", "5"],
  buildings,
  terrain: resampleTerrain(decodeTerrain(readSfb1(read("data/terrain-core.bin"))), box, TERRAIN_CELL),
  mask: grid(fine, 1),
  coarseMask: grid(box, COARSE_CELL),
  trees,
  blocks: geo.blocks.filter((b) => b[0].length >= 6 && ringOverlaps(b[0], box)).map((b) => ({ ring: b[0], island: b[6] === "island" })),
  parks: geo.parks.flatMap((p) => p.rings).filter((r) => r.length >= 6 && ringOverlaps(r, box)),
  piers: geo.piers.filter((p) => p.ring.length >= 6).map((p) => ({ ring: p.ring, name: p.name })),
  water: geo.water.filter((w) => w.ring.length >= 6).map((w) => w.ring),
  streets: { nodes: streetNodes, signals, links },
  muni,
  trolley,
  landmarks,
  bayBridge: geo.bridges.bayBridge,
  source: "slop-sanfrancisco (MIT): DataSF footprints, lidar heights, street trees, curbs (PDDL/CC0); USGS 3DEP DEM; © OpenStreetMap contributors (ODbL): landmark parts, piers, bridges",
};

const raw = encodeArt(art);
const gz = gzipSync(raw, { level: 9 });
writeFileSync(path.join(import.meta.dirname, "../src/data/art.bin.gz"), gz);
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
console.log(
  JSON.stringify(
    {
      box,
      buildings: buildings.length,
      masses: buildings.reduce((n, b) => n + b.masses.length / 4, 0),
      terrain: `${art.terrain.w}x${art.terrain.h} @ ${TERRAIN_CELL} m`,
      mask: `${art.mask.w}x${art.mask.h} @ 1 m`,
      coarseMask: `${art.coarseMask.w}x${art.coarseMask.h} @ ${COARSE_CELL} m`,
      trees: trees.length / 4,
      blocks: art.blocks.length,
      parks: art.parks.length,
      piers: art.piers.length,
      streets: links.length,
      signals: signals.filter(Boolean).length,
      stopEnds: links.reduce((n, l) => n + l.stopA + l.stopB, 0),
      muniStops: muni.length / 3,
      trolleyWays: trolley.length,
      landmarks: Object.keys(landmarks),
      raw: kb(raw.length),
      gzip: kb(gz.length),
    },
    null,
    1,
  ),
);
