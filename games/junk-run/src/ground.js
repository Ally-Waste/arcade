// Height field queries over a {cell, originX, originZ, w, h, heights} grid (row j is z = originZ + j * cell).

export function sampleHeight(field, x, z) {
  const fi = Math.max(0, Math.min(field.w - 1.0001, (x - field.originX) / field.cell));
  const fj = Math.max(0, Math.min(field.h - 1.0001, (z - field.originZ) / field.cell));
  const i = Math.floor(fi);
  const j = Math.floor(fj);
  const tx = fi - i;
  const tz = fj - j;
  const k = j * field.w + i;
  const H = field.heights;
  const a = H[k] + (H[k + 1] - H[k]) * tx;
  const b = H[k + field.w] + (H[k + field.w + 1] - H[k + field.w]) * tx;
  return a + (b - a) * tz;
}

// Rise per metre along x and z, from central differences half a cell either side.
export function sampleGradient(field, x, z, out = { x: 0, z: 0 }) {
  const e = field.cell * 0.5;
  out.x = (sampleHeight(field, x + e, z) - sampleHeight(field, x - e, z)) / (2 * e);
  out.z = (sampleHeight(field, x, z + e) - sampleHeight(field, x, z - e)) / (2 * e);
  return out;
}
