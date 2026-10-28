// Curbside bulky junk at real-world scale, the stuff left at a property that will not fit in a dumpster: couches,
// armchairs and recliners, mattresses and box springs, fridges, washers and dryers, dressers, desks, bookcases and
// CRT TVs, plus createJunkPile to heap a handful of them on a kerb.
//
// Every item and every pile is one draw. Parts carry the item's colour in vertex colours and map into one shared
// detail atlas (fabric, quilting, wood, enamel, printed consoles, chrome, glass and so on). A second atlas carries roughness
// and metalness, so a single MeshStandardMaterial covers all junk. What the geometry cannot carry is baked into the
// vertex colours: occlusion from the item's own parts and the ground, sun fade on upward faces, grime near the
// ground.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export { loadArt } from "./art.js";

export const JUNK_KINDS = {
  couch: { lb: 150, units: 3 },
  fridge: { lb: 250, units: 3 },
  mattress: { lb: 60, units: 2 },
  armchair: { lb: 70, units: 2 },
  dresser: { lb: 120, units: 2 },
  tv: { lb: 40, units: 1 },
  desk: { lb: 90, units: 2 },
  washer: { lb: 170, units: 3 },
  dryer: { lb: 120, units: 2 },
  boxspring: { lb: 45, units: 2 },
  bookshelf: { lb: 60, units: 2 },
  recliner: { lb: 90, units: 2 },
};

// The largest bounding box [w, h, d] in metres any seed builds for each kind, for stacking in the truck. Every item's
// long side runs along x; each also carries its own exact size in userData.size.
export const JUNK_SIZES = {
  couch: [2.07, 0.89, 0.92],
  fridge: [0.78, 1.77, 0.75],
  mattress: [2.01, 0.33, 1.53],
  armchair: [0.94, 0.9, 0.87],
  dresser: [1.25, 1.03, 0.77],
  tv: [0.65, 0.89, 0.51],
  desk: [1.52, 0.78, 0.88],
  washer: [0.69, 1.38, 0.67],
  dryer: [0.74, 1.1, 0.73],
  boxspring: [2.0, 0.23, 1.53],
  bookshelf: [0.9, 1.84, 0.34],
  recliner: [1.04, 1.0, 0.92],
};

// ---------------------------------------------------------------------------------------------------------------
// Surfaces. Each is one cell of the atlas: how it is painted, its roughness and metalness, and how strongly the sun
// fades it and the street dirties it. Paint functions take x, y in 0..1 across the cell (y = 0 is the top of a face)
// and fill o: albedo r, g, b (multiplied by the vertex colour), height h for the bump map, rough and metal.

const COLS = 4;
const CELL_PX = 256;
const MARGIN = 5 / CELL_PX;

const SURFACES = {
  fabric: { rough: 0.95, metal: 0, fade: 1, grime: 1, paint: (x, y, o) => fabric(x, y, o, 1) },
  stained: { rough: 0.95, metal: 0, fade: 1, grime: 1, paint: (x, y, o) => fabric(x, y, o, 2) },
  quilt: { rough: 0.92, metal: 0, fade: 0.7, grime: 1, paint: quilt },
  ticking: { rough: 0.9, metal: 0, fade: 0.7, grime: 1, paint: ticking },
  wood: { rough: 0.62, metal: 0, fade: 0.6, grime: 0.7, paint: wood },
  tape: { rough: 0.38, metal: 0, fade: 0.3, grime: 0.3, paint: tape },
  enamel: { rough: 0.3, metal: 0, fade: 0.25, grime: 0.8, paint: enamel },
  plastic: { rough: 0.5, metal: 0, fade: 0.4, grime: 0.6, paint: plastic },
  glass: { rough: 0.06, metal: 0, fade: 0, grime: 0, paint: glass },
  chrome: { rough: 0.24, metal: 1, fade: 0, grime: 0.2, paint: chrome },
  grille: { rough: 0.6, metal: 0, fade: 0.2, grime: 0.5, paint: grille },
  rubber: { rough: 0.85, metal: 0, fade: 0, grime: 0.3, paint: (x, y, o) => grey(o, 0.55 + 0.08 * fbm(x * 9, y * 9, 2, 51)) },
  foam: { rough: 1, metal: 0, fade: 0.3, grime: 0.3, paint: foam },
  plain: { rough: 0.65, metal: 0, fade: 0.5, grime: 0.6, paint: (x, y, o) => grey(o, 0.9 + 0.04 * fbm(x * 6, y * 6, 2, 53)) },
  cambric: { rough: 0.95, metal: 0, fade: 0.2, grime: 1, paint: cambric },
  console: { rough: 0.45, metal: 0, fade: 0.3, grime: 0.3, paint: consolePanel },
};
const SURFACE_LIST = Object.values(SURFACES);
for (const [i, s] of SURFACE_LIST.entries()) s.cell = i;

const grey = (o, l) => {
  o.r = o.g = o.b = l;
};

// Hash noise. hash3 gives a repeatable 0..1 per lattice point; noise is smooth value noise; fbm sums octaves.
function hash3(x, y, z) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fade5 = (t) => t * t * (3 - 2 * t);
function noise(x, y, z = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = fade5(x - ix), fy = fade5(y - iy), fz = fade5(z - iz);
  const lerp = (a, b, t) => a + (b - a) * t;
  const plane = (k) =>
    lerp(lerp(hash3(ix, iy, k), hash3(ix + 1, iy, k), fx), lerp(hash3(ix, iy + 1, k), hash3(ix + 1, iy + 1, k), fx), fy);
  return lerp(plane(iz), plane(iz + 1), fz);
}
function fbm(x, y, octaves = 4, z = 0) {
  let sum = 0, amp = 0.5, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise(x, y, z + i * 17);
    norm += amp;
    x *= 2.03;
    y *= 2.03;
    amp *= 0.5;
  }
  return sum / norm;
}
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// Stains: noisy-edged blobs with a darker dried rim. Returns [inside 0..1, rim 0..1].
function spots(count, seed, rMin, rMax) {
  const list = [];
  for (let i = 0; i < count; i++) {
    list.push({ x: hash3(i, seed, 1), y: hash3(i, seed, 2), r: rMin + (rMax - rMin) * hash3(i, seed, 3), k: seed * 10 + i });
  }
  return list;
}
function stain(x, y, list) {
  let a = 0, rim = 0;
  for (const s of list) {
    const d = Math.hypot(x - s.x, y - s.y);
    if (d > s.r * 1.6) continue;
    const r = s.r * (0.7 + 0.6 * fbm(x * 9, y * 9, 3, s.k));
    const q = d / r;
    a = Math.max(a, 1 - smooth(0.8, 1, q));
    rim = Math.max(rim, Math.exp(-(((q - 0.93) / 0.07) ** 2)));
  }
  return [a, rim];
}
const tint = (o, a, [r, g, b]) => {
  o.r *= 1 - a * (1 - r);
  o.g *= 1 - a * (1 - g);
  o.b *= 1 - a * (1 - b);
};
const BROWN = [0.78, 0.66, 0.5];
const YELLOWED = [0.93, 0.82, 0.58];

const FABRIC_STAINS = [null, spots(2, 4, 0.04, 0.07), spots(4, 5, 0.05, 0.11)];
function fabric(x, y, o, wear) {
  const px = x * CELL_PX, py = y * CELL_PX;
  const weave = Math.sin(px * 2.2) * Math.sin(py * 2.2);
  const slub = noise(px * 0.7, py * 0.09, 3) - 0.5;
  const mottle = fbm(x * 4, y * 4, 3, 7 + wear) - 0.5;
  grey(o, 0.84 + 0.035 * weave + 0.07 * slub + 0.16 * mottle);
  o.h = 0.5 + 0.25 * weave + 0.2 * slub;
  // Worn nap: patches of lighter, flattened, slightly shinier fabric.
  const worn = smooth(0.58, 0.7, fbm(x * 3 + 4, y * 3, 3, 30 + wear)) * (wear === 2 ? 1 : 0.5);
  o.r += 0.08 * worn;
  o.g += 0.08 * worn;
  o.b += 0.07 * worn;
  o.h -= 0.15 * worn;
  o.rough = 1 - 0.12 * worn;
  const [a, rim] = stain(x, y, FABRIC_STAINS[wear]);
  tint(o, 0.5 * a + 0.3 * rim, BROWN);
}

const QUILT_STAINS = spots(5, 9, 0.05, 0.14);
function quilt(x, y, o) {
  const px = x * CELL_PX, py = y * CELL_PX;
  // Diamond quilting: stitched grooves on a 45 degree lattice, puffed between.
  const p = 44;
  const du = Math.abs((((px + py) % p) + p) % p - p / 2) / (p / 2);
  const dv = Math.abs((((px - py) % p) + p) % p - p / 2) / (p / 2);
  const groove = Math.max(1 - smooth(0.82, 1, du), 1 - smooth(0.82, 1, dv));
  const puff = Math.min(du, dv);
  const damask = 0.5 + 0.5 * Math.sin(px * 0.21 + 3 * Math.sin(py * 0.11)) * Math.sin(py * 0.19);
  grey(o, 0.93 - 0.03 * damask + 0.04 * (fbm(x * 8, y * 8, 2, 11) - 0.5));
  const stitch = (1 - groove) * (Math.sin((px + py) * 1.4) > 0.3 ? 1 : 0.6);
  const tuft = Math.exp(-(((1 - du) / 0.12) ** 2) - ((1 - dv) / 0.12) ** 2);
  const shade = 0.22 * groove * (1 - 0.3 * stitch) + 0.08 * (1 - puff) + 0.3 * tuft;
  o.r -= shade;
  o.g -= shade;
  o.b -= shade * 0.95;
  o.h = 0.25 + 0.75 * Math.sqrt(puff) * (1 - groove);
  o.rough = 1;
  const [a, rim] = stain(x, y, QUILT_STAINS);
  tint(o, 0.55 * a + 0.45 * rim, YELLOWED);
  tint(o, 0.25 * smooth(0.5, 0.8, fbm(x * 2, y * 2, 3, 12)), [0.92, 0.9, 0.84]);
}

function ticking(x, y, o) {
  const py = y * CELL_PX, px = x * CELL_PX;
  const stripe = Math.sin(py * 0.9) > 0.55 ? 1 : 0;
  grey(o, 0.88 - 0.05 * stripe + 0.05 * (fbm(x * 6, y * 6, 2, 13) - 0.5));
  // Piping cord along the top and bottom edges.
  const pipe = Math.max(Math.exp(-(((y - 0.08) / 0.035) ** 2)), Math.exp(-(((y - 0.92) / 0.035) ** 2)));
  o.r -= 0.32 * pipe;
  o.g -= 0.32 * pipe;
  o.b -= 0.3 * pipe;
  o.h = 0.4 + 0.1 * stripe + 0.5 * pipe;
  o.rough = 1;
  // Kerb grime climbing the lower edge and a few scuffs.
  tint(o, 0.45 * smooth(0.55, 1, y) * fbm(px * 0.05, py * 0.05, 3, 14), BROWN);
}

const KNOTS = [{ x: 0.3, y: 0.62, r: 0.05 }, { x: 0.78, y: 0.25, r: 0.035 }];
function wood(x, y, o) {
  const px = x * CELL_PX, py = y * CELL_PX;
  let warp = 2.2 * fbm(x * 1.5, y * 6, 3, 21);
  for (const k of KNOTS) warp += 0.6 * Math.exp(-(((x - k.x) / (k.r * 3)) ** 2 + ((y - k.y) / k.r) ** 2));
  const ring = 0.5 + 0.5 * Math.sin((y * 5 + warp) * Math.PI * 2);
  const pores = noise(px * 0.08, py * 1.6, 22);
  grey(o, 0.82 + 0.07 * ring - 0.05 * pores + 0.06 * (fbm(x * 3, y * 3, 2, 23) - 0.5));
  tint(o, 0.08 * ring, [0.92, 0.86, 0.78]);
  o.h = 0.5 + 0.2 * ring - 0.2 * pores;
  // Scratches: thin light lines in a few directions; dings: small dark dents.
  let scratch = 0;
  for (let i = 0; i < 9; i++) {
    const a = hash3(i, 3, 24) * Math.PI;
    const cx = hash3(i, 4, 24), cy = hash3(i, 5, 24);
    const along = (x - cx) * Math.cos(a) + (y - cy) * Math.sin(a);
    const across = -(x - cx) * Math.sin(a) + (y - cy) * Math.cos(a);
    if (Math.abs(along) < 0.12 + 0.1 * hash3(i, 6, 24)) scratch = Math.max(scratch, Math.exp(-(((across * CELL_PX) / 0.8) ** 2)));
  }
  o.r += 0.12 * scratch;
  o.g += 0.11 * scratch;
  o.b += 0.1 * scratch;
  o.rough = 1 + 0.25 * scratch;
  const ding = smooth(0.82, 0.9, noise(px * 0.12, py * 0.12, 25));
  tint(o, 0.3 * ding, [0.6, 0.55, 0.5]);
  o.h -= 0.3 * ding;
  // A water ring on top surfaces.
  const ring2 = Math.exp(-(((Math.hypot(x - 0.62, y - 0.55) - 0.11) / 0.008) ** 2));
  tint(o, 0.35 * ring2, [0.7, 0.68, 0.66]);
}

