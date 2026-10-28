// San Francisco's compass points as low-poly hero models, placed where they stand. The four the source data tags
// as landmarks (Transamerica Pyramid, Salesforce Tower, Ferry Building, Grace Cathedral) are rebuilt on their own
// footprints, which still carry the walls the truck bumps into. The rest stand outside the district or in a park.
import * as THREE from "three";
import { STYLES, toFrame } from "./look.js";
import { FLAT, look } from "./mesh-builder.js";

// Where each one stands, from public maps. `footprint` names a landmark-tagged building to rebuild.
export const LANDMARKS = {
  transamerica: { lat: 37.7952, lon: -122.40279, footprint: true },
  salesforce: { lat: 37.78972, lon: -122.39694, footprint: true },
  ferry: { lat: 37.79552, lon: -122.39343, footprint: true },
  grace: { lat: 37.79185, lon: -122.41336, footprint: true },
  fairmont: { lat: 37.79237, lon: -122.41027 },
  dewey: { lat: 37.78798, lon: -122.40752 },
  coit: { lat: 37.80237, lon: -122.40583 },
  bridgeWest: { lat: 37.7856, lon: -122.388 },
  bridgeEast: { lat: 37.8075, lon: -122.369 },
  yerbaBuena: { lat: 37.8105, lon: -122.364 },
  twinPeaks: { lat: 37.7544, lon: -122.4477 },
  sutro: { lat: 37.75523, lon: -122.45277 },
};

export const placeLandmarks = (frame) => Object.fromEntries(Object.entries(LANDMARKS).map(([k, v]) => [k, toFrame(frame, v.lat, v.lon)]));

const centroid = (ring) => {
  let x = 0;
  let z = 0;
  for (let k = 0; k < ring.length; k += 2) {
    x += ring[k];
    z += ring[k + 1];
  }
  return { x: (2 * x) / ring.length, z: (2 * z) / ring.length };
};

// The landmark-tagged building nearest each footprint landmark, and the plain building a restyle applies to.
export function matchFootprints(district) {
  const at = placeLandmarks(district.frame);
  const tagged = district.types.indexOf("landmark");
  const nearest = (p, accept) => {
    let best = { n: -1, d: Infinity };
    district.buildings.forEach((b, n) => {
      if (!accept(b)) return;
      const c = centroid(b.ring);
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d < best.d) best = { n, d };
    });
    return best;
  };
  const out = {};
  for (const [k, v] of Object.entries(LANDMARKS)) if (v.footprint) out[k] = nearest(at[k], (b) => b.type === tagged);
  out.fairmont = nearest(at.fairmont, (b) => b.height > 30);
  return out;
}

// A local frame on a footprint: origin at its centre on the ground, x along its long side.
function frameOf(ring, y) {
  const c = centroid(ring);
  let sxx = 0;
  let szz = 0;
  let sxz = 0;
  for (let k = 0; k < ring.length; k += 2) {
    const dx = ring[k] - c.x, dz = ring[k + 1] - c.z;
    sxx += dx * dx;
    szz += dz * dz;
    sxz += dx * dz;
  }
  const angle = 0.5 * Math.atan2(2 * sxz, sxx - szz);
  const f = { x: c.x, y, z: c.z, c: Math.cos(angle), s: Math.sin(angle) };
  let hx = 0;
  let hz = 0;
  for (let k = 0; k < ring.length; k += 2) {
    const [lx, lz] = toLocal(f, ring[k], ring[k + 1]);
    hx = Math.max(hx, Math.abs(lx));
    hz = Math.max(hz, Math.abs(lz));
  }
  return { ...f, hx, hz };
}
const toLocal = (f, x, z) => [(x - f.x) * f.c + (z - f.z) * f.s, -(x - f.x) * f.s + (z - f.z) * f.c];
const toWorld = (f, lx, ly, lz) => [f.x + lx * f.c - lz * f.s, f.y + ly, f.z + lx * f.s + lz * f.c];
const turned = (f, dx, dz, angle = 0) => {
  const [x, , z] = toWorld(f, dx, 0, dz);
  const c = Math.cos(angle), s = Math.sin(angle);
  return { ...f, x, z, c: f.c * c - f.s * s, s: f.s * c + f.c * s };
};

