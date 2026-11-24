// Ports slop-sanfrancisco js/landmarks.js orientedBox, frameOf, toWorld / toLocal and the cover test behind
// landmarkCovers (MIT, see NOTICE.md). Pure: no three.js, so node tests can check where each model lands.
import { pointInFlatRing } from "./tree-sites.js";

export { pointInFlatRing };

// The minimum-area rectangle of a flat outline [x0, z0, x1, z1, ...]: centre, length along `ang` (rad from +x towards
// +z), width
export function orientedBox(flat) {
  const ring = [];
  for (let i = 0; i + 1 < flat.length; i += 2) ring.push([flat[i], flat[i + 1]]);
  let best = null;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
    const L = Math.hypot(x1 - x0, z1 - z0);
    if (L < 1) continue;
    const ux = (x1 - x0) / L, uz = (z1 - z0) / L;
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const [x, z] of ring) {
      const a = x * ux + z * uz, b = -x * uz + z * ux;
      a0 = Math.min(a0, a);
      a1 = Math.max(a1, a);
      b0 = Math.min(b0, b);
      b1 = Math.max(b1, b);
    }
    const area = (a1 - a0) * (b1 - b0);
    if (!best || area < best.area) best = { area, ux, uz, a0, a1, b0, b1 };
  }
  const { ux, uz, a0, a1, b0, b1 } = best;
  const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2;
  let len = a1 - a0, wid = b1 - b0, ang = Math.atan2(uz, ux);
  if (wid > len) {
    [len, wid] = [wid, len];
    ang += Math.PI / 2;
  }
  return { cx: ca * ux - cb * uz, cz: ca * uz + cb * ux, len, wid, ang };
}

// A model's frame on its site: centre on the outline's oriented box (+ offset in the model's frame), y = `base`
// unless `y` is given, turned so the model's +x runs along the outline's long axis (or `yaw`). A ballpark
// (centre: 'home') puts its origin on home plate, +x to centre field.
export function frameOf(s, { yaw, offset = [0, 0], y, centre = "box" } = {}, base = s.base) {
  const ob = orientedBox(s.ring);
  if (centre === "home" && s.field) {
    // the backstop is where the field outline's vertices crowd (its curve), centre field the vertex farthest from it;
    // home plate 15 m (the 48 ft backstop) in front of the backstop
    const v = [];
    for (let i = 0; i + 1 < s.field.length; i += 2) v.push([s.field[i], s.field[i + 1]]);
    const dense = v.filter((p, i) => Math.hypot(p[0] - v[(i + 1) % v.length][0], p[1] - v[(i + 1) % v.length][1]) < 3);
    let bx = 0, bz = 0;
    for (const [x, z] of dense) {
      bx += x;
      bz += z;
    }
    bx /= dense.length;
    bz /= dense.length;
    const cf = v.reduce((a, p) => (Math.hypot(p[0] - bx, p[1] - bz) > Math.hypot(a[0] - bx, a[1] - bz) ? p : a), v[0]);
    const ang = Math.atan2(cf[1] - bz, cf[0] - bx);
    const hx = bx + Math.cos(ang) * 15, hz = bz + Math.sin(ang) * 15;
    return { cx: hx, cz: hz, y: y ?? base, ang, cs: Math.cos(ang), sn: Math.sin(ang), len: ob.len, wid: ob.wid };
  }
  const ang = yaw ?? ob.ang;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const cx = (centre === "box" ? ob.cx : s.x) + offset[0] * cs - offset[1] * sn;
  const cz = (centre === "box" ? ob.cz : s.z) + offset[0] * sn + offset[1] * cs;
  return { cx, cz, y: y ?? base, ang, cs, sn, len: ob.len, wid: ob.wid };
}

// model (x, z) -> world, for the frame `f` (+x along ang, +z to its right: (-sn, cs)), and back
export const toWorld = (f, x, z) => [f.cx + x * f.cs - z * f.sn, f.cz + x * f.sn + z * f.cs];
export const toLocal = (f, x, z) => [(x - f.cx) * f.cs + (z - f.cz) * f.sn, -(x - f.cx) * f.sn + (z - f.cz) * f.cs];

const centroid = (ring) => {
  let x = 0, z = 0;
  for (let k = 0; k < ring.length; k += 2) {
    x += ring[k];
    z += ring[k + 1];
  }
  return [x / (ring.length / 2), z / (ring.length / 2)];
};

// The art buildings a set of covering outlines replace: footprints typed `landmark` whose centroid is inside one.
export function coveredBuildings(buildings, rings) {
  const boxes = rings.map((ring) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < ring.length; i += 2) {
      x0 = Math.min(x0, ring[i]);
      x1 = Math.max(x1, ring[i]);
      z0 = Math.min(z0, ring[i + 1]);
      z1 = Math.max(z1, ring[i + 1]);
    }
    return { ring, x0, x1, z0, z1 };
  });
  const covers = new Set();
  buildings.forEach((b, i) => {
    if (b.type !== "landmark") return;
    const [x, z] = centroid(b.ring);
    if (boxes.some((c) => x >= c.x0 && x <= c.x1 && z >= c.z0 && z <= c.z1 && pointInFlatRing(c.ring, x, z))) covers.add(i);
  });
  return covers;
}

