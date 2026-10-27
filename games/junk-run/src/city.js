// The district as meshes: terrain tiles wearing one painted ground map (asphalt, sidewalks, parks), and per-tile
// merged geometry for buildings, kerbs and road paint. Every tile is one draw; tiles beyond VIEW metres hide.
import * as THREE from "three";
import { signedArea } from "./collision.js";
import { sampleGradient, sampleHeight } from "./ground.js";

export const VIEW = 720;
const TILE = 275;
const TERRAIN_TILES = 4;
const GROUND_PX_PER_M = 1.9;
const FLOOR = 3.6; // m per storey in the window pattern
const BAY = 3.4; // m per window bay

export const PALETTE = {
  fog: "#e9cfb4",
  zenith: "#7fb2de",
  asphalt: "#6b6461",
  sidewalk: "#d5c8b3",
  park: "#8cb35c",
  kerb: "#e7ddcc",
  water: "#6c9bb0",
  yellow: "#efc23d",
  white: "#f4efe6",
};

// Facade colours by the source's neighbourhood palette names (slop-sanfrancisco tools/building-rules.json).
const FACADES = {
  victorian: ["#e9c9a1", "#b9d4c3", "#dca9a0", "#c9c2e0", "#f1e1b6", "#a9c6d8"],
  "north-beach": ["#ead6b6", "#dab48b", "#cfa27c", "#e8c8a0"],
  chinatown: ["#d98d6b", "#e4c08c", "#c0675a", "#ead9af"],
  downtown: ["#d9d2c3", "#c5c9cb", "#bdb3a3", "#e2d8c3", "#a9b8c2"],
  soma: ["#c07b5f", "#cc9c74", "#9e9488", "#d6c6a9", "#b58a6d"],
};
const TOWER = ["#9cb2c1", "#aebfc8", "#8aa1b3", "#c4cdd1"];

const hash = (n) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};

export function buildCity(district, scene) {
  const t0 = performance.now();
  const groundMap = paintGround(district);
  const windows = windowTexture();
  const tiles = [];

  const terrainMaterial = new THREE.MeshLambertMaterial({ map: groundMap });
  for (const geometry of terrainTiles(district)) {
    const mesh = new THREE.Mesh(geometry, terrainMaterial);
    mesh.receiveShadow = true;
    scene.add(mesh);
    tiles.push(mesh);
  }

  const buildingMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, map: windows, shadowSide: THREE.DoubleSide });
  let triangles = 0;
  for (const geometry of buildingTiles(district)) {
    const mesh = new THREE.Mesh(geometry, buildingMaterial);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    tiles.push(mesh);
    triangles += geometry.attributes.position.count / 3;
  }

  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: PALETTE.water }),
  );
  water.position.set(0, district.waterLevel + 0.05, 0);
  water.receiveShadow = true;
  scene.add(water);

  const sky = skyDome();
  scene.add(sky);

  const centres = tiles.map((m) => {
    m.geometry.computeBoundingSphere();
    return m.geometry.boundingSphere;
  });
  return {
    buildMs: Math.round(performance.now() - t0),
    tileTriangles: triangles,
    tiles: tiles.length,
    update(camera) {
      sky.position.copy(camera.position);
      for (let k = 0; k < tiles.length; k++) {
        const s = centres[k];
        tiles[k].visible = s.center.distanceTo(camera.position) - s.radius < VIEW;
      }
    },
  };
}