// Outlines in local x/z, counter-clockwise seen from above.
const rect = (hx, hz, ox = 0, oz = 0) => [[ox + hx, oz + hz], [ox + hx, oz - hz], [ox - hx, oz - hz], [ox - hx, oz + hz]];
const ngon = (r, n, phase = 0) => Array.from({ length: n }, (_, k) => [Math.cos(phase - (k / n) * Math.PI * 2) * r, Math.sin(phase - (k / n) * Math.PI * 2) * r]);
function roundedRect(hx, hz, r, seg = 4) {
  const out = [];
  for (const [cx, cz, a0] of [[hx - r, hz - r, Math.PI / 2], [hx - r, -hz + r, 0], [-hx + r, -hz + r, -Math.PI / 2], [-hx + r, hz - r, -Math.PI]])
    for (let k = 0; k <= seg; k++) {
      const a = a0 - (k / seg) * (Math.PI / 2);
      out.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  return out;
}

// Side walls between outlines of equal length stacked by height, each facing out from the frame's axis, with atlas
// uv: bays along the outline, floors up from `v0` metres. `cap` closes the top outline.
function loft(b, f, rings, l, { bay = 3, floor = 3.6, v0 = 0, cap = true, axis = [0, 0] } = {}) {
  for (let r = 0; r + 1 < rings.length; r++) {
    const lo = rings[r], hi = rings[r + 1];
    let ulo = 0;
    let uhi = 0;
    for (let i = 0; i < lo.pts.length; i++) {
      const j = (i + 1) % lo.pts.length;
      const dlo = Math.hypot(lo.pts[j][0] - lo.pts[i][0], lo.pts[j][1] - lo.pts[i][1]);
      const dhi = Math.hypot(hi.pts[j][0] - hi.pts[i][0], hi.pts[j][1] - hi.pts[i][1]);
      const p = [
        [...toWorld(f, lo.pts[i][0], lo.y, lo.pts[i][1]), ulo / bay, (lo.y - v0) / floor],
        [...toWorld(f, lo.pts[j][0], lo.y, lo.pts[j][1]), (ulo + dlo) / bay, (lo.y - v0) / floor],
        [...toWorld(f, hi.pts[j][0], hi.y, hi.pts[j][1]), (uhi + dhi) / bay, (hi.y - v0) / floor],
        [...toWorld(f, hi.pts[i][0], hi.y, hi.pts[i][1]), uhi / bay, (hi.y - v0) / floor],
      ];
      ulo += dlo;
      uhi += dhi;
      const n = faceNormal(p, toWorld(f, axis[0], (lo.y + hi.y) / 2, axis[1]));
      if (dlo + dhi > 1e-3) b.quad(dhi < 1e-4 ? [p[0], p[1], p[2]] : p, n, l);
    }
  }
  if (cap) {
    const top = rings.at(-1);
    const tris = THREE.ShapeUtils.triangulateShape(top.pts.map(([x, z]) => new THREE.Vector2(x, z)), []).flat();
    b.polygon(top.pts.map(([x, z]) => [...toWorld(f, x, top.y, z), 0, 0]), tris, [0, 1, 0], l);
  }
}
const outline = (y, pts) => ({ y, pts });

function faceNormal(p, inside) {
  const a = new THREE.Vector3(...p[1].slice(0, 3)).sub(new THREE.Vector3(...p[0].slice(0, 3)));
  const c = new THREE.Vector3(...p[p.length - 1].slice(0, 3)).sub(new THREE.Vector3(...p[0].slice(0, 3)));
  const n = new THREE.Vector3().crossVectors(a, c).normalize();
  const mid = new THREE.Vector3(...p[0].slice(0, 3)).add(new THREE.Vector3(...p[2].slice(0, 3))).multiplyScalar(0.5);
  if (n.dot(mid.sub(new THREE.Vector3(...inside))) < 0) n.negate();
  return n.toArray();
}

// A box on the frame, walls and lid.
const block = (b, f, hx, hz, y0, y1, l, opts = {}) =>
  loft(b, f, [outline(y0, rect(hx, hz, opts.ox ?? 0, opts.oz ?? 0)), outline(y1, rect(hx, hz, opts.ox ?? 0, opts.oz ?? 0))], l, { ...opts, axis: [opts.ox ?? 0, opts.oz ?? 0] });
// A pointed roof or spire over an outline.
const point = (b, f, pts, y0, y1, l, apex = [0, 0]) => loft(b, f, [outline(y0, pts), outline(y1, pts.map(() => apex))], l, { cap: false, axis: apex });

// A gable roof along local x over [-hx, hx], eaves at y0 and the ridge at y1.
function gable(b, f, hx, hz, y0, y1, l, ox = 0) {
  const P = (x, y, z) => [...toWorld(f, ox + x, y, z), 0, 0];
  for (const side of [1, -1]) {
    const p = [P(-hx, y0, side * hz), P(hx, y0, side * hz), P(hx, y1, 0), P(-hx, y1, 0)];
    b.quad(p, faceNormal(p, toWorld(f, ox, y0, 0)), l);
  }
  for (const end of [1, -1]) {
    const p = [P(end * hx, y0, hz), P(end * hx, y0, -hz), P(end * hx, y1, 0)];
    b.quad(p, faceNormal(p, toWorld(f, ox, y0, 0)), l);
  }
}

const styled = (style, wall, trim, extra = {}) => look(wall, { trim, cell: STYLES[style].cell, cornice: STYLES[style].cornice, ...extra });
const flat = (colour) => look(colour, { cell: FLAT });

const BUILD = {
  // 260 m of white precast tapering from a 52 m square, with the elevator and stair wings on two faces and a spire.
  transamerica(b, f) {
    const s = STYLES.pyramid;
    const skin = styled("pyramid", "#ece6da", "#f7f3ea", { reflect: 0.3 });
    const half = Math.min(f.hx, f.hz) - 4;
    const at = (y) => half + ((9 - half) * y) / 212;
    loft(b, f, [outline(-1, rect(half, half)), outline(212, rect(9, 9))], skin, { bay: s.bay, floor: s.floor });
    for (const side of [1, -1]) block(b, f, 4, 6.5, 118, 226, skin, { ox: side * (at(118) - 1), bay: s.bay, floor: s.floor, v0: 0 });
    point(b, f, rect(9, 9), 212, 260, flat("#f4efe5"));
  },
  // 326 m: a rounded square narrowing toward a pale lattice crown.
  salesforce(b, f) {
    const s = STYLES.salesforce;
    const skin = styled("salesforce", "#c9d3da", "#f2f5f7", { reflect: 1 });
    const crown = styled("salesforce", "#e4e9ec", "#ffffff", { reflect: 0.6 });
    const ring = (y, h) => outline(y, roundedRect(h, h, h * 0.36));
    loft(b, f, [ring(-1, 25.5), ring(120, 25), ring(250, 23), ring(296, 20.5)], skin, { bay: s.bay, floor: s.floor, cap: false });
    loft(b, f, [ring(296, 20.5), ring(318, 17.5), ring(324, 13), ring(326, 7)], crown, { bay: s.bay, floor: 2.2, v0: 296 });
  },
  // The two-storey shed down the Embarcadero, with the 75 m clock tower over the middle of its city side.
  ferry(b, f, bld) {
    const skin = styled("ferry", "#ddd2be", "#f1eadb", { reflect: 0.2, top: bld.height / STYLES.ferry.floor });
    const pts = [];
    for (let k = 0; k < bld.ring.length; k += 2) pts.push(toLocal(f, bld.ring[k], bld.ring[k + 1]));
    loft(b, f, [outline(-1.5, pts), outline(bld.height, pts)], skin, { bay: STYLES.ferry.bay, floor: STYLES.ferry.floor });
    gable(b, f, f.hx * 0.82, f.hz * 0.45, bld.height, bld.height + 4.5, flat("#8f8b84"));
    // The city faces west: put the tower on whichever long side looks that way.
    const west = toLocal(f, f.x - 1, f.z)[1] > toLocal(f, f.x, f.z)[1] ? 1 : -1;
    const t = turned(f, 0, west * (f.hz - 9));
    const stone = styled("ferry", "#e2d8c5", "#f6f0e3");
    block(b, t, 6.5, 6.5, 0, 46, stone, { bay: 4.3, floor: 5.2 });
    block(b, t, 7, 7, 46, 58, styled("clock", "#e2d8c5", "#fbf8ef"), { bay: 14, floor: 12, v0: 46 });
    block(b, t, 5, 5, 58, 66, styled("ferry", "#e2d8c5", "#f6f0e3"), { bay: 3.4, floor: 8, v0: 58 });
    point(b, t, ngon(5.2, 8, Math.PI / 8), 66, 72, flat("#cfc7b4"));
    block(b, t, 0.25, 0.25, 72, 79, flat("#5e5a52"));
  },
  // Gothic concrete on the summit: nave and aisles, a transept, a flèche at the crossing and twin towers at the
  // east front facing Taylor St.
  grace(b, f) {
    const stone = styled("cathedral", "#cfc9bd", "#e7e2d7", { reflect: 0.35 });
    const roof = flat("#7d8680");
    const L = f.hx * 0.92;
    const east = toWorld(f, 1, 0, 0)[0] > f.x ? 1 : -1;
    block(b, f, L * 0.86, 17, -2, 15, stone, { ox: -east * L * 0.1, bay: 5, floor: 7.5 });
    block(b, f, L * 0.86, 10.5, 15, 27, stone, { ox: -east * L * 0.1, bay: 5, floor: 6, v0: 15 });
    gable(b, f, L * 0.86, 10.5, 27, 36, roof, -east * L * 0.1);
    const cross = turned(f, -east * L * 0.2, 0, Math.PI / 2);
    block(b, cross, Math.min(f.hz + 2, 27), 9, -2, 27, stone, { bay: 5, floor: 7.5 });
    gable(b, cross, Math.min(f.hz + 2, 27), 9, 27, 35, roof);
    point(b, f, rect(2.2, 2.2, -east * L * 0.2, 0), 35, 58, flat("#6d756f"), [-east * L * 0.2, 0]);
    for (const side of [1, -1]) {
      const tower = turned(f, east * (L * 0.82), side * 12.5);
      block(b, tower, 6.2, 6.2, -2, 50, stone, { bay: 4, floor: 7 });
      point(b, tower, rect(6.2, 6.2), 50, 57, roof);
      for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) point(b, turned(tower, dx * 5.4, dz * 5.4), rect(0.8, 0.8), 50, 55, flat("#dcd6ca"));
    }
    block(b, f, 3.5, 10, -2, 30, stone, { ox: east * (L * 0.82), bay: 5, floor: 7.5 });
  },
  // The Dewey Monument in Union Square: a granite column with Victory on top.
  dewey(b, f) {
    block(b, f, 3.2, 3.2, -1, 4.5, flat("#bdb6aa"));
    block(b, f, 2.2, 2.2, 4.5, 6, flat("#cbc4b8"));
    loft(b, f, [outline(6, ngon(1.05, 10)), outline(27, ngon(0.85, 10))], flat("#ddd6c9"));
    block(b, f, 1.3, 1.3, 27, 28.2, flat("#cfc7b6"));
    point(b, f, ngon(0.7, 6), 28.2, 32.5, flat("#d8b25a"));
  },
};