function tape(x, y, o) {
  const streak = noise(x * 3, y * 40, 41) - 0.5;
  grey(o, 0.9 + 0.1 * streak);
  o.h = 0.5 + 0.2 * streak;
  o.rough = 1 + 0.6 * smooth(0.6, 0.8, noise(x * 8, y * 8, 42));
}

function enamel(x, y, o) {
  const px = x * CELL_PX, py = y * CELL_PX;
  grey(o, 0.95 + 0.03 * (fbm(x * 5, y * 5, 2, 61) - 0.5));
  // Drips running down from the top, kerb grime and rust at the bottom.
  const drip = smooth(0.66, 0.78, noise(px * 0.15, py * 0.012, 62)) * (1 - y * 0.6);
  tint(o, 0.08 * drip, BROWN);
  const low = smooth(0.7, 1, y);
  tint(o, 0.5 * low * fbm(px * 0.04, py * 0.04, 3, 63), BROWN);
  const rust = smooth(0.7, 0.8, fbm(px * 0.06, py * 0.06, 3, 64)) * smooth(0.75, 0.95, y);
  tint(o, 0.65 * rust, [0.72, 0.5, 0.38]);
  let scratch = 0;
  for (let i = 0; i < 6; i++) {
    const cx = hash3(i, 1, 65), cy = hash3(i, 2, 65), a = hash3(i, 3, 65) * Math.PI;
    const along = (x - cx) * Math.cos(a) + (y - cy) * Math.sin(a);
    const across = -(x - cx) * Math.sin(a) + (y - cy) * Math.cos(a);
    if (Math.abs(along) < 0.08) scratch = Math.max(scratch, Math.exp(-(((across * CELL_PX) / 0.7) ** 2)));
  }
  tint(o, 0.35 * scratch, [0.55, 0.53, 0.5]);
  o.h = 0.5 - 0.4 * scratch - 0.2 * rust;
  o.rough = 1 + 1.5 * rust + 0.8 * low + 0.6 * scratch;
}

function plastic(x, y, o) {
  const px = x * CELL_PX, py = y * CELL_PX;
  const grain = hash3(px, py, 71) - 0.5;
  grey(o, 0.88 + 0.04 * grain + 0.06 * (fbm(x * 4, y * 4, 3, 72) - 0.5));
  o.h = 0.5 + 0.3 * grain;
  const scuff = smooth(0.66, 0.78, fbm(x * 5, y * 5, 3, 73));
  o.r += 0.06 * scuff;
  o.g += 0.06 * scuff;
  o.b += 0.06 * scuff;
  o.rough = 1 + 0.4 * scuff;
}

function glass(x, y, o) {
  const dust = smooth(0.4, 1, fbm(x * 3, y * 3, 4, 81)) * 0.6 + 0.4 * smooth(0.6, 1, y);
  grey(o, 0.55 + 0.25 * dust);
  o.h = 0.5;
  o.rough = 1 + 5 * dust;
}

function chrome(x, y, o) {
  const brushed = noise(x * 2, y * 120, 91) - 0.5;
  grey(o, 0.9 + 0.08 * brushed);
  o.h = 0.5 + 0.2 * brushed;
  const pit = smooth(0.65, 0.8, fbm(x * 6, y * 6, 3, 92));
  tint(o, 0.3 * pit, [0.8, 0.72, 0.62]);
  o.rough = 1 + 1.4 * pit;
}

// The black dust cover stapled under a box spring: matted fibres, the frame's slats pressing through, lint.
function cambric(x, y, o) {
  const px = x * CELL_PX, py = y * CELL_PX;
  const fibre = noise(px * 0.9, py * 0.9, 141) - 0.5;
  const slat = smooth(0.8, 0.97, Math.abs(Math.sin(y * Math.PI * 3.5)));
  grey(o, 0.8 + 0.1 * fibre + 0.08 * slat + 0.08 * (fbm(x * 4, y * 4, 3, 142) - 0.5));
  o.h = 0.35 + 0.35 * slat + 0.15 * fibre;
  o.rough = 1;
  const lint = smooth(0.6, 0.85, fbm(x * 3 + 2, y * 3, 3, 143));
  o.r += 0.18 * lint;
  o.g += 0.18 * lint;
  o.b += 0.17 * lint;
}

// Appliance control consoles, printed in strips five times as wide as they are tall: strip 0 a washer's, 1 a
// dryer's. Dials are [u, v, radius] in strip units (u 0..5 across, v 0..1 down) so the builders can put knobs on
// the printed rings; keys are push buttons.
const CONSOLE_STRIPS = 5;
const CONSOLES = [
  { dials: [[0.6, 0.52, 0.3], [4.3, 0.52, 0.34]], keys: [[1.55, 0.6], [2.05, 0.6], [2.55, 0.6], [3.05, 0.6]], badge: [2.3, 0.2] },
  { dials: [[4.3, 0.52, 0.34]], keys: [[0.55, 0.55], [1.05, 0.55], [1.55, 0.55]], badge: [2.6, 0.5] },
];
function consolePanel(x, y, o) {
  const k = Math.min(CONSOLE_STRIPS - 1, Math.floor(y * CONSOLE_STRIPS));
  const u = x * CONSOLE_STRIPS, v = y * CONSOLE_STRIPS - k;
  grey(o, 0.92 + 0.03 * (fbm(x * 6, y * 30, 2, 131) - 0.5));
  o.rough = 1;
  const layout = CONSOLES[k];
  if (!layout) return;
  let ink = Math.max(1 - smooth(0.02, 0.05, v), smooth(0.95, 0.98, v)) * 0.5;
  for (const [cx, cy, r] of layout.dials) {
    const dx = u - cx, dy = v - cy, d = Math.hypot(dx, dy);
    const a = Math.atan2(dy, dx);
    if (Math.abs(a - Math.PI / 2) < 0.55) continue;
    const step = ((a / (Math.PI * 2)) * 28 + 28) % 1;
    if (d > r && d < r + 0.07 && Math.abs(step - 0.5) < 0.16) ink = 1;
    const label = ((a / (Math.PI * 2)) * 9 + 9) % 1;
    if (d > r + 0.11 && d < r + 0.15 && label > 0.25 && label < 0.75) ink = Math.max(ink, 0.8);
  }
  for (const [cx, cy] of layout.keys) {
    const ex = Math.abs(u - cx), ey = Math.abs(v - cy);
    if (ex < 0.18 && ey < 0.13 && (ex > 0.155 || ey > 0.105)) ink = Math.max(ink, 0.7);
    if (ex < 0.12 && Math.abs(v - (cy - 0.3)) < 0.025) ink = Math.max(ink, 0.8);
    if (Math.hypot(u - cx, v - (cy + 0.25)) < 0.03) ink = Math.max(ink, 0.6);
  }
  const [bx, by] = layout.badge;
  if (Math.abs(u - bx) < 0.32 && Math.abs(v - by) < 0.05) ink = Math.max(ink, 0.85 * (0.6 + 0.4 * Math.sign(Math.sin(u * 60))));
  const faded = 0.75 - 0.35 * fbm(x * 5, y * 5, 2, 132);
  o.r -= 0.62 * ink * faded;
  o.g -= 0.62 * ink * faded;
  o.b -= 0.6 * ink * faded;
  o.h = 0.5 - 0.1 * ink;
}

function grille(x, y, o) {
  const py = y * CELL_PX;
  const slot = Math.sin(py * 0.75) > 0.2 ? 1 : 0;
  grey(o, 0.9 - 0.55 * slot);
  o.h = 1 - slot;
  o.rough = 1;
}

function foam(x, y, o) {
  const px = x * CELL_PX, py = y * CELL_PX;
  const pore = smooth(0.7, 0.9, hash3(px, py, 111)) + 0.5 * smooth(0.6, 0.8, noise(px * 0.5, py * 0.5, 112));
  grey(o, 0.92 - 0.25 * pore);
  o.h = 1 - pore;
  o.rough = 1;
}

// The atlas canvases, painted once on first use: albedo (sRGB), bump height, and roughness in green with
// metalness in blue. Null without a DOM, so the geometry can be built and tested in node.
let atlas = null;
function paintAtlas() {
  if (typeof document === "undefined") return null;
  const size = COLS * CELL_PX;
  const canvases = [0, 1, 2].map(() => {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    return c;
  });
  const [albedo, bump, orm] = canvases.map((c) => c.getContext("2d"));
  const images = [albedo, bump, orm].map((ctx) => ctx.createImageData(size, size));
  const o = { r: 0, g: 0, b: 0, h: 0, rough: 1 };
  const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (const s of SURFACE_LIST) {
    const cx = (s.cell % COLS) * CELL_PX, cy = Math.floor(s.cell / COLS) * CELL_PX;
    for (let py = 0; py < CELL_PX; py++) {
      for (let px = 0; px < CELL_PX; px++) {
        o.h = 0.5;
        o.rough = 1;
        s.paint((px + 0.5) / CELL_PX, (py + 0.5) / CELL_PX, o);
        const k = ((cy + py) * size + cx + px) * 4;
        const [a, h, m] = images;
        a.data[k] = byte(o.r);
        a.data[k + 1] = byte(o.g);
        a.data[k + 2] = byte(o.b);
        h.data[k] = h.data[k + 1] = h.data[k + 2] = byte(o.h);
        m.data[k] = 255;
        m.data[k + 1] = byte(Math.min(1, s.rough * o.rough));
        m.data[k + 2] = byte(s.metal);
        a.data[k + 3] = h.data[k + 3] = m.data[k + 3] = 255;
      }
    }
  }
  [albedo, bump, orm].forEach((ctx, i) => ctx.putImageData(images[i], 0, 0));
  const texture = (canvas, colorSpace) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = colorSpace;
    t.anisotropy = 8;
    return t;
  };
  return { map: texture(canvases[0], THREE.SRGBColorSpace), bump: texture(canvases[1], THREE.NoColorSpace), orm: texture(canvases[2], THREE.NoColorSpace) };
}

let material = null;
function junkMaterial() {
  if (material) return material;
  atlas ??= paintAtlas();
  material = atlas
    ? new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: atlas.map,
        bumpMap: atlas.bump,
        bumpScale: 0.03,
        roughnessMap: atlas.orm,
        metalnessMap: atlas.orm,
        roughness: 1,
        metalness: 1,
      })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  material.name = "junk";
  return material;
}

// ---------------------------------------------------------------------------------------------------------------
// Primitives. Each returns a non-indexed geometry with position, normal and uv, centred on its origin.

const flat = (g) => {
  const geo = g.index ? g.toNonIndexed() : g;
  for (const name of Object.keys(geo.attributes)) if (!["position", "normal", "uv"].includes(name)) geo.deleteAttribute(name);
  return geo;
};
const rbox = (w, h, d, r = 0.02, seg = 2) => flat(new RoundedBoxGeometry(w, h, d, seg, r));
const cube = (w, h, d) => flat(new THREE.BoxGeometry(w, h, d));
const cylinder = (rt, rb, h, seg = 10) => flat(new THREE.CylinderGeometry(rt, rb, h, seg));
const ball = (r, w = 10, h = 7) => flat(new THREE.SphereGeometry(r, w, h));

// A soft box: a superellipsoid fitted to w x h x d. `round` shapes the edges around the `axis`, `puff` how much the
// two faces across it bulge (lower is puffier), like a cushion. Normals are exact from the implicit surface.
function pillow(w, h, d, { n = 6, round = 6, puff = 3, axis = "y" } = {}) {
  const g = flat(new THREE.BoxGeometry(2, 2, 2, n, n, n));
  const half = [w / 2, h / 2, d / 2];
  const a = "xyz".indexOf(axis), b = (a + 1) % 3, c = (a + 2) % 3;
  const pos = g.attributes.position.array, nor = g.attributes.normal.array;
  const p = [0, 0, 0], q = [0, 0, 0], grad = [0, 0, 0];
  for (let i = 0; i < pos.length; i += 3) {
    p[0] = pos[i];
    p[1] = pos[i + 1];
    p[2] = pos[i + 2];
    const A = Math.abs(p[b]) ** round + Math.abs(p[c]) ** round;
    const s = (A ** (puff / round) + Math.abs(p[a]) ** puff) ** (1 / puff);
    for (let k = 0; k < 3; k++) q[k] = p[k] / s;
    const Aq = Math.abs(q[b]) ** round + Math.abs(q[c]) ** round;
    const f = Aq > 1e-12 ? puff * Aq ** (puff / round - 1) : 0;
    grad[b] = f * Math.abs(q[b]) ** (round - 1) * Math.sign(q[b]);
    grad[c] = f * Math.abs(q[c]) ** (round - 1) * Math.sign(q[c]);
    grad[a] = puff * Math.abs(q[a]) ** (puff - 1) * Math.sign(q[a]);
    let len = 0;
    for (let k = 0; k < 3; k++) {
      pos[i + k] = q[k] * half[k];
      grad[k] /= half[k];
      len += grad[k] * grad[k];
    }
    len = Math.sqrt(len) || 1;
    for (let k = 0; k < 3; k++) nor[i + k] = grad[k] / len;
  }
  return g;
}

