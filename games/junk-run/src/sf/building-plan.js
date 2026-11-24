// Ported from slop-sanfrancisco js/buildings.js (buildSFMasses, the SF `facades` table, mulberry32) and
// js/city-config.js (blockAt) (MIT, see NOTICE.md). Pure data, no three.js: every art building as facade boxes per
// material, the fronts' details, and per building the roof pieces (cornices, bulkheads) buildings.js streams in near
// the camera. Every real footprint is the oriented rectangles that cover it, each a facade box from 1 m under the
// lowest ground up to its main roof. Floors count from the box's own lowest ground, a plinth fills the drop to its
// highest. Walls looking onto a roadway within 12 m are fronts (storefronts where the parcel has retail floor space,
// else an entrance), walls against another mass are party walls, the rest rear walls.
import { sfCivicFront, sfCrown, sfFrontDetails, sfWarehouseFront } from "./fronts.js";
import { SURFACE, sfPaint } from "./style.js";

/**
 * Treatment of each wall of a facade box (`faces`, read by facadeCell). shop: street front with storefronts on the
 * ground floor; entry: residential street front, windows down to the ground floor and one entrance door; rear: yard,
 * court & air-shaft walls; lotLine: windowless party wall; blankStone: windowless wall in the facade's stone.
 */
export const WALL_KINDS = { shop: 0, entry: 1, rear: 2, lotLine: 3, blankStone: 4 };

// The six facade materials: 0 downtown masonry, stone & concrete; 1 painted row houses, flats & apartments (narrow
// windows, low storeys); 2 brick & concrete warehouses (wide windows, tall storeys); 3-5 curtain walls.
export const FACADES = [
  { kind: "prewar", opts: { windowWidth: 2.4, floorHeight: 3.7, litProbability: 0.5, warmth: 0.82, seed: 12.4, paint: true } },
  { kind: "prewar", opts: { windowWidth: 1.7, floorHeight: 3.3, windowRatioX: 0.56, windowRatioY: 0.62, cornerPier: 0.5, litProbability: 0.45, warmth: 0.88, seed: 27.8, paint: true } },
  { kind: "prewar", opts: { windowWidth: 3.4, floorHeight: 4.4, windowRatioX: 0.7, windowRatioY: 0.6, cornerPier: 0.9, litProbability: 0.15, warmth: 0.7, seed: 41.2, paint: true, muntins: true } },
  // Blue-teal curtain wall (modernism)
  { kind: "curtain", opts: { glassTint: 0x1a3a52, frameTint: 0x3b4c5b, windowWidth: 2.7, floorHeight: 3.9, litProbability: 0.6, warmth: 0.52, reflectivity: 0.92, seed: 63.5 } },
  // Dark bronze / charcoal Miesian glass
  { kind: "curtain", opts: { glassTint: 0x242220, frameTint: 0x3c3631, windowWidth: 2.5, floorHeight: 3.8, litProbability: 0.64, warmth: 0.72, reflectivity: 0.88, seed: 81.9 } },
  // Silver / ice-blue contemporary glass
  { kind: "curtain", opts: { glassTint: 0x264664, frameTint: 0xb0bcc8, windowWidth: 2.9, floorHeight: 4.1, litProbability: 0.58, warmth: 0.48, reflectivity: 0.95, seed: 94.3 } },
];
const storeys = FACADES.map((f) => f.opts.floorHeight);

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pointInRing(ring, x, z) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ax = ring[i], az = ring[i + 1], bx = ring[j], bz = ring[j + 1];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

// Rings ({ring} flat [x, z, ...]) indexed in 64 m cells: the one under (x, z), or null.
function ringIndex(rings) {
  const CELL = 64;
  const grid = new Map();
  const items = rings.map((ring) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let k = 0; k < ring.length; k += 2) {
      x0 = Math.min(x0, ring[k]);
      x1 = Math.max(x1, ring[k]);
      z0 = Math.min(z0, ring[k + 1]);
      z1 = Math.max(z1, ring[k + 1]);
    }
    return { ring, x0, z0, x1, z1 };
  });
  for (const it of items)
    for (let ix = Math.floor(it.x0 / CELL); ix <= Math.floor(it.x1 / CELL); ix++)
      for (let iz = Math.floor(it.z0 / CELL); iz <= Math.floor(it.z1 / CELL); iz++) {
        const k = ix * 100000 + iz;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(it);
      }
  return (x, z) => {
    for (const it of grid.get(Math.floor(x / CELL) * 100000 + Math.floor(z / CELL)) ?? [])
      if (x >= it.x0 && x <= it.x1 && z >= it.z0 && z <= it.z1 && pointInRing(it.ring, x, z)) return it.ring;
    return null;
  };
}

