// The physical district: ground height and the walls the truck can hit, the course's barriers among them.

import { createWalls } from "./collision.js";
import { barrierRings } from "./course.js";
import { sampleGradient, sampleHeight } from "./ground.js";

// course: the closed course (course.js). Its station's walls stand in for the buildings it replaces, and its
// barriers are walls too, taller than any jump.
export function createWorld(district, course = null) {
  const station = course?.transfer.station;
  const walls = createWalls(district.bounds);
  for (const b of district.buildings) if (!station?.covers(b.ring)) walls.addRing(b.ring, b.base + b.height);
  for (const ring of station?.walls ?? []) walls.addRing(ring, 1e4);
  for (const barrier of course?.barriers ?? []) for (const ring of barrierRings(barrier)) walls.addRing(ring, 1e4);
  const grad = { x: 0, z: 0 };
  return {
    district,
    walls,
    // On the course's shortcut, for the call-out.
    onShortcut: course ? course.onShortcut : () => false,
    // The grade along a heading: rise over run, uphill positive.
    gradeAt: (x, z, heading) => {
      sampleGradient(district.terrain, x, z, grad);
      return grad.x * Math.sin(heading) + grad.z * Math.cos(heading);
    },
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