// A CRT face: a grid squeezed into a rounded rectangle and bulged forward. Faces +z, centred on its rim.
function screen(w, h, bulge) {
  const g = flat(new THREE.PlaneGeometry(2, 2, 10, 8));
  const pos = g.attributes.position.array, nor = g.attributes.normal.array;
  for (let i = 0; i < pos.length; i += 3) {
    let a = pos[i], b = pos[i + 1];
    const m = Math.max(Math.abs(a), Math.abs(b));
    if (m > 0) {
      const k = m / (Math.abs(a) ** 5 + Math.abs(b) ** 5) ** 0.2;
      a *= k;
      b *= k;
    }
    pos[i] = (a * w) / 2;
    pos[i + 1] = (b * h) / 2;
    pos[i + 2] = bulge * (1 - 0.5 * (a * a + b * b));
    const n = new THREE.Vector3((bulge * a) / (w / 2), (bulge * b) / (h / 2), 1).normalize();
    nor[i] = n.x;
    nor[i + 1] = n.y;
    nor[i + 2] = n.z;
  }
  return g;
}

// A ragged tear in a cushion: a jagged flat patch, facing +y.
function tear(w, d, rng) {
  const shape = new THREE.Shape();
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 0.6 + 0.4 * rng();
    const x = Math.cos(a) * r * (w / 2), y = Math.sin(a) * r * (d / 2);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  const g = flat(new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2));
  const uv = g.attributes.uv.array;
  for (let i = 0; i < uv.length; i += 2) {
    uv[i] = uv[i] / w + 0.5;
    uv[i + 1] = uv[i + 1] / d + 0.5;
  }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------
// The item builder: parts are placed, coloured and mapped into the atlas, then shaded and merged into one geometry
// whose footprint centre sits on the origin with its bottom on y = 0.

const AO_RAYS = (() => {
  const dirs = [];
  const n = 12;
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt((i + 0.5) / n);
    const a = i * 2.399963;
    dirs.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]);
  }
  return dirs;
})();
const AO_REACH = 0.32;
const AO_STRENGTH = 1.05;

function random(seed) {
  let s = (Math.imul(seed | 0, 2654435761) ^ 0x5bd1e995) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];
const linear = (hex) => new THREE.Color(hex);

function createBuilder(seed) {
  const rng = random(seed);
  const parts = [];
  const dents = [];
  const info = { tops: [], lean: 0, yaw: 0.2, small: false };
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);

  return {
    rng,
    info,
    // surface and colour are one value or six, one per box face (+x, -x, +y, -y, +z, -z). `win` < 1 maps the face
    // to a random sub-window of the cell, so repeated parts show different stains and grain.
    add(geo, surface, colour, at = [0, 0, 0], rot = [0, 0, 0], { win = 1, occlude = true } = {}) {
      geo.computeBoundingBox();
      const local = geo.boundingBox.clone();
      m.compose(new THREE.Vector3(...at), q.setFromEuler(e.set(...rot)), one);
      geo.applyMatrix4(m);
      const count = geo.attributes.position.count;
      const perFace = count / 6;
      const surfaces = new Uint8Array(count);
      const colours = new Float32Array(count * 3);
      const uv = geo.attributes.uv.array;
      const su = win, ou = (1 - win) * rng(), ov = (1 - win) * rng();
      const faceOf = (i) => Math.min(5, Math.floor(i / perFace));
      const faceSurfaces = [0, 1, 2, 3, 4, 5].map((f) => SURFACES[Array.isArray(surface) ? surface[f] : surface]);
      const faceColours = [0, 1, 2, 3, 4, 5].map((f) => linear(Array.isArray(colour) ? colour[f] : colour));
      for (let i = 0; i < count; i++) {
        const s = faceSurfaces[faceOf(i)];
        const c = faceColours[faceOf(i)];
        surfaces[i] = s.cell;
        c.toArray(colours, i * 3);
        const col = s.cell % COLS, row = Math.floor(s.cell / COLS);
        const u = ou + uv[i * 2] * su, v = ov + uv[i * 2 + 1] * su;
        uv[i * 2] = (col + MARGIN + u * (1 - 2 * MARGIN)) / COLS;
        uv[i * 2 + 1] = 1 - (row + MARGIN + (1 - v) * (1 - 2 * MARGIN)) / COLS;
      }
      const occluder = occlude ? boxOccluder(local, m) : null;
      parts.push({ geo, surfaces, colours, occluder });
    },
    // Push the surface in around a point: a crushed corner.
    dent(at, radius, depth) {
      dents.push({ at: new THREE.Vector3(...at), radius, depth });
    },
    build() {
      for (const d of dents) for (const p of parts) applyDent(p.geo, d);
      shade(parts);
      const geometry = mergeGeometries(parts.map(({ geo, colours }) => {
        geo.setAttribute("color", new THREE.BufferAttribute(colours, 3));
        return geo;
      }));
      geometry.computeBoundingBox();
      const b = geometry.boundingBox;
      const cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2, y0 = b.min.y;
      geometry.translate(-cx, -y0, -cz);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      let size = geometry.boundingBox.getSize(new THREE.Vector3()).toArray();
      let tops = info.tops.map((t) => ({ ...t, x: t.x - cx, y: t.y - y0, z: t.z - cz }));
      // Every item's long side runs along x, the way the curb lays them; one with no front just turns to match.
      const turned = info.frontless && size[2] > size[0];
      if (turned) {
        geometry.rotateY(Math.PI / 2);
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        size = [size[2], size[1], size[0]];
        tops = tops.map((t) => ({ ...t, x: t.z, z: -t.x, w: t.d, d: t.w }));
      }
      return { geometry, size, tops, turned, lean: info.lean ? info.lean - y0 : 0, yaw: info.yaw, small: info.small, slab: !!info.slab, back: !!info.back, pair: info.pair ?? null, upend: !!info.upend };
    },
  };
}

function boxOccluder(local, matrix) {
  const centre = local.getCenter(new THREE.Vector3());
  const half = local.getSize(new THREE.Vector3()).multiplyScalar(0.46);
  const world = matrix.clone().multiply(new THREE.Matrix4().makeTranslation(centre.x, centre.y, centre.z));
  const inv = world.clone().invert().elements;
  const bounds = new THREE.Box3(local.min.clone(), local.max.clone()).applyMatrix4(matrix);
  return { inv, half: [Math.max(half.x, 0.004), Math.max(half.y, 0.004), Math.max(half.z, 0.004)], bounds };
}

// Distance along the ray to the occluder box, or tmax on a miss.
function hit(o, px, py, pz, dx, dy, dz, tmax) {
  const e = o.inv, h = o.half;
  let t0 = 0, t1 = tmax;
  for (let k = 0; k < 3; k++) {
    const l = e[k] * px + e[4 + k] * py + e[8 + k] * pz + e[12 + k];
    const d = e[k] * dx + e[4 + k] * dy + e[8 + k] * dz;
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(l) > h[k]) return tmax;
      continue;
    }
    const a = (-h[k] - l) / d, b = (h[k] - l) / d;
    if (a < b) {
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
    } else {
      if (b > t0) t0 = b;
      if (a < t1) t1 = a;
    }
    if (t0 > t1) return tmax;
  }
  return t0;
}

// Vertex shading: occlusion from the other parts and the ground, sun fade on upward faces, grime near the ground.
function shade(parts) {
  const reach = new THREE.Vector3(AO_REACH, AO_REACH, AO_REACH);
  const t = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  for (const part of parts) {
    part.geo.computeBoundingBox();
    const near = part.geo.boundingBox.clone().expandByVector(reach);
    const others = parts.filter((p) => p !== part && p.occluder && p.occluder.bounds.intersectsBox(near)).map((p) => p.occluder);
    const pos = part.geo.attributes.position.array, nor = part.geo.attributes.normal.array;
    const cache = new Map();
    for (let i = 0; i < pos.length / 3; i++) {
      const px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2];
      n.set(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]).normalize();
      const key = ((Math.round(px * 500) * 73856093) ^ (Math.round(py * 500) * 19349663) ^ (Math.round(pz * 500) * 83492791)) * 64 + Math.round(n.x * 2 + 2) * 16 + Math.round(n.y * 2 + 2) * 4 + Math.round(n.z * 1.5 + 1.5);
      let ao = cache.get(key);
      if (ao === undefined) {
        t.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize();
        b.crossVectors(n, t);
        const ox = px + n.x * 0.004, oy = py + n.y * 0.004, oz = pz + n.z * 0.004;
        let occ = 0;
        for (const [lx, ly, lz] of AO_RAYS) {
          const dx = t.x * lx + b.x * ly + n.x * lz, dy = t.y * lx + b.y * ly + n.y * lz, dz = t.z * lx + b.z * ly + n.z * lz;
          let tmin = AO_REACH;
          if (dy < -1e-4 && oy > -0.01) tmin = Math.min(tmin, Math.max(0, oy) / -dy);
          for (const o of others) tmin = hit(o, ox, oy, oz, dx, dy, dz, tmin);
          occ += 1 - tmin / AO_REACH;
        }
        ao = Math.max(0.18, 1 - (AO_STRENGTH * occ) / AO_RAYS.length);
        cache.set(key, ao);
      }
      const s = SURFACE_LIST[part.surfaces[i]];
      const c = part.colours;
      let r = c[i * 3], g = c[i * 3 + 1], bl = c[i * 3 + 2];
      const sun = s.fade * Math.max(0, n.y) ** 1.5 * 0.4;
      if (sun > 0) {
        const lum = 0.3 * r + 0.55 * g + 0.15 * bl;
        r += (lum * 1.25 + 0.03 - r) * sun;
        g += (lum * 1.22 + 0.03 - g) * sun;
        bl += (lum * 1.15 + 0.03 - bl) * sun;
      }
      const dirt = s.grime * (1 - smooth(0, 0.14, py)) * 0.3;
      c[i * 3] = r * (1 - dirt * 0.9) * ao;
      c[i * 3 + 1] = g * (1 - dirt) * ao;
      c[i * 3 + 2] = bl * (1 - dirt * 1.15) * ao;
    }
  }
}

function applyDent(geo, { at, radius, depth }) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const p = new THREE.Vector3(), inward = new THREE.Vector3();
  const moved = new Uint8Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const d = p.distanceTo(at);
    if (d >= radius) continue;
    const f = (1 - d / radius) ** 2;
    inward.fromBufferAttribute(nor, i).multiplyScalar(-depth * f * (0.75 + 0.5 * noise(p.x * 40, p.y * 40, p.z * 40)));
    p.add(inward);
    pos.setXYZ(i, p.x, p.y, p.z);
    moved[i] = 1;
  }
  // Dented triangles take flat normals, so the crumple catches the light.
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    if (!moved[i] && !moved[i + 1] && !moved[i + 2]) continue;
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1).sub(a);
    c.fromBufferAttribute(pos, i + 2).sub(a);
    b.cross(c).normalize();
    for (let k = 0; k < 3; k++) nor.setXYZ(i + k, b.x, b.y, b.z);
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The items. Colours are sun-faded and stay well under the stop ring's saturation.

const UPHOLSTERY = ["#b39a5c", "#7f7d5a", "#a88a80", "#7a6150", "#62807c", "#6f7e92", "#9a6a52", "#b6a68c", "#8a8f86", "#7d6a7e"];
const LEATHER = ["#6e4a36", "#463c36", "#86684e"];
const ACCENT = ["#cdbd94", "#a5645a", "#5f7d8c", "#d6cab2", "#8c8a5a"];
const LEGS = ["#4a3a2c", "#2c2a28", "#6b5440"];
const WOODS = ["#b48e62", "#76553d", "#c4a57a", "#8a604c"];
const PAINTED = ["#ddd6c6", "#9fae9a", "#5f6a75", "#c9b58f"];
const FRIDGES = ["#e9e5dc", "#ded3ba", "#c7b07e", "#8e936c", "#c4c7c5"];
const TV_CASES = ["#2f3031", "#8b8c88", "#cbbfa6"];
const MATTRESSES = ["#ece6d8", "#dfe3e6", "#e8dcc6", "#d9dccd"];
const BORDERS = ["#c9cdd3", "#d8cbb4", "#bfc6c4", "#cfc2b4"];
const BOXSPRING_DECKS = ["#d9d6cc", "#c9ccd0", "#d6cbb6", "#bfc3bd", "#cfc6bc"];
const DESKS = ["#b48e62", "#8a604c", "#c4a57a", "#3b3430", "#dcd8cc", "#8f8c86"];
const APPLIANCES = ["#e9e5dc", "#e2dac6", "#ded3ba", "#d6caa8", "#e6e3da", "#cfc8b4"];

