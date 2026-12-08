// Static walls the truck bumps into: building footprint edges and the district's edge, as one-sided segments in a
// uniform grid. Each segment keeps its outward normal and the height of its top, so a truck in the air clears a
// low roof.

const CELL = 8;
const FIELDS = 7; // ax, az, bx, bz, nx, nz, top

export function signedArea(ring) {
  let a = 0;
  for (let i = 0, n = ring.length; i < n; i += 2) {
    const j = (i + 2) % n;
    a += ring[i] * ring[j + 1] - ring[j] * ring[i + 1];
  }
  return a / 2;
}

export function createWalls(bounds) {
  const cols = Math.ceil((bounds.x1 - bounds.x0) / CELL) + 1;
  const rows = Math.ceil((bounds.z1 - bounds.z0) / CELL) + 1;
  const cells = Array.from({ length: cols * rows }, () => []);
  const segs = [];
  const cellOf = (x, z) => [
    Math.max(0, Math.min(cols - 1, Math.floor((x - bounds.x0) / CELL))),
    Math.max(0, Math.min(rows - 1, Math.floor((z - bounds.z0) / CELL))),
  ];
  const stamp = [];
  let query = 0;

  function addSegment(ax, az, bx, bz, nx, nz, top) {
    const id = segs.length / FIELDS;
    segs.push(ax, az, bx, bz, nx, nz, top);
    stamp.push(0);
    const [i0, j0] = cellOf(Math.min(ax, bx), Math.min(az, bz));
    const [i1, j1] = cellOf(Math.max(ax, bx), Math.max(az, bz));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * cols + i].push(id);
  }

  // A closed ring; normals face away from its inside whichever way it winds.
  function addRing(ring, top) {
    const s = Math.sign(signedArea(ring));
    for (let i = 0, n = ring.length; i < n; i += 2) {
      const j = (i + 2) % n;
      const ex = ring[j] - ring[i];
      const ez = ring[j + 1] - ring[i + 1];
      const len = Math.hypot(ex, ez);
      if (len < 1e-3) continue;
      addSegment(ring[i], ring[i + 1], ring[j], ring[j + 1], (s * ez) / len, (-s * ex) / len, top);
    }
  }

  // Moves a circle of radius r at height y out of every wall it overlaps. Returns the total push and the
  // depth-weighted contact normal in `out`; out.depth is 0 when nothing touched.
  function pushCircle(x, z, r, y, out = { x: 0, z: 0, nx: 0, nz: 0, depth: 0 }) {
    out.x = out.z = out.nx = out.nz = out.depth = 0;
    query++;
    const [i0, j0] = cellOf(x - r, z - r);
    const [i1, j1] = cellOf(x + r, z + r);
    let px = x;
    let pz = z;
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++)
        for (const id of cells[j * cols + i]) {
          if (stamp[id] === query) continue;
          stamp[id] = query;
          const k = id * FIELDS;
          if (y > segs[k + 6]) continue;
          const ax = segs[k], az = segs[k + 1], bx = segs[k + 2], bz = segs[k + 3], nx = segs[k + 4], nz = segs[k + 5];
          const ex = bx - ax, ez = bz - az;
          const t = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez)));
          const cx = ax + ex * t, cz = az + ez * t;
          const side = (px - ax) * nx + (pz - az) * nz;
          let dx, dz, depth;
          if (side < 0 && side > -r && t > 0 && t < 1) {
            // Centre already behind the face: push straight out along the face normal.
            dx = nx;
            dz = nz;
            depth = r - side;
          } else {
            const d = Math.hypot(px - cx, pz - cz);
            if (d >= r || d < 1e-6 || side < 0) continue;
            dx = (px - cx) / d;
            dz = (pz - cz) / d;
            depth = r - d;
          }
          px += dx * depth;
          pz += dz * depth;
          out.nx += dx * depth;
          out.nz += dz * depth;
          out.depth = Math.max(out.depth, depth);
        }
    out.x = px - x;
    out.z = pz - z;
    const n = Math.hypot(out.nx, out.nz);
    if (n > 0) {
      out.nx /= n;
      out.nz /= n;
    }
    return out;
  }

  // Fraction 0..1 along (x0, z0) -> (x1, z1) at height y where the line first crosses a wall, else 1.
  function raycast(x0, z0, x1, z1, y) {
    const dx = x1 - x0, dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    let best = 1;
    query++;
    for (let s = 0; s <= len + CELL; s += CELL / 2) {
      const f = Math.min(1, s / len);
      const [i, j] = cellOf(x0 + dx * f, z0 + dz * f);
      for (const id of cells[j * cols + i]) {
        if (stamp[id] === query) continue;
        stamp[id] = query;
        const k = id * FIELDS;
        if (y > segs[k + 6]) continue;
        const ex = segs[k + 2] - segs[k], ez = segs[k + 3] - segs[k + 1];
        const den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const ax = segs[k] - x0, az = segs[k + 1] - z0;
        const t = (ax * ez - az * ex) / den;
        const u = (ax * dz - az * dx) / den;
        if (t >= 0 && t < best && u >= 0 && u <= 1) best = t;
      }
    }
    return best;
  }

  // The district edge as walls facing inward.
  const { x0, z0, x1, z1 } = bounds;
  addSegment(x0, z0, x1, z0, 0, 1, Infinity);
  addSegment(x1, z0, x1, z1, -1, 0, Infinity);
  addSegment(x1, z1, x0, z1, 0, -1, Infinity);
  addSegment(x0, z1, x0, z0, 1, 0, Infinity);

  return { addRing, pushCircle, raycast, get segmentCount() { return segs.length / FIELDS; } };
}
