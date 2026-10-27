// Cuts the Junk Run district out of slop-sanfrancisco's processed data (MIT code; DataSF, USGS and OSM data).
//
//   node games/junk-run/tools/extract-district.mjs <path to a slop-sanfrancisco checkout>
//
// Reads js/sf-geodata.js (as JSON, never executed), data/terrain-core.bin and data/buildings-core.bin, and writes
// games/junk-run/src/data/district.bin.gz. Reruns on the same checkout write the same bytes.

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { encodeDistrict } from "../src/district-format.js";
import { sampleHeight } from "../src/ground.js";
import {
  cutBuildings,
  cutRoads,
  decodeBuildings,
  decodeTerrain,
  intersection,
  parseGeoData,
  readSfb1,
  resampleTerrain,
  ringOverlaps,
} from "./district-lib.mjs";

// Downtown and SoMa either side of Market St, up to the top of Nob Hill.
const BOUNDS = { x0: -1400, z0: -1000, x1: 800, z1: 1000 };
const TERRAIN_CELL = 4;
// The truck starts at Market & Montgomery facing down Market; the first stop is 800 ft (244 m) along it, per the
// concept's first ten seconds.
const START = ["MARKET ST", "MONTGOMERY ST"];
const START_TOWARD = ["MARKET ST", "04TH ST"];
const FIRST_STOP = { metres: 244, name: "Market St" };
const PICKUPS = [
  ["CALIFORNIA ST", "POWELL ST", "California & Powell"],
  ["GEARY ST", "POWELL ST", "Geary & Powell"],
  ["MISSION ST", "03RD ST", "Mission & 3rd"],
  ["CLAY ST", "STOCKTON ST", "Clay & Stockton"],
  ["SACRAMENTO ST", "LEAVENWORTH ST", "Sacramento & Leavenworth"],
  ["HOWARD ST", "02ND ST", "Howard & 2nd"],
  ["WASHINGTON ST", "MASON ST", "Washington & Mason"],
  ["PINE ST", "HYDE ST", "Pine & Hyde"],
];
const DROPOFF = ["FOLSOM ST", "05TH ST", "Folsom & 5th"];

const source = process.argv[2];
if (!source) throw new Error("usage: extract-district.mjs <slop-sanfrancisco checkout>");
const read = (p) => readFileSync(path.join(source, p));

const geo = parseGeoData(read("js/sf-geodata.js").toString("utf8"));
const srcTerrain = decodeTerrain(readSfb1(read("data/terrain-core.bin")));
const { buildings, palettes, types } = decodeBuildings(readSfb1(read("data/buildings-core.bin")));

const roads = cutRoads(geo.roadGraph, BOUNDS);
const dm = (m) => Math.round(m * 10) / 10;
const place = ([a, b, name]) => {
  const p = intersection(roads, a, b);
  if (!p) throw new Error(`no intersection of ${a} and ${b}`);
  return { name, x: dm(p.x), z: dm(p.z) };
};
const start = place([...START, "start"]);
const toward = place([...START_TOWARD, ""]);
const heading = Math.atan2(toward.x - start.x, toward.z - start.z);
const firstStop = {
  name: FIRST_STOP.name,
  x: dm(start.x + Math.sin(heading) * FIRST_STOP.metres),
  z: dm(start.z + Math.cos(heading) * FIRST_STOP.metres),
  kind: "pickup",
};