// The sofa family: couch and armchair share one build, a frame with arms, a back, and seat and back cushions.
function upholstered(b, { W, D, H, armW, seats, recliner = false }) {
  const r = b.rng;
  const leather = recliner && r() < 0.5;
  const colour = leather ? pick(r, LEATHER) : pick(r, UPHOLSTERY);
  const cloth = leather ? "plastic" : r() < 0.6 ? "stained" : "fabric";
  const legH = 0.085;
  const baseTop = 0.34;
  const backD = recliner ? 0.26 : 0.21;
  const leg = pick(r, LEGS);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cylinder(0.03, 0.022, legH + 0.02, 8), "wood", leg, [sx * (W / 2 - 0.11), (legH + 0.02) / 2, sz * (D / 2 - 0.1)]);
  b.add(pillow(W - 0.02, baseTop - legH, D - 0.03, { round: 10, puff: 8 }), cloth, colour, [0, (baseTop + legH) / 2, 0], [0, 0, 0], { win: 0.8 });
  b.add(pillow(W, H - baseTop + 0.03, backD, { round: 7, puff: 5, axis: "z" }), cloth, colour, [0, (H + baseTop - 0.03) / 2, -D / 2 + backD / 2], [0, 0, 0], { win: 0.8 });
  const armTop = (recliner ? 0.66 : 0.62) + r() * 0.04;
  for (const s of [-1, 1]) {
    b.add(pillow(armW, armTop - legH, D - 0.01, { round: 5, puff: recliner ? 2.2 : 2.6 }), cloth, colour, [s * (W / 2 - armW / 2), (armTop + legH) / 2, 0.005], [0, 0, 0], { win: 0.7 });
  }
  const inner = W - 2 * armW;
  const cw = inner / seats;
  const seatD = D - backD - 0.02;
  const seatH = 0.17;
  const seatTop = baseTop + seatH - 0.015;
  const torn = r() < 0.5 ? Math.floor(r() * seats) : -1;
  for (let i = 0; i < seats; i++) {
    const x = -inner / 2 + cw * (i + 0.5);
    const z = D / 2 - seatD / 2 - 0.01 + (r() - 0.5) * 0.03;
    const sag = r() * 0.015;
    b.add(pillow(cw - 0.012, seatH, seatD, { round: 5, puff: 2.3 }), cloth, colour, [x, baseTop + seatH / 2 - 0.012 - sag, z], [0, (r() - 0.5) * 0.04, 0], { win: 0.6 });
    if (i === torn) {
      b.add(tear(0.16 + r() * 0.08, 0.1 + r() * 0.06, r), "foam", "#e3cf8f", [x + (r() - 0.5) * cw * 0.4, baseTop + seatH - 0.004 - sag, z + 0.05 + (r() - 0.5) * 0.12], [0, r() * 3, 0], { occlude: false });
    }
  }
  // Back cushions lean back; one may have slumped forward.
  const slumped = r() < 0.3 ? Math.floor(r() * seats) : -1;
  const bh = H - seatTop - (recliner ? 0 : 0.04);
  const bt = recliner ? 0.22 : 0.19;
  for (let i = 0; i < seats; i++) {
    const x = -inner / 2 + cw * (i + 0.5);
    const tilt = i === slumped ? 0.32 : -0.17 + (r() - 0.5) * 0.06;
    const z = -D / 2 + backD + bt / 2 - 0.01 + (i === slumped ? 0.07 : 0);
    if (recliner) {
      for (const [k, share] of [0.52, 0.48].entries()) {
        const h = bh * share;
        b.add(pillow(cw - 0.02, h, bt, { round: 3.5, puff: 2.2, axis: "z" }), cloth, colour, [x, seatTop + (k === 0 ? h / 2 : bh * 0.52 + h / 2 - 0.02), z - k * 0.03], [-0.12 - 0.05 * k, 0, 0], { win: 0.6 });
      }
    } else {
      b.add(pillow(cw - 0.02, bh, bt, { round: 4, puff: 2.6, axis: "z" }), cloth, colour, [x, seatTop + bh / 2 - 0.01 - (i === slumped ? 0.04 : 0), z], [tilt, (r() - 0.5) * 0.06, (r() - 0.5) * 0.05], { win: 0.6 });
    }
  }
  let pillowSeat = -1;
  if (!recliner && r() < 0.55) {
    const s = r() < 0.5 ? -1 : 1;
    pillowSeat = s < 0 ? 0 : seats - 1;
    b.add(pillow(0.4, 0.4, 0.13, { round: 3, puff: 2.2, axis: "z" }), "fabric", pick(r, ACCENT), [s * (inner / 2 - 0.23), seatTop + 0.18, -D / 2 + backD + bt + 0.06], [-0.3, s * 0.45, s * 0.3], { win: 0.7 });
  }
  if (recliner) {
    b.add(rbox(0.03, 0.1, 0.05, 0.012), "plastic", "#2c2a28", [W / 2 + 0.012, baseTop + 0.05, 0.15]);
    // The folded footrest makes the front of the base, a seam above it.
    b.add(pillow(inner - 0.03, baseTop - legH - 0.05, 0.06, { round: 5, puff: 3, axis: "z" }), cloth, colour, [0, (baseTop + legH) / 2 - 0.01, D / 2 - 0.01], [0, 0, 0], { win: 0.5 });
  }
  const frontZ = D / 2;
  const backFace = -D / 2 + backD + bt + 0.02;
  // Something can sit on the longest run of seats with no slumped cushion or thrown pillow on it.
  let run = [0, 0];
  for (let i = 0, start = 0; i <= seats; i++) {
    if (i === seats || i === slumped || i === pillowSeat) {
      if (i - start > run[1] - run[0]) run = [start, i];
      start = i + 1;
    }
  }
  if (run[1] > run[0]) {
    const x0 = -inner / 2 + cw * run[0], x1 = -inner / 2 + cw * run[1];
    b.info.tops.push({ x: (x0 + x1) / 2, y: seatTop + 0.02, z: (frontZ + backFace) / 2 + 0.04, w: x1 - x0 - 0.08, d: frontZ - backFace - 0.04 });
  }
  b.info.lean = H;
}

function couch(b) {
  const r = b.rng;
  upholstered(b, { W: 1.92 + r() * 0.14, D: 0.9, H: 0.84 + r() * 0.04, armW: 0.2 + r() * 0.05, seats: r() < 0.55 ? 3 : 2 });
  b.info.yaw = 0.14;
  b.info.upend = true;
}

function armchair(b) {
  upholstered(b, { W: 0.9 + b.rng() * 0.04, D: 0.86, H: 0.9, armW: 0.19, seats: 1 });
  b.info.yaw = 0.6;
}

function recliner(b) {
  upholstered(b, { W: 0.96 + b.rng() * 0.05, D: 0.9, H: 1.0, armW: 0.24, seats: 1, recliner: true });
  b.info.yaw = 0.6;
}

function mattress(b) {
  const r = b.rng;
  const W = 1.5, L = 2.0;
  const T = 0.22 + r() * 0.04;
  const top = pick(r, MATTRESSES);
  const border = pick(r, BORDERS);
  const faces = ["ticking", "ticking", "quilt", "quilt", "ticking", "ticking"];
  const colours = [border, border, top, top, border, border];
  b.add(pillow(W, T, L, { n: 8, round: 12, puff: 6 }), faces, colours, [0, T / 2, 0], [0, 0, 0], { win: 0.85 });
  let height = T;
  if (r() < 0.55) {
    b.add(pillow(W - 0.05, 0.075, L - 0.05, { n: 8, round: 7, puff: 2.4 }), "quilt", top, [0, T + 0.025, 0], [0, 0, 0], { win: 0.9 });
    height = T + 0.06;
  }
  // Carry handles on the long sides.
  for (const s of [-1, 1]) for (const z of [-0.45, 0.45]) b.add(rbox(0.012, 0.035, 0.2, 0.005, 1), "plastic", "#6c6d6a", [s * (W / 2 + 0.004), T * 0.5, z], [0, 0, 0], { occlude: false });
  b.info.tops.push({ x: 0, y: height, z: 0, w: W - 0.12, d: L - 0.12 });
  b.info.slab = true;
  b.info.yaw = 0.25;
  b.info.frontless = true;
}

function fridge(b) {
  const r = b.rng;
  const W = 0.76, D = 0.68, H = 1.68 + r() * 0.08, doorT = 0.05;
  const colour = pick(r, FRIDGES);
  const face = "enamel";
  const front = D / 2;
  b.add(rbox(W, H - 0.05, D - doorT, 0.035, 3), "enamel", colour, [0, 0.05 + (H - 0.05) / 2, -doorT / 2], [0, 0, 0], { win: 0.9 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cube(0.05, 0.05, 0.05), "rubber", "#2a2a29", [sx * (W / 2 - 0.06), 0.025, sz * (D / 2 - 0.08)]);
  b.add(rbox(W - 0.1, 0.07, 0.02, 0.006, 1), "grille", "#3a3a38", [0, 0.085, front - doorT + 0.008]);
  const freezerH = 0.42 + r() * 0.08;
  const gap = 0.014;
  const freshH = H - 0.004 - freezerH - gap - 0.13;
  const freezerY = H - 0.004 - freezerH / 2;
  const freshY = 0.13 + freshH / 2;
  b.add(rbox(W - 0.006, freezerH, doorT, 0.022, 3), face, colour, [0, freezerY, front - doorT / 2], [0, 0, 0], { win: 0.7 });
  b.add(rbox(W - 0.006, freshH, doorT, 0.022, 3), face, colour, [0, freshY, front - doorT / 2], [0, 0, 0], { win: 0.95 });
  b.add(cube(W - 0.04, gap, 0.01), "rubber", "#3b3936", [0, H - 0.004 - freezerH - gap / 2, front - doorT + 0.01], [0, 0, 0], { occlude: false });
  // Handles on standoffs, freezer handle low on its door, fresh-food handle high on its.
  const hx = W / 2 - 0.06;
  const handle = (y, len) => {
    b.add(rbox(0.03, len, 0.026, 0.012, 2), "chrome", "#c9c9c4", [hx, y, front + 0.04]);
    for (const k of [-1, 1]) b.add(cube(0.022, 0.03, 0.03), "chrome", "#b8b8b2", [hx, y + k * (len / 2 - 0.03), front + 0.015], [0, 0, 0], { occlude: false });
  };
  handle(freezerY - freezerH / 2 + 0.16, 0.24);
  handle(freshY + freshH / 2 - 0.3, 0.46);
  b.add(rbox(0.12, 0.028, 0.006, 0.004, 1), "plastic", "#5a5c5e", [-W / 2 + 0.12, freezerY + freezerH / 2 - 0.07, front + 0.003], [0, 0, 0], { occlude: false });
  // Doors taped shut for the curb, wrapping round the hinge side.
  if (r() < 0.7) {
    const tapeColour = r() < 0.5 ? "#9a9c99" : "#c9a46a";
    for (const y of [freezerY, freshY + freshH * 0.2]) {
      b.add(cube(0.2, 0.055, 0.004), "tape", tapeColour, [-W / 2 + 0.09, y, front + 0.002], [0, 0, (r() - 0.5) * 0.12], { occlude: false });
      b.add(cube(0.004, 0.055, 0.16), "tape", tapeColour, [-W / 2 - 0.002, y, front - 0.07], [0, 0, 0], { occlude: false });
    }
  }
  if (r() < 0.75) {
    const sx = r() < 0.5 ? -1 : 1;
    const high = r() < 0.6;
    b.dent([sx * W / 2, high ? H : 0.35 + r() * 0.4, front], 0.17 + r() * 0.06, 0.05);
  }
  b.info.tops.push({ x: 0, y: H, z: -doorT / 2, w: W - 0.08, d: D - 0.1 });
  b.info.lean = H;
  b.info.back = true;
  b.info.yaw = 0.3;
}

function dresser(b) {
  const r = b.rng;
  const W = 1.1 + r() * 0.14, H = 0.94 + r() * 0.08, D = 0.48;
  const painted = r() < 0.35;
  const colour = painted ? pick(r, PAINTED) : pick(r, WOODS);
  const trim = painted ? colour : new THREE.Color(colour).multiplyScalar(0.82).getStyle();
  const feetH = 0.07;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cylinder(0.03, 0.022, feetH, 8), "wood", trim, [sx * (W / 2 - 0.06), feetH / 2, sz * (D / 2 - 0.06)]);
  const carcassH = H - feetH - 0.035;
  b.add(rbox(W - 0.03, carcassH, D - 0.03, 0.01, 2), "wood", trim, [0, feetH + carcassH / 2, -0.005], [0, 0, 0], { win: 0.8 });
  b.add(rbox(W, 0.035, D, 0.012, 2), "wood", colour, [0, H - 0.0175, 0], [0, 0, 0], { win: 0.9 });
  const front = D / 2 - 0.02;
  const rows = r() < 0.5 ? [0.2, 0.27, 0.27] : [0.18, 0.2, 0.2, 0.2];
  const scale = (carcassH - 0.03) / rows.reduce((a, h) => a + h, 0);
  const knob = painted ? "#3a3632" : r() < 0.5 ? "#a99366" : "#2f2c29";
  const knobSurface = knob === "#a99366" ? "chrome" : "plastic";
  let y = H - 0.035 - 0.015;
  const pulled = r() < 0.35 ? 1 + Math.floor(r() * (rows.length - 1)) : -1;
  const missing = pulled < 0 && r() < 0.25 ? 1 + Math.floor(r() * (rows.length - 1)) : -1;
  for (const [ri, rowH] of rows.entries()) {
    const h = rowH * scale;
    const cy = y - h / 2;
    const drawers = ri === 0 ? 2 : 1;
    const dw = (W - 0.06) / drawers;
    for (let k = 0; k < drawers; k++) {
      const x = -W / 2 + 0.03 + dw * (k + 0.5);
      if (ri === missing) {
        b.add(cube(dw - 0.02, h - 0.02, 0.004), "plain", "#2a221c", [x, cy, front + 0.003], [0, 0, 0], { occlude: false });
        continue;
      }
      const out = ri === pulled ? 0.12 + r() * 0.12 : 0;
      b.add(rbox(dw - 0.012, h - 0.012, 0.024, 0.006, 1), "wood", colour, [x, cy, front + 0.012 + out], [0, 0, 0], { win: 0.5 });
      if (out) {
        for (const s of [-1, 1]) b.add(cube(0.012, h - 0.05, out + 0.02), "wood", trim, [x + s * (dw / 2 - 0.03), cy - 0.01, front + out / 2 - 0.005], [0, 0, 0], { occlude: false });
        b.add(cube(dw - 0.06, 0.008, out + 0.02), "wood", "#3a2e24", [x, cy - h / 2 + 0.03, front + out / 2 - 0.005], [0, 0, 0], { occlude: false });
      }
      for (const kx of drawers === 1 ? [-0.27, 0.27] : [0]) {
        b.add(ball(0.02, 8, 6), knobSurface, knob, [x + kx * dw, cy, front + 0.04 + out], [0, 0, 0], { occlude: false });
        b.add(cylinder(0.008, 0.008, 0.02, 6), knobSurface, knob, [x + kx * dw, cy, front + 0.026 + out], [Math.PI / 2, 0, 0], { occlude: false });
      }
    }
    y -= h;
  }
  b.info.tops.push({ x: 0, y: H, z: 0, w: W - 0.05, d: D - 0.05 });
  b.info.lean = H;
  b.info.back = true;
  b.info.yaw = 0.2;
}

