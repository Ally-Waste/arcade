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
  return {
    district,
    walls,
    // On a curb island: a sidewalk, a median, a lot.
    onSidewalk: (x, z) => Boolean(block(x, z)),
    heightAt: (x, z) => sampleHeight(district.terrain, x, z),
    gradientAt: (x, z, out) => sampleGradient(district.terrain, x, z, out),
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