/**
 * The street test the wall kinds and fronts read: blockAt(x, z) is the curb island (art.blocks, islands and medians
 * included) under a point; onRoadway(x, z) is true off every curb island and out of the bay.
 */
export function createStreets(blocks, water = []) {
  const blockAt = ringIndex(blocks.map((b) => b.ring));
  const waterAt = ringIndex(water);
  return { blockAt, onRoadway: (x, z) => !blockAt(x, z) && !waterAt(x, z) };
}

const FRONT_REACH = 12;
const PARTY_GAP = 0.5;
const FOUNDATION = 1.0;
const PLINTH_MIN = 0.6;
const PODIUM_STOREYS = 4;
const CROWN_MIN = 6;
const CELL = 32;
// createFacadeBoxes `faces` order: local -x, +x, -z, +z; outward world normal of local (lx, lz) = R_y(θ)(lx, lz)
const WALLS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const FACADE_PAINT = { concrete: [0xb9b4aa, 0xc8c2b4, 0xa9a7a2, 0xd2cab8], stone: [0xd6ccb8, 0xc9bda4, 0xe0d8c6], terracotta: [0xe2d6c0, 0xd9c9ab] };
export const hash = (a, b) => Math.abs(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453) % 1;

// Every mass of every building, and a grid over them for the party-wall and front tests.
export function massGrid(buildings, covers) {
  const all = buildings.map((b, i) => {
    const cs = Math.cos(b.theta), sn = Math.sin(b.theta);
    const out = [];
    for (let k = 0; k < b.masses.length; k += 4) out.push({ i, cx: b.masses[k], cz: b.masses[k + 1], w: b.masses[k + 2], d: b.masses[k + 3], cs, sn });
    return out;
  });
  const grid = new Map();
  for (const m of all.flat()) {
    if (covers.has(m.i)) continue;
    const ex = Math.abs(m.cs) * m.w * 0.5 + Math.abs(m.sn) * m.d * 0.5;
    const ez = Math.abs(m.sn) * m.w * 0.5 + Math.abs(m.cs) * m.d * 0.5;
    for (let gx = Math.floor((m.cx - ex) / CELL); gx <= Math.floor((m.cx + ex) / CELL); gx++)
      for (let gz = Math.floor((m.cz - ez) / CELL); gz <= Math.floor((m.cz + ez) / CELL); gz++) {
        const key = gx * 100000 + gz;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(m);
      }
  }
  // the mass (other than `self`) containing (x, z), if any; local = R_y(-θ)(p - c)
  const massAt = (x, z, self) => {
    for (const m of grid.get(Math.floor(x / CELL) * 100000 + Math.floor(z / CELL)) ?? []) {
      if (m === self) continue;
      const dx = x - m.cx, dz = z - m.cz;
      if (Math.abs(dx * m.cs - dz * m.sn) <= m.w * 0.5 && Math.abs(dx * m.sn + dz * m.cs) <= m.d * 0.5) return m;
    }
    return null;
  };
  return { all, massAt };
}

// The kind of wall (lx, lz) of mass m: party wall where another mass stands within 0.5 m along most of it, a front
// where a roadway opens within 12 m, else a rear wall.
export function wallKind(m, lx, lz, shops, massAt, onRoadway) {
  const nx = lx * m.cs + lz * m.sn, nz = -lx * m.sn + lz * m.cs;
  const half = lx ? m.w * 0.5 : m.d * 0.5;
  const len = lx ? m.d : m.w;
  // along the wall: R_y(θ)(lz, lx) rotated a quarter turn
  const ax = -lz * m.cs + lx * m.sn, az = lz * m.sn + lx * m.cs;
  const at = (u, out) => [m.cx + nx * (half + out) + ax * u * len, m.cz + nz * (half + out) + az * u * len];
  const samples = [-0.35, 0, 0.35];
  let party = 0;
  for (const u of samples) if (massAt(...at(u, PARTY_GAP), m)) party++;
  if (party >= 2) return WALL_KINDS.lotLine;
  for (const u of samples) {
    for (let o = 1.5; o <= FRONT_REACH; o += 1.5) {
      const [x, z] = at(u, o);
      if (massAt(x, z, m)) break;
      if (onRoadway(x, z)) return shops ? WALL_KINDS.shop : WALL_KINDS.entry;
    }
  }
  return WALL_KINDS.rear;
}

