// Past the district's edge: the ground carries on as a low skirt that eases from the edge heights into the
// surrounding hills, plain blocks of city stand on it out into the haze, the bay fills the east and north, and
// the landmarks outside the district (Bay Bridge, Coit Tower, Twin Peaks) stand at their real bearings.
import * as THREE from "three";
import { buildOutside } from "./landmarks.js";
import { PALETTE, hash, southOfMarket } from "./look.js";
import { createTiles } from "./mesh-builder.js";
import { buildingMaterial, reachFog, waterMaterial, withHeightFog } from "./shading.js";

// The shoreline around the district, land on the inside, traced from public maps in the district frame.
const LAND = [
  [-7000, -2050], [-1850, -2000], [-700, -2150], [-300, -1880], [120, -1640], [500, -1250], [790, -900], [870, -520],
  [905, -150], [1060, 250], [1280, 700], [1330, 1150], [1260, 1500], [1500, 2200], [1650, 7000], [-7000, 7000],
];
// Hills beyond the edge: Telegraph, Russian, Pacific Heights, Rincon and Potrero.
const HILLS = [
  [-331, -1519, 72, 150],
  [-1350, -1700, 70, 280],
  [-2400, -700, 75, 600],
  [1000, 330, 22, 180],
  [900, 2700, 75, 500],
];
const RINGS = [0, 8, 30, 80, 180, 350, 650, 1100, 1800, 2900];
const FILLER_REACH = 1500;