const district = {
  bounds: BOUNDS,
  frame: { lat0: geo.frame.lat0, lon0: geo.frame.lon0 },
  waterLevel: srcTerrain.waterLevel,
  start: { x: start.x, z: start.z, heading },
  stops: [firstStop, ...PICKUPS.map((p) => ({ ...place(p), kind: "pickup" })), { ...place(DROPOFF), kind: "dropoff" }],
  names: roads.names,
  palettes,
  types,
  source: "slop-sanfrancisco (MIT): DataSF streets, curbs, footprints (PDDL/CC0); USGS 3DEP DEM; one-way direction checked against © OpenStreetMap contributors (ODbL)",
  terrain: resampleTerrain(srcTerrain, BOUNDS, TERRAIN_CELL),
  roads: { nodes: roads.nodes, links: roads.links },
  blocks: geo.blocks.map((b) => b[0]).filter((r) => r.length >= 6 && ringOverlaps(r, BOUNDS)),
  parks: geo.parks.flatMap((p) => p.rings).filter((r) => r.length >= 6 && ringOverlaps(r, BOUNDS)),
  buildings: cutBuildings(buildings, BOUNDS),
};

const raw = encodeDistrict(district);
const gz = gzipSync(raw, { level: 9 });
const out = path.join(import.meta.dirname, "../src/data/district.bin.gz");
writeFileSync(out, gz);

// Facts the concept asserted from memory, checked against the data: the steepest block on each Nob Hill street
// (1 m-derived 2 m DEM, not the district's smoothed 4 m grid) and whether the SoMa alleys are drivable links here.
const crossStreets = (node) =>
  roads.links.filter((l) => l.a === node || l.b === node).map((l) => roads.names[l.name]);
const steepest = (street) => {
  const id = roads.names.indexOf(street);
  let best = null;
  for (const l of roads.links) {
    if (l.name !== id) continue;
    let len = 0;
    for (let k = 2; k < l.pts.length; k += 2) len += Math.hypot(l.pts[k] - l.pts[k - 2], l.pts[k + 1] - l.pts[k - 1]);
    const n = l.pts.length;
    const rise = sampleHeight(srcTerrain, l.pts[n - 2], l.pts[n - 1]) - sampleHeight(srcTerrain, l.pts[0], l.pts[1]);
    const grade = Math.abs(rise) / len;
    const between = [l.a, l.b].map((node) => crossStreets(node).find((x) => x !== street) ?? "?");
    if (!best || grade > best.grade) best = { grade, between, lengthM: Math.round(len) };
  }
  return best && { ...best, grade: `${(best.grade * 100).toFixed(1)}%` };
};
const alley = (street) => {
  const ids = roads.names.flatMap((n, i) => (n === street || n.startsWith(street.replace(" ST", " ")) ? [i] : []));
  const links = roads.links.filter((l) => ids.includes(l.name));
  return { names: ids.map((i) => roads.names[i]), drivableLinks: links.length, minWidthM: links.length ? Math.min(...links.map((l) => l.width)) : null };
};
const checks = {
  grades: Object.fromEntries(["POWELL ST", "MASON ST", "TAYLOR ST", "JONES ST", "CALIFORNIA ST"].map((s) => [s, steepest(s)])),
  alleys: Object.fromEntries(["MINNA ST", "NATOMA ST", "JESSIE ST", "STEVENSON ST"].map((s) => [s, alley(s)])),
};

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
console.log(
  JSON.stringify(
    {
      bounds: BOUNDS,
      areaKm2: ((BOUNDS.x1 - BOUNDS.x0) * (BOUNDS.z1 - BOUNDS.z0)) / 1e6,
      terrain: `${district.terrain.w}x${district.terrain.h} @ ${TERRAIN_CELL} m`,
      heightRange: [district.terrain.heights.reduce((a, b) => Math.min(a, b)).toFixed(1), district.terrain.heights.reduce((a, b) => Math.max(a, b)).toFixed(1)],
      links: district.roads.links.length,
      nodes: district.roads.nodes.length / 2,
      blocks: district.blocks.length,
      parks: district.parks.length,
      buildings: district.buildings.length,
      footprintVertices: district.buildings.reduce((n, b) => n + b.ring.length / 2, 0),
      stops: district.stops,
      checks,
      raw: kb(raw.length),
      gzip: kb(gz.length),
    },
    null,
    1,
  ),
);