// Material & paint: row houses, flats, apartments & sheds are painted (1); warehouses and SoMa's low offices brick &
// concrete (2); towers by their facade material (glass and metal: curtain walls by era; concrete, stone & terracotta:
// masonry 0 in panels), unknown ones half each; midrise, civic and the rest masonry (0).
export function styleOf(i, b, height, paletteIndex) {
  const { type, era, facade } = b;
  const h1 = hash(i, 3.1), h2 = hash(i, 7.7), h3 = hash(i, 11.3);
  let mat = 0;
  let paint = sfPaint(type, paletteIndex, h1, h2, h3);
  if (type === "rowhouse" || type === "flats" || type === "apartment" || type === "shed") mat = 1;
  else if (type === "warehouse" || (type === "office-low" && b.palette === "soma")) mat = 2;
  else if (type === "tower" || type === "landmark" || (type === "midrise" && height >= 45)) {
    const glass = facade === "glass" || facade === "metal" || (facade === "unknown" && hash(i, 2.9) < 0.5);
    if (glass) mat = facade === "metal" || era === "contemporary" ? 5 : era === "postwar" ? 4 : 3 + Math.floor(hash(i, 5.5) * 2);
    else if (FACADE_PAINT[facade]) paint = [FACADE_PAINT[facade][Math.floor(h1 * FACADE_PAINT[facade].length)], 0xe8e2d4, SURFACE.panel, paint[3]];
  }
  return { mat, paint };
}

/**
 * The whole art core as data. Returns
 *   buckets   [[box]] per FACADES material: {i, x, y, z, w, h, d, ry, tone, base, plinth, storeyH, paint, faces}
 *   details   {bays, garages, steps, gables, spires}: bays are facade boxes (already in buckets[1]), the rest
 *             {x, y, z, w, h, d, ry, color}
 *   blocks    [{cx, cz, ry, cornices, hvacUnits}] per building: the roof pieces streamed near the camera
 *   outlines  [{i, ring, bottom, base, roof, paint}] footprints no rectangles cover, drawn as their outline
 */