// Rebuilds the landmarks inside the district into the city tiles. Returns the buildings they replace and the
// facade overrides for the ones kept as plain footprints (the Fairmont in cream stone).
export function buildLandmarks(district, at) {
  const matched = matchFootprints(district);
  const replaces = new Set();
  for (const name of ["transamerica", "salesforce", "ferry", "grace"]) {
    const { n } = matched[name];
    if (n < 0) continue;
    const bld = district.buildings[n];
    const f = frameOf(bld.ring, bld.base);
    BUILD[name](at(f.x, f.z), f, bld);
    replaces.add(n);
  }
  const placed = placeLandmarks(district.frame);
  const park = district.parks.find((r) => inside(r, placed.dewey.x, placed.dewey.z));
  const square = park ? centroid(park) : placed.dewey;
  const ground = groundAt(district, square.x, square.z);
  BUILD.dewey(at(square.x, square.z), { x: square.x, y: ground, z: square.z, c: 1, s: 0 });
  const restyle = new Map();
  if (matched.fairmont.n >= 0) restyle.set(matched.fairmont.n, { style: "stone", wall: "#efe4cc", trim: "#fbf7ee" });
  return { replaces, restyle };
}

// The landmarks seen from the district but standing outside it: the Bay Bridge's west span to Yerba Buena Island,
// Coit Tower on Telegraph Hill, and Twin Peaks with Sutro Tower. `near` takes the bridge, island and Coit Tower;
// `far` takes Twin Peaks, drawn at 0.6 scale along its true bearing so it sits inside the camera's range.
export function buildOutside(district, near, far, groundAt) {
  const p = placeLandmarks(district.frame);
  bayBridge(near, p.bridgeWest, p.bridgeEast, groundAt);
  island(near, p.yerbaBuena, 520, 105, "#8c9672");
  const coit = { ...p.coit, y: groundAt(p.coit.x, p.coit.z), c: 1, s: 0 };
  loft(near, coit, [outline(-2, ngon(8, 16)), outline(56, ngon(7.4, 16))], flat("#efe6d3"));
  loft(near, coit, [outline(56, ngon(8.2, 16)), outline(63, ngon(8.2, 16)), outline(64, ngon(5, 16))], flat("#f4ede0"));

  const centre = { x: (district.bounds.x0 + district.bounds.x1) / 2, z: (district.bounds.z0 + district.bounds.z1) / 2 };
  const k = 0.6;
  const scaled = (q) => ({ x: centre.x + (q.x - centre.x) * k, z: centre.z + (q.z - centre.z) * k });
  const peaks = scaled(p.twinPeaks);
  for (const [dx, dz, r, h] of [[-160, -90, 420, 175], [140, 120, 380, 168], [0, 0, 820, 120]]) island(far, { x: peaks.x + dx, z: peaks.z + dz }, r * k, h, "#a59a99");
  const mast = scaled(p.sutro);
  island(far, mast, 220, 150, "#a59a99");
  const base = 148;
  const legs = ngon(9, 3, Math.PI / 2);
  for (const [lx, lz] of legs) {
    const top = [lx * 0.25, lz * 0.25];
    const leg = { x: mast.x, y: base, z: mast.z, c: 1, s: 0 };
    loft(far, leg, [outline(0, rect(1.1, 1.1, lx, lz)), outline(150, rect(0.7, 0.7, top[0], top[1]))], flat("#b2797c"), { cap: false, axis: [lx, lz] });
    loft(far, leg, [outline(150, rect(0.6, 0.6, top[0], top[1])), outline(180, rect(0.4, 0.4, top[0], top[1]))], flat("#c9c2c0"), { axis: top });
  }
  for (const y of [55, 100, 140]) {
    const t = 1 - (y / 150) * 0.75;
    loft(far, { x: mast.x, y: base, z: mast.z, c: 1, s: 0 }, [outline(y, ngon(9 * t + 0.6, 3, Math.PI / 2)), outline(y + 3, ngon(9 * t + 0.6, 3, Math.PI / 2))], flat("#c2b6b6"), { cap: false });
  }
}