export function landAt(x, z) {
  let c = false;
  for (let i = 0, j = LAND.length - 1; i < LAND.length; j = i++) {
    const [xi, zi] = LAND[i];
    const [xj, zj] = LAND[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

const regional = (x, z) => {
  if (!landAt(x, z)) return -14;
  let h = 10;
  for (const [hx, hz, amp, sigma] of HILLS) h += amp * Math.exp(-((x - hx) ** 2 + (z - hz) ** 2) / (2 * sigma * sigma));
  return h;
};

export function createScenery(district, scene, atlas, cells) {
  const { bounds, terrain: t } = district;
  const outside = (x, z) => Math.hypot(Math.max(bounds.x0 - x, 0, x - bounds.x1), Math.max(bounds.z0 - z, 0, z - bounds.z1));
  const edgeHeight = (x, z) => {
    const i = Math.round((Math.min(bounds.x1, Math.max(bounds.x0, x)) - t.originX) / t.cell);
    const j = Math.round((Math.min(bounds.z1, Math.max(bounds.z0, z)) - t.originZ) / t.cell);
    return t.heights[Math.min(t.h - 1, j) * t.w + Math.min(t.w - 1, i)];
  };
  const groundAt = (x, z) => {
    const w = THREE.MathUtils.smoothstep(outside(x, z), 0, 450);
    return edgeHeight(x, z) * (1 - w) + regional(x, z) * w;
  };

  const water = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), waterMaterial(PALETTE.water));
  water.position.set(0, district.waterLevel + 0.05, 0);
  scene.add(water);

  const skirt = new THREE.Mesh(skirtGeometry(district, groundAt), withHeightFog(new THREE.MeshLambertMaterial({ vertexColors: true })));
  skirt.receiveShadow = true;
  scene.add(skirt);

  const filler = fillerCity(district, outside, groundAt);
  scene.add(filler);

  const near = createTiles(-1e5, -1e5, 2e5);
  const far = createTiles(-1e5, -1e5, 2e5);
  buildOutside(district, near.at(0, 0), far.at(0, 0), groundAt);
  const meshes = [
    new THREE.Mesh(near.geometries()[0], reachFog(buildingMaterial(atlas, cells), 3.2)),
    new THREE.Mesh(far.geometries()[0], reachFog(buildingMaterial(atlas, cells), 7)),
  ];
  for (const m of meshes) scene.add(m);
  return { groundAt, filler: filler.count };
}

// Rings of ground around the district's edge. The innermost ring is the terrain's own edge, so the two meet without
// a seam; each ring out blends further from the edge heights toward the regional hills, under the bay to the east.
function skirtGeometry(district, groundAt) {
  const t = district.terrain;
  const edge = [];
  const push = (i, j, nx, nz) => edge.push({ x: t.originX + i * t.cell, z: t.originZ + j * t.cell, h: t.heights[j * t.w + i], nx, nz });
  const D = Math.SQRT1_2;
  for (let i = 0; i < t.w - 1; i++) push(i, 0, i === 0 ? -D : 0, i === 0 ? -D : -1);
  for (let j = 0; j < t.h - 1; j++) push(t.w - 1, j, j === 0 ? D : 1, j === 0 ? -D : 0);
  for (let i = t.w - 1; i > 0; i--) push(i, t.h - 1, i === t.w - 1 ? D : 0, i === t.w - 1 ? D : 1);
  for (let j = t.h - 1; j > 0; j--) push(0, j, j === t.h - 1 ? -D : -1, j === t.h - 1 ? D : 0);
  const n = edge.length;
  const pos = new Float32Array(n * RINGS.length * 3);
  const col = new Float32Array(n * RINGS.length * 3);
  const land = new THREE.Color("#b5aa9b");
  const green = new THREE.Color("#94a072");
  const shore = new THREE.Color("#8a958c");
  const c = new THREE.Color();
  RINGS.forEach((o, r) => {
    for (let k = 0; k < n; k++) {
      const e = edge[k];
      const diag = e.nx !== 0 && e.nz !== 0 ? Math.SQRT2 : 1;
      const x = e.x + e.nx * o * diag;
      const z = e.z + e.nz * o * diag;
      const y = r === 0 ? e.h : groundAt(x, z);
      const v = (r * n + k) * 3;
      pos.set([x, y, z], v);
      c.copy(y < 0.5 ? shore : land).lerp(green, hash(Math.floor(x / 90) * 7919 + Math.floor(z / 90)) < 0.12 ? 0.6 : 0);
      c.multiplyScalar(0.95 + 0.08 * hash(k * 31 + r));
      c.toArray(col, v);
    }
  });
  const index = [];
  for (let r = 0; r + 1 < RINGS.length; r++)
    for (let k = 0; k < n; k++) {
      const a = r * n + k, b = r * n + ((k + 1) % n), cc = a + n, d = b + n;
      index.push(a, b, cc, b, d, cc);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Plain blocks of city on the skirt, on the street grid either side of Market St: the north grid turns 9° west of
// north like Powell St, the south grid runs with Market. Heights follow the neighbourhoods around the district.
function fillerCity(district, outside, groundAt) {
  const { bounds } = district;
  const grids = [
    { u: [0.987, -0.158], v: [0.158, 0.987], south: false },
    { u: [0.706, 0.708], v: [-0.708, 0.706], south: true },
  ];
  const LOT = [26, 30];
  const PER = [4, 2];
  const STREET = 21;
  const lots = [];
  const span = 4200;
  for (const g of grids) {
    const blockU = PER[0] * LOT[0] + STREET;
    const blockV = PER[1] * LOT[1] + STREET;
    for (let bu = -span; bu < span; bu += blockU)
      for (let bv = -span; bv < span; bv += blockV)
        for (let i = 0; i < PER[0]; i++)
          for (let j = 0; j < PER[1]; j++) {
            const cu = bu + (i + 0.5) * LOT[0];
            const cv = bv + (j + 0.5) * LOT[1];
            const x = g.u[0] * cu + g.v[0] * cv;
            const z = g.u[1] * cu + g.v[1] * cv;
            const out = outside(x, z);
            if (out < 22 || out > FILLER_REACH || southOfMarket(x, z) > 0 !== g.south || groundAt(x, z) < 1.5) continue;
            if (Math.hypot(x + 331, z + 1519) < 110) continue;
            lots.push({ x, z, g, n: lots.length, out });
          }
  }
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const mesh = new THREE.InstancedMesh(box, withHeightFog(new THREE.MeshLambertMaterial()), lots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  const palette = ["#e8d8bf", "#d9c7ae", "#e6cfc0", "#cfd6cf", "#e9e1cf", "#d4c9bd", "#c9b8a6", "#dcd3c7"];
  lots.forEach((lot, k) => {
    const r = hash(k * 13 + 5);
    let h;
    if (lot.x > bounds.x1) h = Math.hypot(lot.x - 880, lot.z - 260) < 260 && r < 0.45 ? 60 + 120 * hash(k + 9) : 12 + 30 * r;
    else if (lot.x < bounds.x0) h = 10 + 26 * r * r;
    else if (lot.z < bounds.z0) h = 8 + 10 * r;
    else h = 8 + 16 * r;
    const w = LOT[0] * (0.78 + 0.18 * hash(k + 1));
    const d = LOT[1] * (0.78 + 0.18 * hash(k + 2));
    const y = groundAt(lot.x, lot.z) - 3;
    q.setFromAxisAngle(up, -Math.atan2(lot.g.u[1], lot.g.u[0]));
    m.compose(new THREE.Vector3(lot.x, y, lot.z), q, new THREE.Vector3(w, h + 3, d));
    mesh.setMatrixAt(k, m);
    mesh.setColorAt(k, c.set(palette[Math.floor(hash(k + 3) * palette.length)]));
  });
  mesh.receiveShadow = true;
  return mesh;
}
