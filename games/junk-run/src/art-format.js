// The art file: everything the city's look needs beyond the playable district, over slop-sanfrancisco's whole
// detailed core (MIT; DataSF, USGS and OSM data, see NOTICE.md). Same JRD1 container as the district file.
//
// Art (in memory):
//   box {x0, z0, x1, z1}      the core the art covers, in the district's frame
//   buildings [{ring, base, roof, peak, theta, masses Float32Array [cx, cz, w, d, ...], shops, type, palette, bays,
//               garage, era, frontW, row, storeyH, stories, facade, podium}]  type/palette/era/facade as names
//   terrain   {cell, originX, originZ, w, h, heights}     8 m ground over the box
//   mask      {cell, originX, originZ, w, h, data Uint8Array, classes}   1 m ground classes over the district
//   coarseMask the same at 4 m over the whole box
//   trees     Float32Array [x, z, class, dbh, ...]        DataSF street trees; class indexes treeClasses
//   blocks [{ring, island}], parks [ring], piers [{ring, name}], water [ring]
//   streets   {nodes Float32Array [x, z, ...], signals Uint8Array per node, links [{a, b, name, width, lanes, oneway,
//             flags, pts Float32Array, stopA, stopB, nhood}]}   stopA/B: a stop sign faces traffic arriving at that end
//   muni      Float32Array [x, z, shelter, ...]   Muni stops
//   trolley   [{pts Float32Array, oneway}]         trolleybus contact wires (OSM trolley_wire=yes)
//   landmarks {name: site}    GEO.landmarks site records (ring, base, groundTop, topH, parts, slug, ...)
//   bayBridge                 GEO.bridges.bayBridge
import { pack, packRings, unpack, unpackRings } from "./district-format.js";

const dm = (m) => Math.round(m * 10);
const fromDm = (v) => v / 10;
const u8 = (v) => Math.max(0, Math.min(255, Math.round(v)));

export function encodeArt(a) {
  const b = a.buildings;
  const rings = packRings(b.map((x) => x.ring));
  const massCounts = Uint8Array.from(b, (x) => x.masses.length / 4);
  const masses = Int16Array.from(b.flatMap((x) => Array.from(x.masses, dm)));
  const code = (list, v) => list.indexOf(v);
  const blocks = packRings(a.blocks.map((x) => x.ring));
  const parks = packRings(a.parks);
  const piers = packRings(a.piers.map((p) => p.ring));
  const water = packRings(a.water);
  const st = a.streets;
  const streetPts = packRings(st.links.map((l) => l.pts));
  const trolley = packRings(a.trolley.map((t) => t.pts));
  const names = [...new Set(st.links.map((l) => l.name))];
  const nhoods = [...new Set(st.links.map((l) => l.nhood))];
  const header = {
    format: "junk-run-art",
    version: 1,
    box: a.box,
    types: a.types,
    palettes: a.palettes,
    eras: a.eras,
    facades: a.facades,
    treeClasses: a.treeClasses,
    terrain: { cell: a.terrain.cell, originX: a.terrain.originX, originZ: a.terrain.originZ, w: a.terrain.w, h: a.terrain.h },
    mask: { cell: a.mask.cell, originX: a.mask.originX, originZ: a.mask.originZ, w: a.mask.w, h: a.mask.h, classes: a.mask.classes },
    coarseMask: { cell: a.coarseMask.cell, originX: a.coarseMask.originX, originZ: a.coarseMask.originZ, w: a.coarseMask.w, h: a.coarseMask.h },
    pierNames: a.piers.map((p) => p.name),
    streetNames: names,
    nhoods,
    landmarks: a.landmarks,
    bayBridge: a.bayBridge,
    source: a.source,
  };
  let minH = Infinity;
  for (const h of a.terrain.heights) minH = Math.min(minH, h);
  header.terrain.minH = minH;
  return pack(header, {
    ringCounts: rings.counts,
    ringPts: rings.pool,
    base: Int16Array.from(b, (x) => dm(x.base)),
    roof: Int16Array.from(b, (x) => dm(x.roof)),
    peak: Int16Array.from(b, (x) => dm(x.peak)),
    theta: Int16Array.from(b, (x) => Math.round(x.theta * 1000)),
    massCounts,
    masses,
    shops: Uint8Array.from(b, (x) => x.shops),
    type: Uint8Array.from(b, (x) => code(a.types, x.type)),
    palette: Uint8Array.from(b, (x) => code(a.palettes, x.palette)),
    bays: Uint8Array.from(b, (x) => x.bays),
    garage: Uint8Array.from(b, (x) => x.garage),
    era: Uint8Array.from(b, (x) => code(a.eras, x.era)),
    frontW: Uint8Array.from(b, (x) => u8(x.frontW)),
    row: Uint8Array.from(b, (x) => u8(x.row)),
    storeyH: Uint8Array.from(b, (x) => u8(x.storeyH * 10)),
    stories: Uint8Array.from(b, (x) => u8(x.stories)),
    facade: Uint8Array.from(b, (x) => code(a.facades, x.facade)),
    podium: Uint8Array.from(b, (x) => u8(x.podium * 255)),
    terrain: Uint16Array.from(a.terrain.heights, (h) => Math.round((h - minH) / 0.05)),
    mask: a.mask.data,
    coarseMask: a.coarseMask.data,
    trees: Int16Array.from({ length: (a.trees.length / 4) * 2 }, (_, k) => dm(a.trees[(k >> 1) * 4 + (k & 1)])),
    treeInfo: Uint8Array.from({ length: (a.trees.length / 4) * 2 }, (_, k) => u8(a.trees[(k >> 1) * 4 + 2 + (k & 1)])),
    blockCounts: blocks.counts,
    blockPts: blocks.pool,
    blockIsland: Uint8Array.from(a.blocks, (x) => (x.island ? 1 : 0)),
    parkCounts: parks.counts,
    parkPts: parks.pool,
    pierCounts: piers.counts,
    pierPts: piers.pool,
    waterCounts: water.counts,
    waterPts: water.pool,
    streetNodes: Int16Array.from(st.nodes, dm),
    signals: Uint8Array.from(st.signals),
    linkEnds: Uint16Array.from(st.links.flatMap((l) => [l.a, l.b])),
    linkName: Uint16Array.from(st.links, (l) => names.indexOf(l.name)),
    linkWidth: Uint16Array.from(st.links, (l) => dm(l.width)),
    linkLanes: Uint8Array.from(st.links, (l) => l.lanes),
    linkOneway: Int8Array.from(st.links, (l) => l.oneway),
    linkFlags: Uint8Array.from(st.links, (l) => l.flags),
    linkStops: Uint8Array.from(st.links, (l) => (l.stopA ? 1 : 0) | (l.stopB ? 2 : 0)),
    linkNhood: Uint8Array.from(st.links, (l) => nhoods.indexOf(l.nhood)),
    linkPtCounts: streetPts.counts,
    linkPts: streetPts.pool,
    muni: Int16Array.from({ length: a.muni.length }, (_, k) => (k % 3 === 2 ? a.muni[k] : dm(a.muni[k]))),
    trolleyCounts: trolley.counts,
    trolleyPts: trolley.pool,
    trolleyOneway: Int8Array.from(a.trolley, (t) => t.oneway),
  });
}