export function planBuildings(art, { groundAt, covers = new Set(), streets = createStreets(art.blocks, art.water) }) {
  const { onRoadway } = streets;
  const buildings = art.buildings;
  const { all, massAt } = massGrid(buildings, covers);
  const buckets = FACADES.map(() => []);
  const details = { bays: [], garages: [], steps: [], gables: [], spires: [] };
  const blocks = [];
  const outlines = [];
  let masses = 0;

  buildings.forEach((b, i) => {
    if (covers.has(i)) return;
    const { base, roof, theta } = b;
    const type = b.type;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < b.ring.length; k += 2) {
      minX = Math.min(minX, b.ring[k]);
      maxX = Math.max(maxX, b.ring[k]);
      minZ = Math.min(minZ, b.ring[k + 1]);
      maxZ = Math.max(maxZ, b.ring[k + 1]);
    }
    const height = roof - base;
    const tone = hash(i, base);
    const { mat, paint } = styleOf(i, b, height, art.palettes.indexOf(b.palette));
    const storeyH = b.storeyH || (type === "tower" ? 3.9 : 0);
    const blk = { cx: (minX + maxX) * 0.5, cz: (minZ + maxZ) * 0.5, ry: theta, cornices: [], hvacUnits: [] };
    const rand = mulberry32((Math.imul(Math.round(blk.cx * 4), 73856093) ^ Math.imul(Math.round(blk.cz * 4), 19349663) ^ 10019) >>> 0);
    const range = (a, c) => a + (c - a) * rand();
    const own = all[i];
    // The drawn ground may dip below the data's lowest ground: walls reach a metre under whichever is lower.
    let bottom = base - FOUNDATION;
    if (own.length === 0) {
      let low = base;
      for (let k = 0; k < b.ring.length; k += 2) low = Math.min(low, groundAt(b.ring[k], b.ring[k + 1]));
      outlines.push({ i, ring: b.ring, bottom: low - FOUNDATION, base, roof, paint });
    }
    const cs = Math.cos(theta), sn = Math.sin(theta);
    let top = null;
    let topBox = null;
    // towers: a podium where the tower plan is under 3/4 of its base plan: the largest mass rises as a centred tower
    // of that share from PODIUM_STOREYS storeys up (an estimate), the building's other masses stop there
    let biggest = null;
    for (const m of own) if (!biggest || m.w * m.d > biggest.w * biggest.d) biggest = m;
    const podiumShare = type === "tower" ? b.podium : 0;
    const podiumTop = podiumShare > 0 && podiumShare < 0.75 ? Math.min(base + PODIUM_STOREYS * (storeyH || storeys[mat]), base + height * 0.4) : roof;
    for (const m of own) {
      masses++;
      // lowest & highest ground under the mass (corners, edge midpoints & centre)
      let g0 = Infinity, g1 = -Infinity;
      for (const u of [-0.5, 0, 0.5])
        for (const v of [-0.5, 0, 0.5]) {
          const lx = u * m.w, lz = v * m.d;
          const g = groundAt(m.cx + lx * cs + lz * sn, m.cz - lx * sn + lz * cs);
          g0 = Math.min(g0, g);
          g1 = Math.max(g1, g);
        }
      const floor = Math.min(bottom, g0 - FOUNDATION);
      g0 = Math.max(g0, base);
      const plinth = g1 - g0 > PLINTH_MIN ? Math.min(g1 - g0, roof - g0 - (storeyH || storeys[mat])) : 0;
      const box = {
        i, x: m.cx, y: (floor + roof) * 0.5, z: m.cz, w: m.w, h: roof - floor, d: m.d, ry: theta, tone,
        base: g0, plinth: Math.max(0, plinth), storeyH, paint,
        faces: WALLS.map(([lx, lz]) => wallKind(m, lx, lz, b.shops > 0, massAt, onRoadway)),
      };
      if (podiumTop < roof) {
        box.h = podiumTop - floor;
        box.y = (floor + podiumTop) * 0.5;
        buckets[mat].push(box);
        if (m === biggest) {
          const f = Math.max(0.4, Math.sqrt(podiumShare));
          const tm = { cx: m.cx, cz: m.cz, w: m.w * f, d: m.d * f };
          const tower = { ...box, y: (podiumTop + roof) * 0.5, w: tm.w, h: roof - podiumTop, d: tm.d, faces: [WALL_KINDS.entry, WALL_KINDS.entry, WALL_KINDS.entry, WALL_KINDS.entry] };
          buckets[mat].push(tower);
          top = tm;
          topBox = tower;
        }
        continue;
      }
      buckets[mat].push(box);
      if (mat <= 2 && m.w > 3 && m.d > 3) blk.cornices.push({ x: m.cx, y: roof, z: m.cz, w: m.w + 1.0, h: 0.8, d: m.d + 1.0 });
      if (!top || m.w * m.d > top.w * top.d) {
        top = m;
        topBox = box;
      }
    }
    // row houses, flats & apartments: bay windows, garage door, stoop & false-front gable on the main front
    if (mat === 1 && topBox && (type === "rowhouse" || type === "flats" || type === "apartment")) {
      sfFrontDetails(details, topBox, {
        i, roof, bays: b.bays, garage: b.garage > 0, storey: storeys[1], windowWidth: FACADES[1].opts.windowWidth,
        cornerPier: FACADES[1].opts.cornerPier, groundAt, roadAt: onRoadway, gable: type !== "apartment" && hash(i, 13.7) < 0.3, hash: (a) => hash(i, a),
      });
    }
    // warehouses: roll-up doors & loading docks; civic buildings: a colonnade
    if (topBox && (type === "warehouse" || type === "civic")) {
      (type === "warehouse" ? sfWarehouseFront : sfCivicFront)(details, topBox, {
        roof, storey: storeyH || storeys[mat], groundAt, roadAt: onRoadway, hash: (a) => hash(i, a),
      });
    }
    // towers & midrise: the crown the lidar's highest return shows over the main roof
    const crown = b.peak - roof;
    if (top && topBox && crown > CROWN_MIN && (type === "tower" || type === "midrise" || type === "landmark")) {
      sfCrown(details, blk, topBox, { roof, crown, storey: storeyH || storeys[mat], bucket: buckets[mat] });
    } else if (top && top.w >= 6 && top.d >= 6 && !(type === "rowhouse" || type === "flats" || type === "shed")) {
      // a bulkhead / mechanical penthouse on the largest roof (not on row houses, flats and sheds)
      const hw = Math.min(top.w - 1.2, Math.max(2.4, top.w * range(0.25, 0.45)));
      const hd = Math.min(top.d - 1.2, Math.max(2.4, top.d * range(0.25, 0.45)));
      blk.hvacUnits.push({ x: top.cx, y: roof, z: top.cz, w: hw, h: height >= 45 ? range(3.4, 5.8) : range(2.4, 3.2), d: hd });
    }
    if (blk.cornices.length || blk.hvacUnits.length) blocks.push(blk);
  });
  for (const bay of details.bays) buckets[1].push(bay);
  return { buckets, details, blocks, outlines, masses };
}