function tv(b) {
  const r = b.rng;
  const W = 0.58 + r() * 0.06, H = 0.47 + r() * 0.05, D = 0.46;
  const woodCase = r() < 0.35;
  const colour = woodCase ? pick(r, WOODS) : pick(r, TV_CASES);
  const caseSurface = woodCase ? "wood" : "plastic";
  const caseD = 0.15;
  const lift = 0.012;
  const front = D / 2;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cube(0.04, lift + 0.004, 0.04), "rubber", "#232322", [sx * (W / 2 - 0.06), lift / 2, sz * (D / 2 - 0.08)], [0, 0, 0], { occlude: false });
  b.add(rbox(W, H, caseD, 0.03, 3), caseSurface, colour, [0, lift + H / 2, front - caseD / 2]);
  // The tube's bulk tapers back from the case, its bottom flat.
  const bulkL = D - caseD + 0.02;
  const bulk = rbox(W * 0.82, H * 0.88, bulkL, 0.05, 2);
  taper(bulk, 0.56);
  const bulkColour = woodCase ? "#3a3632" : colour;
  b.add(bulk, woodCase ? "plastic" : caseSurface, bulkColour, [0, lift + (H * 0.88) / 2, front - caseD - bulkL / 2 + 0.02]);
  b.add(cube(W * 0.3, 0.004, 0.14), "grille", "#3a3a38", [0, lift + H * 0.88 * 0.86 + 0.003, front - caseD - 0.1], [-0.18, 0, 0], { occlude: false });
  const sidePanel = r() < 0.5;
  const sw = W * (sidePanel ? 0.66 : 0.76), sh = H * (sidePanel ? 0.74 : 0.66);
  const sx = sidePanel ? -W * 0.1 : 0;
  const sy = lift + H / 2 + (sidePanel ? 0 : H * 0.07);
  b.add(rbox(sw + 0.05, sh + 0.05, 0.012, 0.02, 2), "plastic", "#262626", [sx, sy, front + 0.002], [0, 0, 0], { occlude: false });
  b.add(screen(sw, sh, 0.028), "glass", pick(r, ["#5b6662", "#555d60", "#5f665c"]), [sx, sy, front + 0.008], [0, 0, 0], { occlude: false });
  const metal = "#b9b9b3";
  if (sidePanel) {
    const px = W / 2 - W * 0.12;
    for (const y of [0.68, 0.46]) b.add(cylinder(0.026, 0.028, 0.03, 12), "plastic", "#2b2b2a", [px, lift + H * y, front + 0.014], [Math.PI / 2, 0, 0], { occlude: false });
    b.add(rbox(W * 0.13, H * 0.22, 0.008, 0.004, 1), "grille", "#4a4a48", [px, lift + H * 0.2, front + 0.004], [0, 0, 0], { occlude: false });
  } else {
    const py = lift + H * 0.12;
    b.add(rbox(W * 0.34, H * 0.08, 0.008, 0.004, 1), "grille", "#4a4a48", [-W * 0.2, py, front + 0.004], [0, 0, 0], { occlude: false });
    for (let k = 0; k < 4; k++) b.add(cube(0.03, 0.016, 0.012), "plastic", k === 0 ? metal : "#5a5a58", [W * 0.1 + k * 0.045, py, front + 0.006], [0, 0, 0], { occlude: false });
  }
  if (r() < 0.6) {
    const top = lift + H * 0.88;
    const z = front - caseD - 0.05;
    b.add(ball(0.05, 10, 6), "plastic", "#2b2b2a", [0, top, z], [0, 0, 0], { occlude: false });
    for (const s of [-1, 1]) {
      const len = 0.36 + r() * 0.08, a = s * (0.42 + r() * 0.2), tilt = -0.15 - r() * 0.2;
      const dir = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(tilt, 0, a));
      const mid = dir.clone().multiplyScalar(len / 2).add(new THREE.Vector3(0, top + 0.02, z));
      b.add(cylinder(0.0045, 0.006, len, 5), "chrome", metal, mid.toArray(), [tilt, 0, a], { occlude: false });
      b.add(ball(0.011, 6, 4), "chrome", metal, dir.clone().multiplyScalar(len).add(new THREE.Vector3(0, top + 0.02, z)).toArray(), [0, 0, 0], { occlude: false });
    }
  }
  b.info.small = true;
  b.info.yaw = 0.6;
}

// Pull the back of a box geometry in toward its axis, keeping its bottom flat, with normals bent to match.
function taper(geo, endScale) {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox;
  const len = max.z - min.z, hb = -min.y;
  const k = (1 - endScale) / len;
  const pos = geo.attributes.position.array, nor = geo.attributes.normal.array;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    const s = 1 - (max.z - z) * k;
    pos[i] = x * s;
    pos[i + 1] = -hb + (y + hb) * s;
    const nx = nor[i] / s, ny = nor[i + 1] / s;
    const nz = nor[i + 2] - (x * k * nor[i]) / s - ((y + hb) * k * nor[i + 1]) / s;
    const l = Math.hypot(nx, ny, nz) || 1;
    nor[i] = nx / l;
    nor[i + 1] = ny / l;
    nor[i + 2] = nz / l;
  }
}

// A box spring: a slab like the mattress but thinner and plainer, a flat fabric deck over a wooden frame, the black
// dust cover underneath, plastic guards on the corners, sometimes a torn side showing the frame.
function boxspring(b) {
  const r = b.rng;
  const W = 1.52, L = 2.0;
  const T = r() < 0.4 ? 0.13 + r() * 0.02 : 0.18 + r() * 0.04;
  const deck = pick(r, BOXSPRING_DECKS);
  const side = pick(r, BORDERS);
  const faces = ["ticking", "ticking", r() < 0.6 ? "stained" : "fabric", "cambric", "ticking", "ticking"];
  b.add(pillow(W, T, L, { n: 6, round: 16, puff: 14 }), faces, [side, side, deck, "#3a3a3c", side, side], [0, T / 2, 0], [0, 0, 0], { win: 0.85 });
  // Plastic guards over the top corners, the odd one lost.
  const guard = r() < 0.5 ? "#cfcdc6" : "#6a6c6b";
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      if (r() < 0.25) continue;
      b.add(rbox(0.075, 0.008, 0.075, 0.004, 1), "plastic", guard, [sx * (W / 2 - 0.07), T + 0.002, sz * (L / 2 - 0.07)], [0, Math.PI / 4, 0], { occlude: false });
    }
  }
  if (r() < 0.45) {
    const s = r() < 0.5 ? -1 : 1, z = (r() - 0.5) * 1.1;
    b.add(tear(T * 0.7, 0.26 + r() * 0.12, r), "wood", "#b89a72", [s * (W / 2 + 0.002), T * 0.5, z], [0, 0, -s * Math.PI / 2], { occlude: false });
  }
  b.info.tops.push({ x: 0, y: T, z: 0, w: W - 0.12, d: L - 0.12 });
  b.info.slab = true;
  b.info.yaw = 0.25;
  b.info.frontless = true;
}

// An office or student desk in laminate: a drawer pedestal on one side (or both), a modesty panel at the back, a
// pencil drawer over the knee hole; or a plain table desk on four legs. Edge banding peels off the top.
function desk(b) {
  const r = b.rng;
  const style = r() < 0.55 ? "pedestal" : r() < 0.55 ? "double" : "table";
  const W = style === "double" ? 1.42 + r() * 0.1 : 1.15 + r() * 0.17, D = 0.6 + r() * 0.08, H = 0.74 + r() * 0.03;
  const colour = pick(r, DESKS);
  const carcass = new THREE.Color(colour).multiplyScalar(0.88).getStyle();
  const topT = 0.03, front = D / 2 - 0.025;
  b.add(rbox(W, topT, D, 0.006, 1), "wood", colour, [0, H - topT / 2, 0], [0, 0, 0], { win: 0.9 });
  const pullBar = r() < 0.6;
  const pullColour = pullBar ? pick(r, ["#b8b8b2", "#2f2c29", "#a99366"]) : "#2f2c29";
  const pull = (x, y, out) => {
    if (pullBar) {
      b.add(cylinder(0.007, 0.007, 0.1, 6), "chrome", pullColour, [x, y, front + 0.045 + out], [0, 0, Math.PI / 2], { occlude: false });
      for (const k of [-1, 1]) b.add(cylinder(0.005, 0.005, 0.025, 5), "chrome", pullColour, [x + k * 0.045, y, front + 0.032 + out], [Math.PI / 2, 0, 0], { occlude: false });
    } else {
      b.add(ball(0.017, 8, 6), "plastic", pullColour, [x, y, front + 0.04 + out], [0, 0, 0], { occlude: false });
    }
  };
  const drawers = (cx, w, h0, h1, rows, pulled) => {
    let y = h1;
    for (const [i, share] of rows.entries()) {
      const h = (h1 - h0) * share;
      const out = i === pulled ? 0.08 + r() * 0.1 : 0;
      b.add(rbox(w - 0.012, h - 0.01, 0.02, 0.004, 1), "wood", colour, [cx, y - h / 2, front + 0.01 + out], [0, 0, 0], { win: 0.4 });
      if (out) {
        for (const s of [-1, 1]) b.add(cube(0.012, h - 0.04, out + 0.02), "wood", carcass, [cx + s * (w / 2 - 0.03), y - h / 2 - 0.008, front + out / 2 - 0.005], [0, 0, 0], { occlude: false });
        b.add(cube(w - 0.06, 0.008, out + 0.02), "wood", "#3a2e24", [cx, y - h + 0.02, front + out / 2 - 0.005], [0, 0, 0], { occlude: false });
      }
      pull(cx, y - Math.min(h / 2, 0.06), out);
      y -= h;
    }
  };
  const pedW = 0.4 + r() * 0.04;
  const plinth = 0.06;
  const pedestal = (s, pulled) => {
    const cx = s * (W / 2 - pedW / 2 - 0.01);
    b.add(rbox(pedW, H - topT - 0.005, D - 0.04, 0.006, 1), "wood", carcass, [cx, (H - topT) / 2, -0.01], [0, 0, 0], { win: 0.7 });
    b.add(cube(pedW - 0.04, plinth - 0.01, 0.01), "plain", "#2f2a26", [cx, plinth / 2, front - 0.01], [0, 0, 0], { occlude: false });
    drawers(cx, pedW - 0.02, plinth, H - topT - 0.01, r() < 0.5 ? [0.27, 0.27, 0.46] : [0.36, 0.64], pulled);
  };
  if (style === "table") {
    const legW = 0.045;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(rbox(legW, H - topT, legW, 0.006, 1), "wood", carcass, [sx * (W / 2 - 0.05), (H - topT) / 2, sz * (D / 2 - 0.05)]);
    b.add(rbox(W - 0.12, 0.09, D - 0.12, 0.006, 1), "wood", carcass, [0, H - topT - 0.045, 0], [0, 0, 0], { win: 0.8 });
    const dw = (W - 0.2) / 2;
    for (const k of [-1, 1]) {
      b.add(rbox(dw - 0.02, 0.07, 0.02, 0.004, 1), "wood", colour, [k * (dw / 2 + 0.01), H - topT - 0.045, D / 2 - 0.05], [0, 0, 0], { win: 0.4 });
      b.add(ball(0.015, 8, 6), "plastic", pullColour, [k * (dw / 2 + 0.01), H - topT - 0.045, D / 2 - 0.025], [0, 0, 0], { occlude: false });
    }
  } else {
    const side = r() < 0.5 ? -1 : 1;
    const pulled = r() < 0.4 ? Math.floor(r() * 2) : -1;
    pedestal(side, pulled);
    if (style === "double") pedestal(-side, -1);
    else b.add(rbox(0.025, H - topT, D - 0.04, 0.004, 1), "wood", carcass, [-side * (W / 2 - 0.0225), (H - topT) / 2, -0.01], [0, 0, 0], { win: 0.7 });
    const knee = W - pedW * (style === "double" ? 2 : 1) - (style === "double" ? 0.02 : 0.06);
    const kneeX = style === "double" ? 0 : -side * (pedW / 2 - 0.02);
    b.add(cube(knee, H * 0.5, 0.016), "wood", carcass, [kneeX, H - topT - H * 0.25, -D / 2 + 0.06], [0, 0, 0], { win: 0.8 });
    if (r() < 0.65) {
      b.add(rbox(knee - 0.1, 0.06, 0.02, 0.004, 1), "wood", colour, [kneeX, H - topT - 0.035, front + 0.01], [0, 0, 0], { win: 0.4 });
      b.add(cube(knee - 0.08, 0.008, D - 0.12), "wood", carcass, [kneeX, H - topT - 0.07, 0], [0, 0, 0], { occlude: false });
      pull(kneeX, H - topT - 0.035, 0);
    }
  }
  // Edge banding peeling off the front of the top, the particleboard under it showing.
  if (r() < 0.6) {
    const len = 0.22 + r() * 0.25, x = (r() - 0.5) * (W - len - 0.1);
    b.add(cube(len, topT - 0.004, 0.003), "foam", "#b59a72", [x, H - topT / 2, D / 2 + 0.0005], [0, 0, 0], { occlude: false });
    const hang = 0.15 + r() * 0.2, curl = len * 0.45;
    b.add(cube(curl, topT - 0.006, 0.0015), "wood", colour, [x + len / 2 - curl / 2 * Math.cos(hang), H - topT / 2 - (curl / 2) * Math.sin(hang), D / 2 + 0.006], [0, -0.25, hang], { occlude: false });
  }
  if (r() < 0.5) b.add(cylinder(0.03, 0.03, 0.004, 12), "plastic", "#2a2a29", [(r() < 0.5 ? -1 : 1) * (W / 2 - 0.12), H + 0.001, -D / 2 + 0.1], [0, 0, 0], { occlude: false });
  if (r() < 0.6) b.dent([(r() < 0.5 ? -1 : 1) * W / 2, H, D / 2], 0.07 + r() * 0.04, 0.025);
  b.info.tops.push({ x: 0, y: H, z: 0, w: W - 0.05, d: D - 0.05 });
  b.info.lean = H;
  b.info.yaw = 0.2;
}