export function decodeArt(bytes) {
  const { header: h, sections: s } = unpack(bytes);
  const rings = unpackRings(s.ringCounts, s.ringPts);
  let m = 0;
  const buildings = rings.map((ring, k) => {
    const n = s.massCounts[k] * 4;
    const masses = Float32Array.from(s.masses.subarray(m, m + n), fromDm);
    m += n;
    return {
      ring,
      base: fromDm(s.base[k]),
      roof: fromDm(s.roof[k]),
      peak: fromDm(s.peak[k]),
      theta: s.theta[k] / 1000,
      masses,
      shops: s.shops[k],
      type: h.types[s.type[k]],
      palette: h.palettes[s.palette[k]],
      bays: s.bays[k],
      garage: s.garage[k],
      era: h.eras[s.era[k]],
      frontW: s.frontW[k],
      row: s.row[k],
      storeyH: s.storeyH[k] / 10,
      stories: s.stories[k],
      facade: h.facades[s.facade[k]],
      podium: s.podium[k] / 255,
    };
  });
  const t = h.terrain;
  const trees = new Float32Array((s.trees.length / 2) * 4);
  for (let k = 0; k < s.trees.length / 2; k++) {
    trees[4 * k] = fromDm(s.trees[2 * k]);
    trees[4 * k + 1] = fromDm(s.trees[2 * k + 1]);
    trees[4 * k + 2] = s.treeInfo[2 * k];
    trees[4 * k + 3] = s.treeInfo[2 * k + 1];
  }
  const blockRings = unpackRings(s.blockCounts, s.blockPts);
  return {
    box: h.box,
    types: h.types,
    palettes: h.palettes,
    eras: h.eras,
    facades: h.facades,
    treeClasses: h.treeClasses,
    buildings,
    terrain: { cell: t.cell, originX: t.originX, originZ: t.originZ, w: t.w, h: t.h, heights: Float32Array.from(s.terrain, (q) => t.minH + q * 0.05) },
    mask: { ...h.mask, data: s.mask },
    coarseMask: { ...h.coarseMask, classes: h.mask.classes, data: s.coarseMask },
    trees,
    blocks: blockRings.map((ring, k) => ({ ring, island: s.blockIsland[k] === 1 })),
    parks: unpackRings(s.parkCounts, s.parkPts),
    piers: unpackRings(s.pierCounts, s.pierPts).map((ring, k) => ({ ring, name: h.pierNames[k] })),
    water: unpackRings(s.waterCounts, s.waterPts),
    streets: {
      nodes: Float32Array.from(s.streetNodes, fromDm),
      signals: s.signals,
      links: unpackRings(s.linkPtCounts, s.linkPts).map((pts, k) => ({
        a: s.linkEnds[2 * k],
        b: s.linkEnds[2 * k + 1],
        name: h.streetNames[s.linkName[k]],
        width: s.linkWidth[k] / 10,
        lanes: s.linkLanes[k],
        oneway: s.linkOneway[k],
        flags: s.linkFlags[k],
        pts,
        stopA: (s.linkStops[k] & 1) === 1,
        stopB: (s.linkStops[k] & 2) === 2,
        nhood: h.nhoods[s.linkNhood[k]],
      })),
    },
    muni: Float32Array.from(s.muni, (v, k) => (k % 3 === 2 ? v : fromDm(v))),
    trolley: unpackRings(s.trolleyCounts, s.trolleyPts).map((pts, k) => ({ pts, oneway: s.trolleyOneway[k] })),
    landmarks: h.landmarks,
    bayBridge: h.bayBridge,
    source: h.source,
  };
}
