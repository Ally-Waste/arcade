// Polyline helpers over flat [x, z, ...] arrays.

// The polyline with `a` metres cut from its start and `b` from its end.
export function trimLine(pts, a, b) {
  const lens = [0];
  for (let k = 2; k < pts.length; k += 2) lens.push(lens.at(-1) + Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]));
  const total = lens.at(-1);
  if (total - a - b < 4) return [];
  const at = (s) => {
    let i = 1;
    while (i < lens.length - 1 && lens[i] < s) i++;
    const f = (s - lens[i - 1]) / (lens[i] - lens[i - 1] || 1);
    return [pts[2 * i - 2] + (pts[2 * i] - pts[2 * i - 2]) * f, pts[2 * i - 1] + (pts[2 * i + 1] - pts[2 * i - 1]) * f];
  };
  const out = [...at(a)];
  for (let i = 1; i < lens.length - 1; i++) if (lens[i] > a && lens[i] < total - b) out.push(pts[2 * i], pts[2 * i + 1]);
  out.push(...at(total - b));
  return out;
}

export function offsetLine(pts, d) {
  const out = new Array(pts.length);
  const n = pts.length / 2;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    const dx = pts[2 * b] - pts[2 * a];
    const dz = pts[2 * b + 1] - pts[2 * a + 1];
    const len = Math.hypot(dx, dz) || 1;
    out[2 * i] = pts[2 * i] + (dz / len) * d;
    out[2 * i + 1] = pts[2 * i + 1] - (dx / len) * d;
  }
  return out;
}