function skyDome() {
  const geometry = new THREE.SphereGeometry(1800, 32, 16);
  const horizon = new THREE.Color(PALETTE.fog);
  const zenith = new THREE.Color(PALETTE.zenith);
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const up = Math.max(0, pos.getY(i) / 1800);
    c.copy(horizon).lerp(zenith, Math.pow(up, 0.55));
    c.toArray(colors, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

// Ground colour for the whole district on one canvas, in world metres.
function paintGround(d) {
  const { x0, z0, x1, z1 } = d.bounds;
  const w = Math.min(8192, Math.round((x1 - x0) * GROUND_PX_PER_M));
  const h = Math.min(8192, Math.round((z1 - z0) * GROUND_PX_PER_M));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(w / (x1 - x0), 0, 0, h / (z1 - z0), (-x0 * w) / (x1 - x0), (-z0 * h) / (z1 - z0));
  ctx.fillStyle = PALETTE.asphalt;
  ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
  const fillRings = (rings, colour) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (const r of rings) {
      ctx.moveTo(r[0], r[1]);
      for (let k = 2; k < r.length; k += 2) ctx.lineTo(r[k], r[k + 1]);
      ctx.closePath();
    }
    ctx.fill("evenodd");
  };
  fillRings(d.blocks, PALETTE.sidewalk);
  fillRings(d.parks, PALETTE.park);

  const texture = new THREE.CanvasTexture(canvas);
  texture.flipY = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  return texture;
}

// Road paint as strips in world metres: double yellow down two-way streets, dashed lane lines, and crosswalks
// where a street enters a junction. Paint stays back from junctions by half the widest crossing street.
function markings(d) {
  const ALLEY = 32;
  const links = d.roads.links;
  const ends = new Map();
  links.forEach((l, i) => {
    for (const n of [l.a, l.b]) ends.set(n, [...(ends.get(n) ?? []), i]);
  });
  const setback = (node, self) => {
    const others = ends.get(node).filter((j) => j !== self);
    return others.length < 2 ? 0 : Math.max(...others.map((j) => links[j].width)) / 2 + 1.8;
  };
  const out = [];
  links.forEach((l, i) => {
    if (l.flags & ALLEY || l.width < 9) return;
    const back = [setback(l.a, i), setback(l.b, i)];
    const pts = trimLine(l.pts, back[0] + 3, back[1] + 3);
    if (pts.length >= 4) {
      const lanes = Math.min(6, Math.max(1, Math.round(l.width / 3.6)));
      if (l.oneway === 0) {
        out.push({ pts: offsetLine(pts, 0.16), width: 0.12, colour: PALETTE.yellow });
        out.push({ pts: offsetLine(pts, -0.16), width: 0.12, colour: PALETTE.yellow });
        for (let k = 1; k < lanes / 2; k++)
          for (const side of [1, -1]) out.push({ pts: offsetLine(pts, (side * k * l.width) / lanes), width: 0.15, colour: PALETTE.white, dash: [3, 6] });
      } else {
        for (let k = 1; k < lanes; k++) out.push({ pts: offsetLine(pts, -l.width / 2 + (k * l.width) / lanes), width: 0.15, colour: PALETTE.white, dash: [3, 6] });
      }
    }
    for (const [node, d0] of [[l.a, back[0]], [l.b, back[1]]]) {
      if (d0 === 0) continue;
      const p = l.pts;
      const [nx, nz, qx, qz] = node === l.a ? [p[0], p[1], p[2], p[3]] : [p[p.length - 2], p[p.length - 1], p[p.length - 4], p[p.length - 3]];
      const len = Math.hypot(qx - nx, qz - nz);
      if (len < d0 + 2) continue;
      const ux = (qx - nx) / len, uz = (qz - nz) / len;
      const half = l.width / 2 - 0.4;
      for (let w = -half; w < half; w += 1.2) {
        const cx = nx + ux * d0 - uz * (w + 0.3), cz = nz + uz * d0 + ux * (w + 0.3);
        out.push({ pts: [cx - ux * 1.5, cz - uz * 1.5, cx + ux * 1.5, cz + uz * 1.5], width: 0.6, colour: PALETTE.white });
      }
    }
  });
  return out;
}

// The polyline with `a` metres cut from its start and `b` from its end.
function trimLine(pts, a, b) {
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

function offsetLine(pts, d) {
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

function windowTexture() {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, size, size);
  const glass = ctx.createLinearGradient(0, 14, 0, 50);
  glass.addColorStop(0, "#b9c9d3");
  glass.addColorStop(1, "#6f8191");
  ctx.fillStyle = glass;
  ctx.fillRect(15, 14, 34, 36);
  ctx.fillStyle = "#f3eee4";
  ctx.fillRect(31, 14, 2, 36);
  ctx.fillRect(12, 50, 40, 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function terrainTiles(d) {
  const t = d.terrain;
  const W = d.bounds.x1 - d.bounds.x0;
  const H = d.bounds.z1 - d.bounds.z0;
  const out = [];
  const grad = { x: 0, z: 0 };
  const stepI = Math.ceil((t.w - 1) / TERRAIN_TILES);
  const stepJ = Math.ceil((t.h - 1) / TERRAIN_TILES);
  for (let tj = 0; tj < t.h - 1; tj += stepJ)
    for (let ti = 0; ti < t.w - 1; ti += stepI) {
      const ni = Math.min(stepI, t.w - 1 - ti) + 1;
      const nj = Math.min(stepJ, t.h - 1 - tj) + 1;
      const pos = new Float32Array(ni * nj * 3);
      const nor = new Float32Array(ni * nj * 3);
      const uv = new Float32Array(ni * nj * 2);
      for (let j = 0; j < nj; j++)
        for (let i = 0; i < ni; i++) {
          const k = j * ni + i;
          const x = t.originX + (ti + i) * t.cell;
          const z = t.originZ + (tj + j) * t.cell;
          pos[3 * k] = x;
          pos[3 * k + 1] = t.heights[(tj + j) * t.w + ti + i];
          pos[3 * k + 2] = z;
          sampleGradient(t, x, z, grad);
          const len = Math.hypot(grad.x, 1, grad.z);
          nor[3 * k] = -grad.x / len;
          nor[3 * k + 1] = 1 / len;
          nor[3 * k + 2] = -grad.z / len;
          uv[2 * k] = (x - d.bounds.x0) / W;
          uv[2 * k + 1] = (z - d.bounds.z0) / H;
        }
      const index = [];
      for (let j = 0; j < nj - 1; j++)
        for (let i = 0; i < ni - 1; i++) {
          const a = j * ni + i;
          index.push(a, a + ni, a + 1, a + 1, a + ni, a + ni + 1);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
      g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      g.setIndex(index);
      out.push(g);
    }
  return out;
}

// Non-indexed triangles grouped by tile: walls, roofs and kerbs share one material.
function buildingTiles(d) {
  const buckets = new Map();
  const bucket = (x, z) => {
    const key = `${Math.floor((x - d.bounds.x0) / TILE)},${Math.floor((z - d.bounds.z0) / TILE)}`;
    if (!buckets.has(key)) buckets.set(key, { pos: [], nor: [], col: [], uv: [] });
    return buckets.get(key);
  };
  const c = new THREE.Color();
  // A quad of [x, y, z, u, v, shade] corners, wound so its front faces along (nx, ny, nz).
  const quad = (b, corners, nx, ny, nz) => {
    const [p, q, r] = corners;
    const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2];
    const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2];
    const facing = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz;
    const order = corners.length === 3 ? (facing >= 0 ? [0, 1, 2] : [0, 2, 1]) : facing >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const k of order) {
      const [x, y, z, u, v, shade] = corners[k];
      b.pos.push(x, y, z);
      b.nor.push(nx, ny, nz);
      b.col.push(c.r * shade, c.g * shade, c.b * shade);
      b.uv.push(u, v);
    }
  };

  d.buildings.forEach((bld, n) => {
    const ring = bld.ring;
    const count = ring.length / 2;
    if (count < 3) return;
    let cx = 0;
    let cz = 0;
    for (let k = 0; k < ring.length; k += 2) {
      cx += ring[k];
      cz += ring[k + 1];
    }
    const b = bucket(cx / count, cz / count);
    const type = d.types[bld.type];
    const set = type === "tower" ? TOWER : FACADES[d.palettes[bld.palette]] ?? FACADES.downtown;
    c.set(set[Math.floor(hash(n) * set.length)]).multiplyScalar(0.88 + hash(n + 7919) * 0.24);
    const y0 = bld.base - 1.5;
    const y1 = bld.base + bld.height;
    const s = Math.sign(signedArea(ring));
    let along = 0;
    const vTop = (y1 - bld.base) / FLOOR;
    const vBot = (y0 - bld.base) / FLOOR;
    for (let i = 0; i < count; i++) {
      const j = (i + 1) % count;
      const ax = ring[2 * i], az = ring[2 * i + 1], bx = ring[2 * j], bz = ring[2 * j + 1];
      const ex = bx - ax, ez = bz - az;
      const len = Math.hypot(ex, ez);
      if (len < 0.05) continue;
      const nx = (s * ez) / len, nz = (-s * ex) / len;
      const u0 = along / BAY;
      const u1 = (along + len) / BAY;
      along += len;
      quad(
        b,
        [
          [ax, y0, az, u0, vBot, 0.78],
          [bx, y0, bz, u1, vBot, 0.78],
          [bx, y1, bz, u1, vTop, 1],
          [ax, y1, az, u0, vTop, 1],
        ],
        nx,
        0,
        nz,
      );
    }
    const contour = [];
    for (let i = 0; i < count; i++) contour.push(new THREE.Vector2(ring[2 * i], ring[2 * i + 1]));
    const faces = THREE.ShapeUtils.triangulateShape(contour, []);
    c.multiplyScalar(0.72);
    for (const f of faces) quad(b, f.map((k) => [contour[k].x, y1, contour[k].y, 0.02, 0.02, 1]), 0, 1, 0);
  });

  c.set(PALETTE.kerb);
  for (const ring of d.blocks) kerb(ring, d.terrain, bucket, quad);
  const onRoad = roadMask(d);
  for (const m of markings(d)) {
    c.set(m.colour);
    paint(m, d.terrain, bucket, quad, onRoad);
  }

  return [...buckets.values()].map((b) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(b.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(b.nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(b.col, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(b.uv, 2));
    return g;
  });
}

// A kerb: a 15 cm face and a 35 cm top strip just inside a block's outline, following the ground.
function kerb(ring, terrain, bucket, quad) {
  const s = Math.sign(signedArea(ring));
  const n = ring.length / 2;
  const b = bucket(ring[0], ring[1]);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const ax = ring[2 * i], az = ring[2 * i + 1];
    const ex = ring[2 * j] - ax, ez = ring[2 * j + 1] - az;
    const len = Math.hypot(ex, ez);
    if (len < 0.05) continue;
    const nx = (s * ez) / len, nz = (-s * ex) / len;
    const steps = Math.ceil(len / 4);
    for (let k = 0; k < steps; k++) {
      const [p0, p1] = [k / steps, (k + 1) / steps].map((f) => {
        const x = ax + ex * f, z = az + ez * f;
        return { x, z, g: sampleHeight(terrain, x, z), ix: x - nx * 0.35, iz: z - nz * 0.35 };
      });
      const face = [
        [p0.x, p0.g - 0.1, p0.z, 0.02, 0.02, 0.85],
        [p1.x, p1.g - 0.1, p1.z, 0.02, 0.02, 0.85],
        [p1.x, p1.g + 0.15, p1.z, 0.02, 0.02, 0.85],
        [p0.x, p0.g + 0.15, p0.z, 0.02, 0.02, 0.85],
      ];
      quad(b, face, nx, 0, nz);
      const top = [
        [p0.x, p0.g + 0.15, p0.z, 0.02, 0.02, 1],
        [p1.x, p1.g + 0.15, p1.z, 0.02, 0.02, 1],
        [p1.ix, p1.g + 0.15, p1.iz, 0.02, 0.02, 1],
        [p0.ix, p0.g + 0.15, p0.iz, 0.02, 0.02, 1],
      ];
      quad(b, top, 0, 1, 0);
    }
  }
}

// Whether a point is street rather than sidewalk or park: the blocks rasterised at 1 m. Two carriageways of one
// street can each carry the full street width, so lane lines offset from one can land on the sidewalk.
function roadMask(d) {
  const { x0, z0, x1, z1 } = d.bounds;
  const w = Math.ceil(x1 - x0);
  const h = Math.ceil(z1 - z0);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.translate(-x0, -z0);
  ctx.beginPath();
  for (const r of [...d.blocks, ...d.parks]) {
    ctx.moveTo(r[0], r[1]);
    for (let k = 2; k < r.length; k += 2) ctx.lineTo(r[k], r[k + 1]);
    ctx.closePath();
  }
  ctx.fill("evenodd");
  const alpha = ctx.getImageData(0, 0, w, h).data;
  return (x, z) => {
    const i = Math.floor(x - x0);
    const j = Math.floor(z - z0);
    return i < 0 || j < 0 || i >= w || j >= h || alpha[(j * w + i) * 4 + 3] < 128;
  };
}

// A paint strip draped 4 cm over the ground in pieces of at most 3 m, skipping the gaps of a dash pattern.
function paint({ pts, width, dash }, terrain, bucket, quad, onRoad) {
  const b = bucket(pts[0], pts[1]);
  const [on, off] = dash ?? [Infinity, 0];
  let phase = 0;
  for (let k = 2; k < pts.length; k += 2) {
    const ax = pts[k - 2], az = pts[k - 1];
    const ex = pts[k] - ax, ez = pts[k + 1] - az;
    const len = Math.hypot(ex, ez);
    if (len < 0.01) continue;
    const ux = ex / len, uz = ez / len;
    const hx = (-uz * width) / 2, hz = (ux * width) / 2;
    let s = 0;
    while (s < len - 1e-6) {
      const drawing = phase < on;
      const step = Math.min(len - s, drawing ? Math.min(3, on - phase) : on + off - phase);
      const mid = s + step / 2;
      if (drawing && onRoad(ax + ux * mid, az + uz * mid)) {
        const corners = [s, s + step].flatMap((t) => {
          const x = ax + ux * t, z = az + uz * t;
          return [
            [x - hx, z - hz],
            [x + hx, z + hz],
          ];
        });
        const lift = (x, z) => sampleHeight(terrain, x, z) + 0.04;
        const [p0, p1, q0, q1] = corners;
        quad(b, [[...p0], [...q0], [...q1], [...p1]].map(([x, z]) => [x, lift(x, z), z, 0.02, 0.02, 1]), 0, 1, 0);
      }
      s += step;
      phase = (phase + step) % (on + off);
    }
  }
}