// A laminate bookcase, tall or short: sides, top and kick rail, a hardboard back, shelves on pins, one sometimes
// gone or slipped off a pin and lying askew.
function bookshelf(b) {
  const r = b.rng;
  const tall = r() < 0.6;
  const W = 0.76 + r() * 0.14, H = tall ? 1.76 + r() * 0.08 : 1.02 + r() * 0.06, D = 0.29 + r() * 0.04;
  const colour = pick(r, DESKS);
  const t = 0.018;
  for (const s of [-1, 1]) b.add(rbox(t, H, D, 0.003, 1), "wood", colour, [s * (W / 2 - t / 2), H / 2, 0], [0, 0, 0], { win: 0.8 });
  b.add(rbox(W, t, D, 0.003, 1), "wood", colour, [0, H - t / 2, 0], [0, 0, 0], { win: 0.8 });
  const kick = 0.06;
  b.add(cube(W - 2 * t, kick, t), "wood", colour, [0, kick / 2, D / 2 - t / 2 - 0.01], [0, 0, 0], { win: 0.6 });
  b.add(cube(W - 2 * t, t, D - 0.02), "wood", colour, [0, kick + t / 2, 0.005], [0, 0, 0], { win: 0.8 });
  b.add(cube(W - 0.01, H - 0.01, 0.004), "plain", r() < 0.6 ? "#6a5a48" : new THREE.Color(colour).multiplyScalar(0.62).getStyle(), [0, H / 2, -D / 2 + 0.002]);
  const shelves = tall ? 4 : 2;
  const gap = (H - kick - 2 * t) / (shelves + 1);
  const missing = r() < 0.35 ? Math.floor(r() * shelves) : -1;
  const slipped = r() < 0.4 ? Math.floor(r() * shelves) : -1;
  for (let i = 0; i < shelves; i++) {
    const y = kick + t + gap * (i + 1);
    if (i === missing) {
      for (const s of [-1, 1]) for (const z of [-D / 4, D / 4]) b.add(cylinder(0.003, 0.003, 0.012, 5), "chrome", "#b8b8b2", [s * (W / 2 - t - 0.006), y - t / 2 - 0.002, z], [0, 0, Math.PI / 2], { occlude: false });
      continue;
    }
    if (i === slipped) {
      const drop = Math.min(gap - 0.03, 0.14), span = W - 2 * t - 0.004;
      const a = Math.atan2(drop, span);
      b.add(cube(Math.hypot(span, drop) - t * Math.sin(a) - 0.004, t, D - 0.03), "wood", colour, [0, y - drop / 2, 0.01], [0, 0, (r() < 0.5 ? -1 : 1) * a], { win: 0.5 });
      continue;
    }
    b.add(cube(W - 2 * t - 0.004, t, D - 0.03), "wood", colour, [0, y, 0.01], [0, 0, (r() - 0.5) * 0.01], { win: 0.5 });
  }
  if (r() < 0.6) {
    const s = r() < 0.5 ? -1 : 1, len = 0.3 + r() * 0.4;
    b.add(cube(0.0025, len, t * 0.9), "foam", "#b59a72", [s * (W / 2 - t / 2), 0.15 + r() * (H - len - 0.3) + len / 2, D / 2 + 0.0008], [0, 0, 0], { occlude: false });
  }
  if (r() < 0.6) b.dent([(r() < 0.5 ? -1 : 1) * W / 2, r() < 0.5 ? 0 : H, D / 2], 0.08, 0.02);
  b.info.tops.push({ x: 0, y: H, z: 0, w: W - 0.04, d: D - 0.04 });
  b.info.lean = H;
  b.info.back = true;
  b.info.yaw = 0.2;
}

