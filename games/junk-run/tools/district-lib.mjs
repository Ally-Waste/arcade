// Pure pieces of the district extractor: parse slop-sanfrancisco's processed data and cut one box out of it.
// Formats: slop-sanfrancisco docs/formats.md (SFB1 container, sf-terrain, sf-buildings) and the GEO.roadGraph
// layout written by its tools/geo-roadgraph.mjs.

import { sampleHeight } from "../src/ground.js";

// GEO is a JSON literal assigned inside a generated script; read it as data, never run the script.
export function parseGeoData(text) {
  const marker = "window.NYC.GEO = ";
  const start = text.indexOf(marker);
  if (start < 0) throw new Error("sf-geodata.js: GEO literal not found");
  const end = text.indexOf("};\n", start);
  return JSON.parse(text.slice(start + marker.length, end + 1));
}

export function readSfb1(bytes) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  if (new TextDecoder().decode(new Uint8Array(buf, 0, 4)) !== "SFB1") throw new Error("not an SFB1 file");
  const n = new DataView(buf).getUint32(4, true);
  const header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n)));
  return { header, buf, offset: 8 + n };
}

export function decodeTerrain({ header, buf, offset }) {
  const q = new Uint16Array(buf, offset, header.w * header.h);
  return { ...header, heights: Float32Array.from(q, (v) => header.minH + v * header.scale) };
}

export function decodeBuildings({ header, buf, offset }) {
  const F = header.fields.length;
  const table = new Float32Array(buf, offset, header.tableFloats);
  const verts = new Float32Array(buf, offset + header.tableFloats * 4, header.vertexFloats);
  const field = Object.fromEntries(header.fields.map((name, i) => [name, i]));
  const out = [];
  for (let k = 0; k < header.count; k++) {
    const r = (name) => table[k * F + field[name]];
    const start = r("ringStart");
    out.push({
      ring: verts.slice(2 * start, 2 * (start + r("ringCount"))),
      base: r("base"),
      roof: r("roof"),
      palette: r("palette"),
      type: r("type"),
    });
  }
  return { buildings: out, palettes: header.palettes, types: header.types };
}

// The source field on a coarser grid covering the bounds exactly. Each sample is the mean over its own cell, which
// filters the DEM's sub-cell noise (kerbs, cars, survey speckle) out of the drivable surface.
export function resampleTerrain(src, bounds, cell) {
  const w = Math.round((bounds.x1 - bounds.x0) / cell) + 1;
  const h = Math.round((bounds.z1 - bounds.z0) / cell) + 1;
  const heights = new Float32Array(w * h);
  const taps = [-0.375, -0.125, 0.125, 0.375].map((t) => t * cell);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let sum = 0;
      for (const dx of taps) for (const dz of taps) sum += sampleHeight(src, bounds.x0 + i * cell + dx, bounds.z0 + j * cell + dz);
      heights[j * w + i] = sum / 16;
    }
  return { cell, originX: bounds.x0, originZ: bounds.z0, w, h, heights };
}

export function ringCentroid(ring) {
  let x = 0;
  let z = 0;
  const n = ring.length / 2;
  for (let k = 0; k < ring.length; k += 2) {
    x += ring[k];
    z += ring[k + 1];
  }
  return [x / n, z / n];
}

const inside = (b, x, z) => x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
export function ringOverlaps(ring, b) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let k = 0; k < ring.length; k += 2) {
    x0 = Math.min(x0, ring[k]);
    x1 = Math.max(x1, ring[k]);
    z0 = Math.min(z0, ring[k + 1]);
    z1 = Math.max(z1, ring[k + 1]);
  }
  return x1 >= b.x0 && x0 <= b.x1 && z1 >= b.z0 && z0 <= b.z1;
}

export const ROAD_FLAGS = { freeway: 1, tunnel: 2, ramp: 4, pedestrian: 8, private: 16, alley: 32, crooked: 64 };
// Freeways, ramps and tunnels leave the ground; pedestrian and private ways are not streets to drive.
const NOT_DRIVABLE = ROAD_FLAGS.freeway | ROAD_FLAGS.tunnel | ROAD_FLAGS.ramp | ROAD_FLAGS.pedestrian | ROAD_FLAGS.private;

// GEO.roadGraph links are [a, b, nameIdx, width, lanes, dir, inner [x, z, ...], flags, swLeft, swRight].
// Keeps drivable links with any point inside the bounds and renumbers their nodes.
export function cutRoads(roadGraph, bounds) {
  const { nodes, names, links } = roadGraph;
  const nodeMap = new Map();
  const outNodes = [];
  const nameMap = new Map();
  const outNames = [];
  const node = (n) => {
    if (!nodeMap.has(n)) {
      nodeMap.set(n, outNodes.length / 2);
      outNodes.push(nodes[2 * n], nodes[2 * n + 1]);
    }
    return nodeMap.get(n);
  };
  const name = (i) => {
    if (!nameMap.has(i)) {
      nameMap.set(i, outNames.length);
      outNames.push(names[i]);
    }
    return nameMap.get(i);
  };
  const out = [];
  for (const [a, b, nameIdx, width, , dir, inner, flags] of links) {
    if (flags & NOT_DRIVABLE) continue;
    const pts = [nodes[2 * a], nodes[2 * a + 1], ...inner, nodes[2 * b], nodes[2 * b + 1]];
    let any = false;
    for (let k = 0; k < pts.length && !any; k += 2) any = inside(bounds, pts[k], pts[k + 1]);
    if (!any) continue;
    out.push({ a: node(a), b: node(b), name: name(nameIdx), width, oneway: Math.sign(dir), flags, pts: Float32Array.from(pts) });
  }
  return { nodes: Float32Array.from(outNodes), links: out, names: outNames };
}

// The node where links named `a` and `b` meet, or null.
export function intersection(roads, a, b) {
  const ia = roads.names.indexOf(a);
  const ib = roads.names.indexOf(b);
  if (ia < 0 || ib < 0) return null;
  const seen = new Map();
  for (const l of roads.links) {
    for (const n of [l.a, l.b]) {
      const mask = (seen.get(n) ?? 0) | (l.name === ia ? 1 : 0) | (l.name === ib ? 2 : 0);
      seen.set(n, mask);
      if (mask === 3) return { node: n, x: roads.nodes[2 * n], z: roads.nodes[2 * n + 1] };
    }
  }
  return null;
}

export function cutBuildings(buildings, bounds, minHeight = 3) {
  return buildings
    .filter((b) => inside(bounds, ...ringCentroid(b.ring)))
    .map((b) => ({ ring: b.ring, base: b.base, height: Math.max(minHeight, b.roof - b.base), palette: b.palette, type: b.type }));
}
