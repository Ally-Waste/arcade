// The physical district: ground height and the walls the truck can hit.

import { createWalls } from "./collision.js";
import { createBlockLookup } from "./streets.js";
import { sampleGradient, sampleHeight } from "./ground.js";

// station: the transfer station's site (dispatch.js stationSite). The buildings it replaces give way to its own walls.
export function createWorld(district, { station = null } = {}) {
  const walls = createWalls(district.bounds);
  for (const b of district.buildings) if (!station?.covers(b.ring)) walls.addRing(b.ring, b.base + b.height);
  for (const ring of station?.walls ?? []) walls.addRing(ring, 1e4);
  const block = createBlockLookup(district.blocks.map((ring) => ({ ring })));
  const alley = alleyLookup(district);
  const grad = { x: 0, z: 0 };
  return {
    district,
    walls,
    // On a curb island: a sidewalk, a median, a lot.
    onSidewalk: (x, z) => Boolean(block(x, z)),
    // In an alley (Minna, Natoma, Jessie, Stevenson and the rest): within its curbs.
    onAlley: alley,
    // The grade along a heading: rise over run, uphill positive.
    gradeAt: (x, z, heading) => {
      sampleGradient(district.terrain, x, z, grad);
      return grad.x * Math.sin(heading) + grad.z * Math.cos(heading);
    },
    heightAt: (x, z) => sampleHeight(district.terrain, x, z),
    gradientAt: (x, z, out) => sampleGradient(district.terrain, x, z, out),
  };
}

// The alleys' centrelines in 20 m bins, and whether a point is within an alley's curbs.
function alleyLookup(district) {
  const ALLEY = 32;
  const C = 20;
  const bins = new Map();
  for (const l of district.roads.links) {
    if (!(l.flags & ALLEY)) continue;
    for (let k = 2; k < l.pts.length; k += 2) {
      const seg = [l.pts[k - 2], l.pts[k - 1], l.pts[k], l.pts[k + 1], l.width / 2 + 0.5];
      const steps = Math.ceil(Math.hypot(seg[2] - seg[0], seg[3] - seg[1]) / 10);
      for (let i = 0; i <= steps; i++) {
        const x = seg[0] + ((seg[2] - seg[0]) * i) / steps, z = seg[1] + ((seg[3] - seg[1]) * i) / steps;
        const key = Math.floor(x / C) * 100000 + Math.floor(z / C);
        if (!bins.has(key)) bins.set(key, new Set());
        bins.get(key).add(seg);
      }
    }
  }
  return (x, z) => {
    const gx = Math.floor(x / C), gz = Math.floor(z / C);
    for (let i = gx - 1; i <= gx + 1; i++)
      for (let j = gz - 1; j <= gz + 1; j++)
        for (const [ax, az, bx, bz, half] of bins.get(i * 100000 + j) ?? []) {
          const ex = bx - ax, ez = bz - az;
          const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
          if (Math.hypot(x - ax - ex * t, z - az - ez * t) < half) return true;
        }
    return false;
  };
}

// The closest point on any street centreline, facing along the street the way `heading` already points.
export function nearestRoad(district, x, z, heading) {
  let best = { d: Infinity, x, z, heading };
  for (const l of district.roads.links) {
    const p = l.pts;
    for (let k = 2; k < p.length; k += 2) {
      const ax = p[k - 2], az = p[k - 1], ex = p[k] - ax, ez = p[k + 1] - az;
      const len2 = ex * ex + ez * ez;
      if (len2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2));
      const cx = ax + ex * t, cz = az + ez * t;
      const d = Math.hypot(x - cx, z - cz);
      if (d < best.d) {
        const along = Math.atan2(ex, ez);
        const facing = Math.cos(along - heading) >= 0 ? along : along + Math.PI;
        best = { d, x: cx, z: cz, heading: facing };
      }
    }
  }
  return best;
}