// The west span: two suspension spans either side of a central anchorage, double-deck truss, four towers.
function bayBridge(b, from, to, groundAt) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dz, dx);
  const f = { x: from.x, y: 0, z: from.z, c: Math.cos(angle), s: Math.sin(angle), hx: 0, hz: 0 };
  const steel = flat("#aeb4b7");
  const deckY = (t) => 46 + 14 * Math.sin(Math.PI * Math.min(1, t * 1.1));
  const at = (t) => turned(f, t * len, 0);
  const start = Math.max(0, groundAt(from.x, from.z));
  block(b, at(0), 22, 18, start - 4, deckY(0) + 6, flat("#c2bdb3"));
  const N = 24;
  for (let k = 0; k < N; k++) {
    const t0 = k / N, t1 = (k + 1) / N;
    const y0 = deckY(t0), y1 = deckY(t1);
    const seg = turned(f, ((t0 + t1) / 2) * len, 0);
    loft(b, seg, [outline((y0 + y1) / 2 - 7, rect((len / N) * 0.5 + 0.3, 11)), outline((y0 + y1) / 2, rect((len / N) * 0.5 + 0.3, 11))], steel, { cap: true });
  }
  const supports = [
    { t: 0, top: deckY(0) + 4 },
    { t: 0.13, top: 158 },
    { t: 0.37, top: 158 },
    { t: 0.5, top: 92 },
    { t: 0.63, top: 158 },
    { t: 0.87, top: 158 },
    { t: 1, top: deckY(1) + 4 },
  ];
  for (const s of supports) {
    if (s.t === 0 || s.t === 1) continue;
    const tower = at(s.t);
    if (s.t === 0.5) {
      block(b, tower, 26, 18, -12, s.top, flat("#c7c2b8"));
      continue;
    }
    for (const side of [1, -1]) block(b, tower, 2.6, 2.6, -10, s.top, steel, { oz: side * 11 });
    for (const y of [deckY(s.t) + 12, (deckY(s.t) + s.top) / 2 + 10, s.top - 4]) block(b, tower, 2.2, 11, y, y + 3.5, steel);
    block(b, tower, 7, 16, -12, 2, flat("#bdb6aa"));
  }
  // Main cables: parabolas from each support top down toward the deck and back up.
  for (let i = 0; i + 1 < supports.length; i++) {
    const a = supports[i], c = supports[i + 1];
    const mid = Math.min(a.top, c.top);
    const sag = Math.max(4, mid - (deckY((a.t + c.t) / 2) + 3));
    const M = 10;
    for (let k = 0; k < M; k++) {
      const u0 = k / M, u1 = (k + 1) / M;
      const y = (u) => a.top + (c.top - a.top) * u - 4 * sag * u * (1 - u);
      for (const side of [1, -1]) {
        const t0 = a.t + (c.t - a.t) * u0, t1 = a.t + (c.t - a.t) * u1;
        const p0 = toWorld(f, t0 * len, y(u0), side * 11), p1 = toWorld(f, t1 * len, y(u1), side * 11);
        strut(b, p0, p1, 0.9, steel);
      }
    }
  }
}

