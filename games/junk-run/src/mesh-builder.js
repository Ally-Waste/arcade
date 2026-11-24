// Indexed geometry for everything the building shader draws, grouped into tiles. A vertex carries its position,
// a flat normal, the wall and trim colours, atlas uv (bays across, floors up), and the facade attributes.
import * as THREE from "three";

// What a surface wears. `cell` is the atlas column, 254 a roof, 255 a flat colour (kerbs, paint, rails).
export const FLAT = 255;
export const ROOF = 254;
export const look = (wall, { trim = wall, cell = FLAT, reflect = 0, cornice = 0, top = 0 } = {}) => ({
  wall: new THREE.Color(wall),
  trim: new THREE.Color(trim),
  cell,
  reflect: Math.round(reflect * 255),
  cornice: Math.round(cornice * 255),
  top,
});

function createBuilder() {
  const pos = [];
  const nor = [];
  const col = [];
  const trim = [];
  const facade = [];
  const top = [];
  const uv = [];
  const index = [];
  const vertex = ([x, y, z, u = 0, v = 0], n, l, shade) => {
    pos.push(x, y, z);
    nor.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127));
    col.push(l.wall.r * shade * 255, l.wall.g * shade * 255, l.wall.b * shade * 255);
    trim.push(l.trim.r * 255, l.trim.g * 255, l.trim.b * 255);
    facade.push(l.cell, l.reflect, l.cornice);
    top.push(l.top);
    uv.push(u, v);
    return pos.length / 3 - 1;
  };
  const facing = (p, q, r, n) => {
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
    const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    return (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] >= 0;
  };
  return {
    get vertices() {
      return pos.length / 3;
    },
    // A triangle or a planar quad, wound so its front faces along n. `shade` darkens the vertex colour.
    quad(corners, n, l, shade = 1) {
      const ids = corners.map((c) => vertex(c, n, l, shade));
      const front = facing(corners[0], corners[1], corners[2], n);
      if (ids.length === 3) index.push(...(front ? [0, 1, 2] : [0, 2, 1]).map((k) => ids[k]));
      else index.push(...(front ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((k) => ids[k]));
    },
    // A planar polygon and its triangles (index triples into points), facing along n.
    polygon(points, triangles, n, l, shade = 1) {
      const ids = points.map((c) => vertex(c, n, l, shade));
      for (let k = 0; k < triangles.length; k += 3) {
        const [a, b, c] = [triangles[k], triangles[k + 1], triangles[k + 2]];
        if (facing(points[a], points[b], points[c], n)) index.push(ids[a], ids[b], ids[c]);
        else index.push(ids[a], ids[c], ids[b]);
      }
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(Int8Array.from(nor), 3, true));
      g.setAttribute("color", new THREE.BufferAttribute(Uint8Array.from(col, Math.round), 3, true));
      g.setAttribute("trim", new THREE.BufferAttribute(Uint8Array.from(trim, Math.round), 3, true));
      g.setAttribute("facade", new THREE.BufferAttribute(Uint8Array.from(facade), 3, false));
      g.setAttribute("top", new THREE.Float32BufferAttribute(top, 1));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(index, 1) : new THREE.Uint16BufferAttribute(index, 1));
      return g;
    },
  };
}

// Builders keyed by square tile, so each tile is one draw that culls on its own.
export function createTiles(x0, z0, size) {
  const tiles = new Map();
  return {
    at(x, z) {
      const key = `${Math.floor((x - x0) / size)},${Math.floor((z - z0) / size)}`;
      if (!tiles.has(key)) tiles.set(key, createBuilder());
      return tiles.get(key);
    },
    geometries: () => [...tiles.values()].filter((b) => b.vertices > 0).map((b) => b.geometry()),
  };
}
