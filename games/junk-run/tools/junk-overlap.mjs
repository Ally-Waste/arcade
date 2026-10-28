// Whether the pieces of a laid-out junk pile pass through each other. Each piece is taken as solid between its
// lowest and highest surface in every CELL-sized column of the ground, so a TV in a couch's seat, a box spring leaning
// over a dresser's top or a chair under a desk top all count as clear, and a vertex of one piece that is inside
// another's solid by more than `margin` is a hit. Returns ["tv in dryer (12)", ...], empty when the pile is clean.
import * as THREE from "three";

const CELL = 0.01;

// The columns of `piece` inside `region` (a world box), from its triangles sampled finer than a cell.
function columns(piece, region) {
  const cols = new Map();
  const tri = new THREE.Box3();
  const pos = piece.geometry.attributes.position;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
  const mark = (x, z, y) => {
    const key = Math.round(x / CELL) * 100003 + Math.round(z / CELL);
    const col = cols.get(key);
    if (!col) cols.set(key, [y, y]);
    else {
      if (y < col[0]) col[0] = y;
      if (y > col[1]) col[1] = y;
    }
  };
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i).applyMatrix4(piece.matrix);
    b.fromBufferAttribute(pos, i + 1).applyMatrix4(piece.matrix);
    c.fromBufferAttribute(pos, i + 2).applyMatrix4(piece.matrix);
    if (!tri.setFromPoints([a, b, c]).intersectsBox(region)) continue;
    const span = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
    const n = Math.max(1, Math.ceil(span / (CELL * 0.7)));
    for (let u = 0; u <= n; u++) {
      for (let v = 0; u + v <= n; v++) {
        p.copy(a).multiplyScalar(1 - (u + v) / n).addScaledVector(b, u / n).addScaledVector(c, v / n);
        if (p.x >= region.min.x && p.x <= region.max.x && p.z >= region.min.z && p.z <= region.max.z) mark(p.x, p.z, p.y);
      }
    }
  }
  return cols;
}

export function interpenetrations(pieces, margin = 0.015) {
  const world = pieces.map((p) => new THREE.Box3().setFromBufferAttribute(p.geometry.attributes.position).applyMatrix4(p.matrix));
  const hits = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < pieces.length; i++) {
    for (let j = 0; j < pieces.length; j++) {
      if (i === j || !world[i].intersectsBox(world[j])) continue;
      // Only the columns over the ground both pieces cover, from the bottom of the lower to the top of the higher.
      const region = world[i].clone().intersect(world[j]).expandByScalar(CELL);
      region.min.y = -Infinity;
      region.max.y = Infinity;
      const cols = columns(pieces[j], region);
      const pos = pieces[i].geometry.attributes.position;
      let inside = 0;
      for (let k = 0; k < pos.count; k++) {
        v.fromBufferAttribute(pos, k).applyMatrix4(pieces[i].matrix);
        const col = cols.get(Math.round(v.x / CELL) * 100003 + Math.round(v.z / CELL));
        if (col && v.y > col[0] + margin && v.y < col[1] - margin) inside++;
      }
      if (inside) hits.push(`${pieces[i].kind} in ${pieces[j].kind} (${inside})`);
    }
  }
  return hits;
}