// A square beam between two points.
function strut(b, p0, p1, r, l) {
  const a = new THREE.Vector3(...p0), c = new THREE.Vector3(...p1);
  const d = c.clone().sub(a).normalize();
  const side = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(r);
  const up = new THREE.Vector3().crossVectors(side, d).normalize().multiplyScalar(r);
  const corners = [side.clone().add(up), side.clone().sub(up), side.clone().negate().sub(up), side.clone().negate().add(up)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const q = [a.clone().add(corners[i]), a.clone().add(corners[j]), c.clone().add(corners[j]), c.clone().add(corners[i])].map((v) => [v.x, v.y, v.z]);
    b.quad(q, corners[i].clone().add(corners[j]).normalize().toArray(), l);
  }
}

// A low-poly mound: rings of noise-wobbled radius stepping up to a rounded top.
function island(b, c, radius, height, colour) {
  const l = flat(colour);
  const rings = [];
  const steps = [[1.15, -12], [1, 3], [0.8, 0.35 * height], [0.55, 0.75 * height], [0.3, 0.95 * height], [0.08, height]];
  for (const [r, y] of steps) {
    const pts = ngon(radius * r, 14).map(([x, z], k) => {
      const w = 1 + 0.12 * Math.sin(k * 2.3 + radius) + 0.08 * Math.sin(k * 5.1);
      return [x * w, z * w];
    });
    rings.push(outline(y, pts));
  }
  loft(b, { x: c.x, y: 0, z: c.z, c: 1, s: 0 }, rings, l, { cap: true });
}

function inside(r, x, z) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const groundAt = (d, x, z) => {
  const t = d.terrain;
  const i = Math.max(0, Math.min(t.w - 1, Math.round((x - t.originX) / t.cell)));
  const j = Math.max(0, Math.min(t.h - 1, Math.round((z - t.originZ) / t.cell)));
  return t.heights[j * t.w + i];
};