// The washer and the dryer share a cabinet: white enamel gone yellow, scuffed and dented, rust at the feet, a
// control console along the back of the top printed with dials and buttons, knobs on the printed rings.
function laundryCabinet(b, { W, D, strip }) {
  const r = b.rng;
  const colour = new THREE.Color(pick(r, APPLIANCES)).lerp(new THREE.Color("#d2b98a"), 0.1 + r() * 0.4).getStyle();
  const lift = 0.014, Hc = 0.9 + r() * 0.02;
  const front = D / 2 - 0.02;
  b.add(rbox(W, Hc - lift, D - 0.02, 0.022, 3), "enamel", colour, [0, lift + (Hc - lift) / 2, -0.01], [0, 0, 0], { win: 0.9 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(cylinder(0.022, 0.022, lift + 0.01, 8), "rubber", "#2a2a29", [sx * (W / 2 - 0.05), (lift + 0.01) / 2, sz * (D / 2 - 0.07)], [0, 0, 0], { occlude: false });
  b.add(cube(W - 0.08, 0.055, 0.008), "plastic", "#6d6a64", [0, lift + 0.035, front + 0.002], [0, 0, 0], { occlude: false });
  const ch = 0.15 + r() * 0.03, cd = 0.12, tilt = -0.2;
  const consoleColour = r() < 0.5 ? colour : pick(r, ["#cfcdc6", "#d9d3c2", "#bfbdb7"]);
  const cz = -D / 2 + cd / 2 + 0.005, cy = Hc + ch / 2 - 0.01;
  b.add(rbox(W, ch, cd, 0.02, 2), "plastic", consoleColour, [0, cy, cz], [tilt, 0, 0]);
  // The printed fascia on the console's tilted front, and its knobs, placed in the console's own frame.
  const frame = new THREE.Matrix4().makeRotationX(tilt).setPosition(0, cy, cz);
  const onFace = (u, v, out) => new THREE.Vector3(-W / 2 + 0.04 + (u / CONSOLE_STRIPS) * (W - 0.08), ch / 2 - 0.025 - v * (ch - 0.05), cd / 2 + out).applyMatrix4(frame).toArray();
  const fascia = cube(W - 0.08, ch - 0.05, 0.003);
  const uv = fascia.attributes.uv.array;
  for (let i = 1; i < uv.length; i += 2) uv[i] = 1 - (strip + 1 - uv[i]) / CONSOLE_STRIPS;
  b.add(fascia, "console", pick(r, ["#e4e1d8", "#d9d6cc", "#cfccc2"]), onFace(2.5, 0.5, 0.0015), [tilt, 0, 0], { occlude: false });
  const knob = pick(r, ["#d8d6d0", "#3a3836", "#b9b9b3"]);
  for (const [u, v, rad] of CONSOLES[strip].dials) {
    const k = rad * (ch - 0.05) * 0.85;
    b.add(cylinder(k, k * 1.08, 0.026, 14), "plastic", knob, onFace(u, v, 0.013), [tilt + Math.PI / 2, 0, 0], { occlude: false });
    b.add(cube(0.006, k * 1.2, 0.006), "plastic", knob === "#3a3836" ? "#b9b9b3" : "#3a3836", onFace(u, v, 0.027), [tilt, 0, (r() - 0.5) * 4], { occlude: false });
  }
  for (const [u, v] of CONSOLES[strip].keys) if (r() < 0.85) b.add(rbox(0.04, 0.022, 0.01, 0.003, 1), "plastic", knob, onFace(u, v, 0.005), [tilt, 0, 0], { occlude: false });
  // Back: the power cord hanging to the ground.
  b.add(cylinder(0.006, 0.006, Hc * 0.6, 5), "rubber", "#232322", [W / 2 - 0.1, Hc * 0.3, -D / 2 - 0.012], [0.03, 0, 0], { occlude: false });
  if (r() < 0.8) {
    const sx = r() < 0.5 ? -1 : 1;
    b.dent([sx * W / 2, r() < 0.5 ? Hc : 0.2 + r() * 0.5, front], 0.14 + r() * 0.06, 0.035);
  }
  return { colour, Hc, front, consoleTop: Hc + ch - 0.01, consoleFront: -D / 2 + cd + 0.01 };
}

// A top-loading washer: the lid over the tub and a cycle dial, the drain hose hooked over the back. The lid is
// sometimes propped open on its hinge, the tub and agitator showing.
function washer(b) {
  const r = b.rng;
  const W = 0.686, D = 0.64;
  const { colour, Hc, front, consoleTop, consoleFront } = laundryCabinet(b, { W, D, strip: 0 });
  const lidD = front - consoleFront - 0.04, lidZ = front - 0.02 - lidD / 2;
  const open = r() < 0.3;
  b.add(cube(W - 0.06, 0.004, lidD + 0.012), "rubber", "#4a4844", [0, Hc + 0.001, lidZ], [0, 0, 0], { occlude: false });
  if (open) {
    b.add(cylinder(0.25, 0.25, 0.004, 24), "plastic", "#2e2e2d", [0, Hc + 0.003, lidZ], [0, 0, 0], { occlude: false });
    b.add(cylinder(0.215, 0.215, 0.004, 24), "chrome", "#8f908c", [0, Hc + 0.005, lidZ], [0, 0, 0], { occlude: false });
    b.add(cylinder(0.04, 0.06, 0.14, 12), "plastic", pick(r, ["#e7e5df", "#cfcfc9", "#8a8c8e"]), [0, Hc - 0.03, lidZ], [0, 0, 0], { occlude: false });
    const phi = 1.42 + r() * 0.12;
    const hinge = new THREE.Vector3(0, Hc + 0.01, lidZ - lidD / 2);
    b.add(rbox(W - 0.07, 0.018, lidD, 0.01, 2), "enamel", colour, [0, hinge.y + Math.sin(phi) * lidD / 2, hinge.z + Math.cos(phi) * lidD / 2 - 0.01], [-phi, 0, 0], { win: 0.6, occlude: false });
  } else {
    b.add(rbox(W - 0.07, 0.018, lidD, 0.01, 2), "enamel", colour, [0, Hc + 0.009, lidZ], [0, 0, 0], { win: 0.6 });
    b.add(cube(0.16, 0.006, 0.03), "plastic", "#5a5853", [0, Hc + 0.016, lidZ + lidD / 2 - 0.02], [0, 0, 0], { occlude: false });
    if (r() < 0.4) {
      const tapeColour = r() < 0.5 ? "#9a9c99" : "#c9a46a";
      const x = (r() - 0.5) * 0.3;
      b.add(cube(0.05, 0.003, 0.14), "tape", tapeColour, [x, Hc + 0.019, lidZ + lidD / 2 - 0.06], [0, (r() - 0.5) * 0.3, 0], { occlude: false });
      b.add(cube(0.05, 0.12, 0.003), "tape", tapeColour, [x, Hc - 0.05, front + 0.002], [0, 0, 0], { occlude: false });
    }
    b.info.tops.push({ x: 0, y: Hc + 0.018, z: lidZ, w: W - 0.1, d: lidD - 0.02 });
  }
  // The drain hose hooked over the console's back, hanging down behind.
  const hx = -W / 2 + 0.14;
  const hook = flat(new THREE.TorusGeometry(0.024, 0.012, 6, 10, Math.PI));
  b.add(hook, "rubber", "#3c3c3a", [hx, consoleTop - 0.012, -D / 2 - 0.002], [0, Math.PI / 2, 0], { occlude: false });
  b.add(cylinder(0.012, 0.012, consoleTop - 0.3, 8), "rubber", "#3c3c3a", [hx, (consoleTop + 0.26) / 2, -D / 2 - 0.026], [0, 0, 0], { occlude: false });
  // A propped lid stands above the console, so nothing leans on an open washer.
  b.info.lean = open ? 0 : consoleTop;
  b.info.back = !open;
  b.info.pair = "laundry";
  b.info.yaw = 0.25;
}

// A front-loading dryer: a big round (or squarish) door, often with a smoked window, the lint trap in the top,
// a timer dial and a few buttons on the console, the vent collar at the back.
function dryer(b) {
  const r = b.rng;
  const W = 0.74, D = 0.64;
  const { colour, Hc, front, consoleTop, consoleFront } = laundryCabinet(b, { W, D, strip: 1 });
  const round = r() < 0.7;
  const doorY = 0.5 + r() * 0.04;
  const rim = r() < 0.5 ? "#3b3b3a" : "#b9b9b3";
  if (round) {
    const R = 0.2 + r() * 0.02;
    b.add(cylinder(R + 0.02, R + 0.02, 0.012, 28), "plastic", rim, [0, doorY, front + 0.006], [Math.PI / 2, 0, 0], { occlude: false });
    b.add(cylinder(R, R, 0.03, 28), "enamel", colour, [0, doorY, front + 0.02], [Math.PI / 2, 0, 0], { win: 0.5, occlude: false });
    if (r() < 0.7) {
      b.add(cylinder(R * 0.72, R * 0.72, 0.006, 24), "chrome", "#a9aaa6", [0, doorY, front + 0.036], [Math.PI / 2, 0, 0], { occlude: false });
      b.add(cylinder(R * 0.64, R * 0.64, 0.006, 24), "glass", "#4c5250", [0, doorY, front + 0.039], [Math.PI / 2, 0, 0], { occlude: false });
    }
    b.add(rbox(0.035, 0.1, 0.03, 0.01, 1), "plastic", rim, [R * 0.82, doorY, front + 0.05], [0, 0, 0], { occlude: false });
  } else {
    const dw = W - 0.16, dh = 0.44;
    b.add(rbox(dw + 0.02, dh + 0.02, 0.01, 0.06, 2), "plastic", rim, [0, doorY, front + 0.005], [0, 0, 0], { occlude: false });
    b.add(rbox(dw, dh, 0.03, 0.06, 3), "enamel", colour, [0, doorY, front + 0.02], [0, 0, 0], { win: 0.5, occlude: false });
    b.add(rbox(0.16, 0.03, 0.02, 0.01, 1), "plastic", rim, [0, doorY + dh / 2 - 0.05, front + 0.04], [0, 0, 0], { occlude: false });
  }
  b.add(cube(W - 0.06, 0.004, 0.004), "rubber", "#4a4844", [0, 0.17, front + 0.001], [0, 0, 0], { occlude: false });
  b.add(rbox(0.32, 0.006, 0.06, 0.003, 1), "grille", "#5a5853", [0, Hc + 0.002, (front + consoleFront) / 2 + 0.06], [0, 0, 0], { occlude: false });
  b.add(cylinder(0.052, 0.052, 0.05, 12), "chrome", "#b4b3ae", [-W / 2 + 0.2, 0.18, -D / 2 - 0.02], [Math.PI / 2, 0, 0], { occlude: false });
  b.info.tops.push({ x: 0, y: Hc, z: (front + consoleFront) / 2, w: W - 0.1, d: front - consoleFront - 0.04 });
  b.info.lean = consoleTop;
  b.info.back = true;
  b.info.pair = "laundry";
  b.info.yaw = 0.25;
}

const BUILDERS = { couch, mattress, fridge, armchair, dresser, tv, desk, washer, dryer, boxspring, bookshelf, recliner };

function buildItem(kind, seed) {
  const build = BUILDERS[kind];
  if (!build) throw new Error(`unknown junk kind "${kind}"`);
  const b = createBuilder(Math.imul(seed | 0, 31) + Object.keys(BUILDERS).indexOf(kind) * 7919);
  build(b);
  return b.build();
}

function meshOf(geometry) {
  const mesh = new THREE.Mesh(geometry, junkMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createJunkItem(kind, seed = 1) {
  const item = buildItem(kind, seed);
  const mesh = meshOf(item.geometry);
  mesh.name = `junk-${kind}`;
  mesh.userData = { kind, ...JUNK_KINDS[kind], size: item.size };
  return mesh;
}

// ---------------------------------------------------------------------------------------------------------------
// Piles. Everything on the kerb is bulky, so a heap is laid out on the ground as units: one item, or a washer and a
// dryer standing side by side. Tall units take the back of the footprint, the street side is +z. A slab (mattress,
// box spring) leans on the back of a tall unit, a flat-backed one first (dresser, bookcase, fridge, washer and
// dryer), a second slab leaning on the first; or the slabs lie flat, one on another. Small items (a TV) sit on a
// free top or tuck in on the ground. Ground rectangles never overlap. A layout that will not fit the footprint is
// laid again tidier (squarer to the street, slabs stood steeper, small items always up on tops, then a couch stood
// on end), and grows past the footprint only when even the tidiest will not fit.

// `edge` keeps ground rectangles back from the footprint's edge, room for what overhangs them. Small items go on
// tops up to stackMaxHeight; when the ground is full, one no taller than highItem may go up to highTop (a fridge).
const PILE = { width: 5, depth: 2.5, edge: 0.08, clearance: 0.02, tries: 400, stackChance: 0.75, stackMaxHeight: 1.15, highTop: 1.8, highItem: 0.65, flatChance: 0.25, slabsPerSupport: 2, support: 0.8 };
const TIDINESS = [1, 0.5, 0];

// A ground rectangle: centre, half extents, yaw.
const rectOf = (x, z, hw, hd, yaw) => ({ x, z, hw, hd, yaw });
const extent = (r) => {
  const c = Math.abs(Math.cos(r.yaw)), s = Math.abs(Math.sin(r.yaw));
  return [c * r.hw + s * r.hd, s * r.hw + c * r.hd];
};
function overlaps(a, b, gap) {
  const axes = [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2];
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const t of axes) {
    const ax = Math.cos(t), az = -Math.sin(t);
    const project = (r) => r.hw * Math.abs(Math.cos(r.yaw) * ax - Math.sin(r.yaw) * az) + r.hd * Math.abs(Math.sin(r.yaw) * ax + Math.cos(r.yaw) * az);
    if (Math.abs(dx * ax + dz * az) > project(a) + project(b) + gap) return false;
  }
  return true;
}
function gapBetween(a, b) {
  const [ax, az] = extent(a), [bx, bz] = extent(b);
  return Math.hypot(Math.max(0, Math.abs(a.x - b.x) - ax - bx), Math.max(0, Math.abs(a.z - b.z) - az - bz));
}

// A ground unit: members placed in the unit's frame (x, y, z, each item's footprint centred on its point; `pose`
// stands an item another way up, `size` is then its box as it stands), the box around them, and the slabs leaning
// on its back. `lean` is the height a slab can lean on, `back` whether the whole back is flat enough to take one,
// `yaw` how far it may turn from the street.
function unitOf(members) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, h = 0;
  for (const { item, x, y, z, yaw = 0, size = item.size } of members) {
    const [ex, ez] = extent({ hw: size[0] / 2, hd: size[2] / 2, yaw });
    x0 = Math.min(x0, x - ex);
    x1 = Math.max(x1, x + ex);
    z0 = Math.min(z0, z - ez);
    z1 = Math.max(z1, z + ez);
    h = Math.max(h, y + size[1]);
  }
  for (const m of members) {
    m.x -= (x0 + x1) / 2;
    m.z -= (z0 + z1) / 2;
  }
  const items = members.map((m) => m.item);
  return {
    members,
    size: [x1 - x0, h, z1 - z0],
    lean: members.some((m) => !m.item.lean || m.pose) ? 0 : Math.max(...items.map((it) => it.lean)),
    back: items.every((it) => it.back),
    yaw: Math.min(...items.map((it) => it.yaw)),
    small: items.every((it) => it.small),
    slabs: [],
  };
}
const single = (item) => unitOf([{ item, x: 0, y: 0, z: 0 }]);

// A couch stood on one arm, seat to the street: how movers stand one when the kerb is short of room.
function onEnd(item, rng) {
  const [L, H, D] = item.size, k = rng() < 0.5 ? -1 : 1;
  const pose = new THREE.Matrix4().makeRotationZ((k * Math.PI) / 2).setPosition((k * H) / 2, L / 2, 0);
  return unitOf([{ item, x: 0, y: 0, z: 0, pose, size: [H, L, D] }]);
}

// A washer and a dryer side by side, backs flush, either way round.
function pairOf(a, b, rng) {
  const [left, right] = rng() < 0.5 ? [a, b] : [b, a];
  const d = Math.max(left.size[2], right.size[2]), gap = 0.03;
  const half = (left.size[0] + right.size[0] + gap) / 2;
  return unitOf([
    { item: left, x: -half + left.size[0] / 2, y: 0, z: (left.size[2] - d) / 2 },
    { item: right, x: half - right.size[0] / 2, y: 0, z: (right.size[2] - d) / 2 },
  ]);
}

// Slabs lying flat, the first on the ground and each on the one below, a little askew.
function flatStack(slabs, rng) {
  let y = 0;
  return unitOf(slabs.map((item) => {
    const m = { item, x: (rng() - 0.5) * 0.08, y, z: (rng() - 0.5) * 0.08, yaw: (rng() - 0.5) * 0.12 };
    y += item.size[1];
    return m;
  }));
}

function groundUnits(items, half, tidy, rng, upend) {
  const big = items.filter((it) => !it.slab && !it.small);
  const units = [];
  const paired = new Set();
  for (const item of big) {
    if (paired.has(item)) continue;
    const mate = item.pair && big.find((o) => !paired.has(o) && o !== item && o.pair === item.pair && o.kind !== item.kind);
    if (mate) {
      paired.add(item).add(mate);
      units.push(pairOf(item, mate, rng));
    } else units.push(upend && item.upend ? onEnd(item, rng) : single(item));
  }
  // The thinner slab, a box spring as a rule, goes under the other or against the support first.
  const slabs = items.filter((it) => it.slab).sort((a, b) => a.size[1] - b.size[1]);
  const room = 2 * (half.d - PILE.edge);
  const flat = [];
  if (tidy === 1 && slabs.length && slabs[0].size[2] + 0.05 <= room && rng() < PILE.flatChance) flat.push(...slabs);
  else {
    // Flat backs first; once tidying, the shallowest of them takes every slab it can, to save the ground.
    const supports = units.filter((u) => u.lean >= PILE.support).map((u) => ({ u, k: rng() })).sort((a, b) => b.u.back - a.u.back || (tidy < 1 ? a.u.size[2] - b.u.size[2] : a.k - b.k)).map(({ u }) => u);
    for (const slab of slabs) {
      const free = supports.filter((u) => !u.slabs.length);
      const shared = supports.filter((u) => u.slabs.length && u.slabs.length < PILE.slabsPerSupport);
      const support = (free.length && (!shared.length || (tidy === 1 && rng() < 0.5)) ? free : shared)[0];
      if (support) support.slabs.push(slab);
      else flat.push(slab);
    }
  }
  if (flat.length) units.push(flatStack(flat, rng));
  units.push(...items.filter((it) => it.small).map(single));
  // How far behind its unit each slab stands: the first leans on the unit's top edge (or on the unit's back
  // when the slab is the shorter), each next one on the slab before it.
  for (const u of units) {
    if (!u.slabs.length) continue;
    u.angle = 0.13 + 0.11 * tidy + rng() * 0.08;
    const c = Math.cos(u.angle), s = Math.sin(u.angle);
    let z = 0.012 + Math.min(u.lean * Math.tan(u.angle), u.slabs[0].size[2] * s);
    let rear = 0;
    u.feet = u.slabs.map(({ size: [, thickness] }) => {
      const at = z;
      rear = z + thickness * c;
      z += (thickness + 0.02) / c;
      return at;
    });
    u.reach = rear + 0.03;
  }
  // Those holding slabs and the biggest go down first, so they get the back with room behind.
  const area = (u) => Math.max(u.size[0], u.slabs.length ? 2 + 0.2 * tidy : 0) * (u.size[2] + (u.reach ?? 0));
  return units.sort((a, b) => area(b) - area(a));
}

// One attempt at a layout at the given tidiness: the placements, or null when something would not fit the
// footprint and `grow` is off.
function arrange(items, half, tidy, rng, { grow = false, upend = false } = {}) {
  const ground = [];
  const surfaces = [];
  const placements = [];
  // A pile that has to grow spreads along the kerb before it pushes out across the sidewalk.
  const fits = (r, g) => {
    const [ex, ez] = extent(r);
    return Math.abs(r.x) + ex <= half.w - PILE.edge + g && Math.abs(r.z) + ez <= half.d - PILE.edge + g / 3;
  };
  const clear = (r) => !ground.some((g) => overlaps(r, g, PILE.clearance));

  const placeOnGround = (unit, cost, maxGrow) => {
    const back = unit.reach ?? 0;
    const hw = Math.max(unit.size[0] / 2, unit.slabs.length ? Math.max(...unit.slabs.map((s) => s.size[0])) / 2 + 0.1 * tidy + 0.01 : 0);
    const hd = unit.size[2] / 2 + back / 2;
    const turn = unit.yaw * tidy;
    for (let g = 0; g <= maxGrow; g += 0.25) {
      let best = null;
      // Once tidying, the corners square against the footprint's edges and the units already down are tried too.
      const corners = [];
      if (tidy < 1) {
        const xs = [-1, 1].map((k) => k * (half.w - PILE.edge + g - hw));
        const zs = [-1, 1].map((k) => k * (half.d - PILE.edge + g / 3 - hd));
        for (const o of ground) {
          const [ox, oz] = extent(o);
          xs.push(o.x - ox - hw - PILE.clearance - 0.01, o.x + ox + hw + PILE.clearance + 0.01);
          zs.push(o.z - oz - hd - PILE.clearance - 0.01, o.z + oz + hd + PILE.clearance + 0.01);
        }
        for (const x of xs) for (const z of zs) corners.push([x, z]);
      }
      for (let t = 0; t < PILE.tries + corners.length; t++) {
        let yaw = (rng() - 0.5) * 2 * turn;
        let x = (rng() * 2 - 1) * (half.w + g);
        let z = (rng() * 2 - 1) * (half.d + g / 3);
        if (t >= PILE.tries) [x, z, yaw] = [...corners[t - PILE.tries], 0];
        // Most candidates butt up against a side of something already down, so the heap packs tight.
        else if (ground.length && t % 4) {
          const o = ground[Math.floor(rng() * ground.length)];
          const side = Math.floor(rng() * 4);
          const across = side < 2 ? o.hw + hw : o.hd + hd;
          const slide = (rng() * 2 - 1) * (side < 2 ? o.hd : o.hw);
          const [u, v] = side < 2 ? [(side ? -1 : 1) * (across + 0.03), slide] : [slide, (side === 2 ? -1 : 1) * (across + 0.03)];
          x = o.x + u * Math.cos(o.yaw) + v * Math.sin(o.yaw);
          z = o.z - u * Math.sin(o.yaw) + v * Math.cos(o.yaw);
          // Square up to its neighbour's edges, but never turn away from the street to do it.
          const square = o.yaw - Math.round((o.yaw - yaw) / (Math.PI / 2)) * (Math.PI / 2);
          if (Math.abs(square) <= turn + 0.15) yaw = square + (rng() - 0.5) * 0.12 * tidy;
        }
        const r = rectOf(x, z, hw, hd, yaw);
        // The rectangle covers the room leaning slabs need behind the unit; the unit stands at its front.
        const off = new THREE.Vector2(0, back / 2).rotateAround(new THREE.Vector2(), -yaw);
        r.cx = x + off.x;
        r.cz = z + off.y;
        if (!fits(r, g) || !clear(r)) continue;
        const near = ground.length ? Math.min(...ground.map((o) => gapBetween(r, o))) : 0;
        const score = cost(r, near, unit) + rng() * 0.05;
        if (!best || score < best.score) best = { r, score };
      }
      if (best) return best.r;
    }
    return null;
  };

  const place = (item, matrix, host, open = true) => {
    placements.push({ item, matrix });
    if (!open) return;
    const yaw = Math.atan2(matrix.elements[8], matrix.elements[10]);
    for (const t of item.tops) {
      const c = new THREE.Vector3(t.x, t.y, t.z).applyMatrix4(matrix);
      surfaces.push({ x: c.x, y: c.y, z: c.z, yaw, hw: t.w / 2, hd: t.d / 2, host, used: false });
    }
  };
  const groundMatrix = (r) => new THREE.Matrix4().makeRotationY(r.yaw).setPosition(r.cx ?? r.x, 0, r.cz ?? r.z);

  // A slab's lean is worked out with its length along z, as it was built, before it turned to lie along x: its
  // width (size z) stands up, its thickness (size y) faces the unit.
  const placeLeaning = (unit, unitMatrix) => {
    const c = Math.cos(unit.angle), s = Math.sin(unit.angle);
    const zb = -unit.size[2] / 2;
    for (const [k, slab] of unit.slabs.entries()) {
      const [, thickness, width] = slab.size;
      const z0 = zb - unit.feet[k];
      const lean = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, c, s), new THREE.Vector3(0, -s, c), new THREE.Vector3(1, 0, 0));
      lean.setPosition((rng() - 0.5) * 0.2 * tidy, (width / 2) * c + thickness * s, z0 + (width / 2) * s - thickness * c);
      if (slab.turned) lean.multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2));
      placements.push({ item: slab, matrix: unitMatrix.clone().multiply(lean) });
    }
  };

  // Tall units want the back; everything wants the middle and its neighbours close.
  // Fully tidied, the units fill in from one end of the kerb, which wastes the least ground.
  const from = rng() < 0.5 ? -1 : 1;
  const heap = (r, near, unit) => (0.8 + 0.5 * Math.min(unit.size[1], 1.8)) * (r.z + half.d) + 0.45 * (tidy ? Math.abs(r.x) : half.w - from * r.x) + 1.5 * near;
  const units = groundUnits(items, half, tidy, rng, upend);
  for (const unit of units.filter((u) => !u.small)) {
    const r = placeOnGround(unit, heap, grow ? 3 : 0);
    if (!r) return null;
    ground.push(r);
    const matrix = groundMatrix(r);
    // A top under a leaning slab is no place for anything; in a flat stack only the top slab is open.
    const top = Math.max(...unit.members.map((m) => m.y));
    for (const m of unit.members) {
      const at = new THREE.Matrix4().makeRotationY(m.yaw ?? 0).setPosition(m.x, m.y, m.z);
      if (m.pose) at.multiply(m.pose);
      place(m.item, matrix.clone().multiply(at), r, !unit.slabs.length && !m.pose && m.y === top);
    }
    if (unit.slabs.length) placeLeaning(unit, matrix);
  }

  // An item on a top may overhang its sides a little and its front (the street side) a little more, never its
  // back, where a console or a seat back stands, and never over the ground something else stands on.
  const stack = (item, maxHeight = PILE.stackMaxHeight) => {
    const turn = (rng() - 0.5) * 0.3 * tidy;
    const c = Math.cos(turn), sn = Math.abs(Math.sin(turn));
    const ex = (c * item.size[0] + sn * item.size[2]) / 2, ez = (sn * item.size[0] + c * item.size[2]) / 2;
    const open = surfaces.filter((s) => !s.used && s.y <= maxHeight && ex <= s.hw + 0.08 && ez <= s.hd + 0.12);
    const axis = new THREE.Vector3(0, 1, 0);
    let s, at, end;
    while (open.length) {
      s = open.splice(Math.floor(rng() * open.length), 1)[0];
      // The item takes one end of the top; what is left of it stays free for the next.
      end = rng() < 0.5 ? -1 : 1;
      const ox = end * Math.max(0, s.hw - ex);
      const oz = ez > s.hd ? ez - s.hd : (s.hd - ez) * (rng() * 2 - 1);
      at = new THREE.Vector3(ox, 0, oz).applyAxisAngle(axis, s.yaw).add(new THREE.Vector3(s.x, s.y, s.z));
      const r = rectOf(at.x, at.z, item.size[0] / 2, item.size[2] / 2, s.yaw + turn);
      if (fits(r, grow ? 3 : PILE.edge) && !ground.some((g) => g !== s.host && overlaps(r, g, 0.01))) break;
      at = null;
    }
    if (!at) return false;
    placements.push({ item, matrix: new THREE.Matrix4().makeRotationY(s.yaw + turn).setPosition(at) });
    const taken = 2 * ex + 0.08;
    const shift = new THREE.Vector3((-end * taken) / 2, 0, 0).applyAxisAngle(axis, s.yaw);
    s.hw -= taken / 2;
    s.x += shift.x;
    s.z += shift.z;
    s.used = s.hw < 0.2;
    return true;
  };
  const tuck = (r, near) => 0.5 * (r.z + half.d) + 0.3 * Math.abs(r.x) + 2.5 * near;
  // Small items stack by chance (always, once tidying), or when the ground inside the footprint is full; one goes
  // past the footprint only when nothing else will take it.
  for (const unit of units.filter((u) => u.small)) {
    const item = unit.members[0].item;
    if ((tidy < 1 || rng() < PILE.stackChance) && stack(item)) continue;
    let r = placeOnGround(unit, tuck, 0);
    if (!r && stack(item, item.size[1] <= PILE.highItem ? PILE.highTop : PILE.stackMaxHeight)) continue;
    r ??= grow ? placeOnGround(unit, tuck, 3) : null;
    if (!r) {
      if (grow) continue;
      return null;
    }
    ground.push(r);
    place(item, groundMatrix(r), r);
  }
  return placements;
}