// The highest art roof among the footprints whose centroid is inside an outline: what an elevated park or a rooftop
// sign stands on
export function roofUnder(buildings, flat) {
  let top = null;
  for (const b of buildings) {
    const [x, z] = centroid(b.ring);
    if (pointInFlatRing(flat, x, z)) top = Math.max(top ?? -Infinity, b.roof);
  }
  return top;
}

// Salesforce Park's trees on the Transit Center's roof: a 14 m grid over the park's outline (as the source lays out
// its stand-in trees), every fourth left out, as tree sites for trees.js.
export function roofParkSites(art) {
  const park = art.landmarks["Salesforce Park"], tc = art.landmarks["Salesforce Transit Center"];
  if (!park || !tc) return [];
  const y = tc.base + (tc.topH || 30) + 0.4;
  const local = Array.from(park.ring, (v, i) => v - (i % 2 ? park.z : park.x));
  const xs = local.filter((_, i) => i % 2 === 0), zs = local.filter((_, i) => i % 2 === 1);
  const sites = [];
  for (let x = Math.min(...xs) + 6; x < Math.max(...xs) - 6 && sites.length < 120; x += 14) {
    for (let z = Math.min(...zs) + 6; z < Math.max(...zs) - 6; z += 14) {
      if (!pointInFlatRing(local, x, z) || ((x * 7 + z * 13) & 3) === 0) continue;
      const r = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1;
      sites.push({ x: park.x + x, y, z: park.z + z, scale: 0.55 + r * 0.25, species: r < 0.5 ? 1 : 3, tier: 0 });
    }
  }
  return sites;
}

// The bay's level: the hydro-flattened water is the terrain's most common height near its lowest.
export function waterLevelOf(terrain) {
  let lo = Infinity;
  for (const h of terrain.heights) lo = Math.min(lo, h);
  const counts = new Map();
  for (const h of terrain.heights) if (h < lo + 3) counts.set(Math.round(h * 10), (counts.get(Math.round(h * 10)) ?? 0) + 1);
  let best = 0, level = lo;
  for (const [k, n] of counts) if (n > best) [best, level] = [n, k / 10];
  return level;
}

// Frame options per model (the source's third argument to model()): placement on the OSM node, turned to the world
const SITE_FRAMES = {
  "Transamerica Pyramid": {},
  "Salesforce Tower": {},
  "San Francisco Ferry Building": { yaw: 0, centre: "site" },
  "Coit Tower": { yaw: 0, centre: "site" },
  "San Francisco City Hall": { yaw: 0, centre: "site" },
  "Oracle Park": { centre: "home" },
  "Grace Cathedral": { yaw: 0, centre: "site" },
  "Chase Center": { yaw: 0, centre: "site" },
  "Salesforce Transit Center": {},
  "Salesforce Park": { yaw: 0, centre: "site" },
  "Ghirardelli Square": { yaw: 0, centre: "site" },
  "Cable Car Turntable (Powell & Market)": { yaw: 0, centre: "site" },
};

// Where a model's base sits: the site's base, or lower where the drawn ground under the outline is lower.
const siteBase = (s, groundAt) => {
  let y = s.base;
  for (let i = 0; i < s.ring.length; i += 2) y = Math.min(y, groundAt(s.ring[i], s.ring[i + 1]));
  return y;
};

// The model frames of every site the art has, with the base each stands on (pure; node tests read it).
export function landmarkFrames(art, groundAt) {
  const out = [];
  for (const [name, frame] of Object.entries(SITE_FRAMES)) {
    const s = art.landmarks[name];
    if (!s || !s.ring || s.ring.length < 6) continue;
    out.push({ name, s, f: frameOf(s, frame, siteBase(s, groundAt)) });
  }
  return out;
}

// The streets under the Transit Center (1st St, Fremont St): runs of roadway in the art's ground classes along the
// outline's long axis, metre by metre, each opened TC_SIDEWALK m wider either side and TC_CLEAR m over its ground.
// ring: the outline in the model frame f. Returns [[x0, x1, floor of the opening above f.y], ...] in the model frame.
const TC_CLEAR = 9, TC_SIDEWALK = 3, TC_MIN_STREET = 6;
export function transitOpenings(art, f, ring, groundAt) {
  const mask = art.mask, asphalt = mask.classes.indexOf("asphalt");
  const isRoadway = (x, z) => {
    const i = Math.floor((x - mask.originX) / mask.cell), j = Math.floor((z - mask.originZ) / mask.cell);
    return i >= 0 && j >= 0 && i < mask.w && j < mask.h && mask.data[j * mask.w + i] === asphalt;
  };
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
  const xMin = Math.min(...xs), xMax = Math.max(...xs), zMid = (Math.min(...zs) + Math.max(...zs)) / 2;
  const openings = [];
  let run = null;
  for (let x = xMin; x <= xMax + 1; x += 1) {
    const road = x <= xMax && isRoadway(...toWorld(f, x, zMid));
    if (road && !run) run = [x, x];
    else if (road) run[1] = x;
    else if (run) {
      if (run[1] - run[0] >= TC_MIN_STREET) {
        const [gx, gz] = toWorld(f, (run[0] + run[1]) / 2, zMid);
        openings.push([run[0] - TC_SIDEWALK, run[1] + TC_SIDEWALK, groundAt(gx, gz) - f.y + TC_CLEAR]);
      }
      run = null;
    }
  }
  return openings;
}
