// Where on the lane graph (traffic.js buildLanes) a point is: the directed edges whose street it stands in, with the
// distance along each and the offset from its centreline. The guide and the safety checks both read it.
//
// Frame: x east, z south; an edge's right of travel is (-uz, ux) for direction (ux, uz), so `lateral` is positive on
// the right of the edge's travel, where a two-way street keeps its own lanes.

const CELL = 24; // m

export function createRoadIndex(net) {
  const grid = new Map();
  const key = (gx, gz) => gx * 8192 + gz;
  for (const e of net.edges) {
    for (let k = 1; k < e.cum.length; k++) {
      const ax = e.pts[2 * k - 2], az = e.pts[2 * k - 1], bx = e.pts[2 * k], bz = e.pts[2 * k + 1];
      const pad = e.width / 2 + 2;
      const seg = { e, k, ax, az, bx, bz };
      for (let gx = Math.floor((Math.min(ax, bx) - pad) / CELL); gx <= Math.floor((Math.max(ax, bx) + pad) / CELL); gx++)
        for (let gz = Math.floor((Math.min(az, bz) - pad) / CELL); gz <= Math.floor((Math.max(az, bz) + pad) / CELL); gz++) {
          const id = key(gx, gz);
          if (!grid.has(id)) grid.set(id, []);
          grid.get(id).push(seg);
        }
    }
  }

  // Every edge whose street (half its width, plus `pad`) holds (x, z), nearest first, one entry per edge:
  // { e, s (m along it), lateral (m right of its centreline), d (m from it), ux, uz (its direction there) }.
  function at(x, z, pad = 0.5) {
    const best = new Map();
    for (const seg of grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) {
      const { e, k, ax, az, bx, bz } = seg;
      const ex = bx - ax, ez = bz - az;
      const len = Math.hypot(ex, ez) || 1e-6;
      const ux = ex / len, uz = ez / len;
      const t = Math.max(0, Math.min(len, (x - ax) * ux + (z - az) * uz));
      const px = ax + ux * t, pz = az + uz * t;
      const d = Math.hypot(x - px, z - pz);
      if (d > e.width / 2 + pad) continue;
      const prev = best.get(e);
      if (prev && prev.d <= d) continue;
      best.set(e, { e, s: e.cum[k - 1] + t, lateral: (x - px) * -uz + (z - pz) * ux, d, ux, uz });
    }
    return [...best.values()].sort((a, b) => a.d - b.d);
  }

  // The edge the truck drives along: the nearest one in whose street it stands that runs within `cone` of its
  // heading, or null (crosswise in a junction, off the streets, or against every edge there).
  function along(x, z, heading, cone = 0.75) {
    const fx = Math.sin(heading), fz = Math.cos(heading);
    for (const hit of at(x, z)) if (hit.ux * fx + hit.uz * fz > Math.cos(cone)) return hit;
    return null;
  }

  return { at, along };
}