// The pieces of a pile, laid out but not merged: each its own geometry, kind and size, with the matrix that places it
// in the pile (centred on its footprint, standing on y = 0, the street side toward +z). footprint {width, depth}
// bounds the ground it may cover. createJunkPile merges the same layout into one mesh.
export function layJunkPile(kinds, seed = 1, footprint = {}) {
  const rng = random(Math.imul(seed | 0, 7919) + 104729);
  const items = kinds.map((kind, i) => ({ kind, ...buildItem(kind, Math.imul(seed | 0, 1009) + i * 97 + 1) }));
  const half = { w: (footprint.width ?? PILE.width) / 2, d: (footprint.depth ?? PILE.depth) / 2 };
  let placements = null;
  for (const tidy of TIDINESS) placements ??= arrange(items, half, tidy, rng);
  placements ??= arrange(items, half, 0, rng, { upend: true });
  placements ??= arrange(items, half, 0, rng, { upend: true, grow: true });

  // Centre the whole layout on its footprint, standing on the ground.
  const bounds = new THREE.Box3();
  const v = new THREE.Vector3();
  for (const { item, matrix } of placements) {
    const pos = item.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) bounds.expandByPoint(v.fromBufferAttribute(pos, i).applyMatrix4(matrix));
  }
  const shift = new THREE.Matrix4().makeTranslation(-(bounds.min.x + bounds.max.x) / 2, -bounds.min.y, -(bounds.min.z + bounds.max.z) / 2);
  const size = bounds.getSize(new THREE.Vector3());
  return {
    pieces: placements.map(({ item, matrix }) => ({ kind: item.kind, geometry: item.geometry, size: item.size, small: Boolean(item.small), matrix: shift.clone().multiply(matrix) })),
    footprint: { width: size.x, depth: size.z, height: size.y },
  };
}

export function createJunkPile(kinds, seed = 1, footprint) {
  const { pieces, footprint: size } = layJunkPile(kinds, seed, footprint);
  const geometry = mergeGeometries(pieces.map(({ geometry: g, matrix }) => g.clone().applyMatrix4(matrix)));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const mesh = meshOf(geometry);
  mesh.name = "junk-pile";
  mesh.userData = { kinds: pieces.map((p) => p.kind), footprint: size };
  return mesh;
}

// One piece of a laid-out pile as its own shadowed mesh, sharing the junk material.
export const junkPieceMesh = (piece) => {
  const mesh = meshOf(piece.geometry);
  mesh.name = `junk-${piece.kind}`;
  return mesh;
};
