// The district as meshes, and everything around it. Terrain tiles wear a 1 px/m ground mask that the terrain
// shader turns into asphalt, sidewalk and park. Buildings, landmarks, kerbs, road paint and cable-car tracks are
// merged per tile and drawn with the facade atlas. Light, sky, the edge of the city and the street furniture come
// from their own modules; update(camera) moves the shadow box and the sky and culls tiles the fog has swallowed.
import * as THREE from "three";
import { signedArea } from "./collision.js";
import { createFurniture, trackStrips } from "./furniture.js";
import { sampleGradient, sampleHeight } from "./ground.js";
import { artData } from "./art.js";
import { buildLandmarks as buildDistrictLandmarks } from "./landmarks.js";
import { createLighting } from "./lighting.js";
import { FOG, PALETTE, STYLES, facadeFor, hash } from "./look.js";
import { ROOF, createTiles, look } from "./mesh-builder.js";
import { offsetLine, trimLine } from "./lines.js";
import { createScenery } from "./scenery.js";
import { buildStreets, createBlockLookup } from "./streets.js";
import { buildBuildings } from "./sf/buildings.js";
import { buildGround } from "./sf/ground.js";
import { buildLandmarks } from "./sf/landmarks.js";
import { buildTrees } from "./sf/trees.js";
import { setGroundField } from "./sf/tsl-common.js";
import { buildingMaterial, terrainMaterial } from "./shading.js";

export { PALETTE } from "./look.js";
export const VIEW = FOG.far;
const TILE = 275;
const TERRAIN_TILES = 4;
const REFLECT = { glass: 1, ribbon: 0.55, salesforce: 1, pyramid: 0.3 };

// station: the transfer station's site (dispatch.js stationSite); the buildings and street furniture there give way.
// keepOut(x, z): where no street furniture may stand.
export function buildCity(district, scene, { station = null, keepOut = () => false } = {}) {
  const t0 = performance.now();
  const art = artData();
  const lighting = createLighting(scene);
  const ground = groundMask(district);
  const d = district.bounds;
  const inDistrict = (x, z) => x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1;
  // The district's 4 m ground where the truck drives, the art's 8 m ground past it.
  const groundAt = (x, z) => (!art || inDistrict(x, z) ? sampleHeight(district.terrain, x, z) : sampleHeight(art.terrain, x, z));
  if (art) setGroundField(art.terrain);
  const tiles = [];
  const parts = [];

  const sfGround = art ? buildGround(art, district, scene, { groundAt }) : { drawn: false };
  parts.push(sfGround);
  if (!sfGround.drawn) {
    const terrain = terrainMaterial(ground.texture, { asphalt: PALETTE.asphalt, asphaltWorn: PALETTE.asphaltWorn, sidewalk: PALETTE.sidewalk, park: PALETTE.park });
    for (const geometry of terrainTiles(district)) {
      const mesh = new THREE.Mesh(geometry, terrain);
      mesh.receiveShadow = true;
      scene.add(mesh);
      tiles.push(mesh);
    }
  }

  // Everything stands on the ground as drawn, which leans the art's ground onto the district's at its edge.
  const placeAt = sfGround.heightAt ?? groundAt;
  const sfLandmarks = art ? buildLandmarks(art, scene, { groundAt: placeAt }) : { drawn: false, covers: new Set() };
  const covers = new Set(sfLandmarks.covers);
  art?.buildings.forEach((b, i) => station?.covers(b.ring) && covers.add(i));
  const sfBuildings = art ? buildBuildings(art, scene, { groundAt: placeAt, covers }) : { drawn: false };
  parts.push(sfLandmarks, sfBuildings);

  const built = createTiles(district.bounds.x0, district.bounds.z0, TILE);
  if (!sfBuildings.drawn) {
    const landmarks = sfLandmarks.drawn ? { replaces: new Set(), restyle: new Map() } : buildDistrictLandmarks(district, built.at);
    district.buildings.forEach((bld, n) => {
      if (!landmarks.replaces.has(n)) building(district, bld, n, built.at, landmarks.restyle.get(n));
    });
  }
  if (!sfGround.drawn) {
    const kerbLook = look(PALETTE.kerb);
    for (const ring of district.blocks) kerb(ring, district.terrain, built.at, kerbLook);
  }
  const looks = new Map();
  const lookOf = (colour) => looks.get(colour) ?? looks.set(colour, look(colour)).get(colour);
  // Paint stays off the curb islands that are drawn: the art's when the ported ground draws them.
  const blockAt = art && sfGround.drawn ? createBlockLookup(art.blocks) : null;
  const onRoad = blockAt ? (x, z) => !blockAt(x, z) : ground.onRoad;
  for (const m of [...markings(district), ...trackStrips(district)]) paint(m, district.terrain, built.at, lookOf(m.colour), m.clip === false ? null : onRoad);

  const facades = buildingMaterial();
  let triangles = 0;
  for (const geometry of built.geometries()) {
    const mesh = new THREE.Mesh(geometry, facades);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    tiles.push(mesh);
    triangles += geometry.index.count / 3;
  }

  if (!sfGround.drawn) createScenery(district, scene);
  const sfTrees = art ? buildTrees(art, scene, { groundAt: placeAt, keepOut }) : { drawn: false };
  parts.push(sfTrees);
  const streets = art ? buildStreets(art, scene, { groundAt: placeAt, district, keepOut: (x, z) => keepOut(x, z) || Boolean(station?.inside(x, z)) }) : { drawn: false };
  const furniture = createFurniture(district, scene, ground, { trees: !sfTrees.drawn, lights: !streets.drawn });

  // A tile shows while the fog at its highest point has not yet hidden it.
  const reach = tiles.map((m) => {
    m.geometry.computeBoundingBox();
    m.geometry.computeBoundingSphere();
    const top = Math.max(0, m.geometry.boundingBox.max.y);
    return { sphere: m.geometry.boundingSphere, far: FOG.far * (1 + top / FOG.lift) };
  });
  return {
    buildMs: Math.round(performance.now() - t0),
    tileTriangles: triangles,
    tiles: tiles.length,
    furniture: furniture.counts,
    // The traffic signal heads' lamps (streets.js), for the live lights.
    signals: streets.signals ?? [],
    art: { ground: sfGround.stats, buildings: sfBuildings.stats, landmarks: sfLandmarks.stats, trees: sfTrees.stats, streets: streets.stats },
    update(camera) {
      lighting.update(camera, placeAt);
      for (const p of parts) p.update?.(camera);
      for (let k = 0; k < tiles.length; k++) {
        const { sphere, far } = reach[k];
        tiles[k].visible = sphere.center.distanceTo(camera.position) - sphere.radius < far;
      }
    },
  };
}

// The ground mask at 1 px/m: red is the surface (0 street, 128 sidewalk, 255 park), green is the soft shade
// buildings throw on the sidewalk at their feet. onRoad(x, z) reads the same pixels.
function groundMask(d) {
  const { x0, z0, x1, z1 } = d.bounds;
  const w = Math.ceil(x1 - x0);
  const h = Math.ceil(z1 - z0);
  const draw = (paintRings) => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    ctx.translate(-x0, -z0);
    paintRings(ctx);
    return ctx.getImageData(0, 0, w, h).data;
  };
  const rings = (ctx, list, colour) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (const r of list) {
      ctx.moveTo(r[0], r[1]);
      for (let k = 2; k < r.length; k += 2) ctx.lineTo(r[k], r[k + 1]);
      ctx.closePath();
    }
    ctx.fill("evenodd");
  };
  const surface = draw((ctx) => {
    rings(ctx, d.blocks, "rgb(128,128,128)");
    rings(ctx, d.parks, "#fff");
  });
  const shade = draw((ctx) => {
    ctx.filter = "blur(1.6px)";
    rings(ctx, d.buildings.map((b) => b.ring), "#fff");
  });
  const data = new Uint8Array(w * h * 2);
  for (let k = 0; k < w * h; k++) {
    data[2 * k] = surface[4 * k];
    data[2 * k + 1] = shade[4 * k];
  }
  const texture = new THREE.DataTexture(data, w, h, THREE.RGFormat, THREE.UnsignedByteType);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  texture.unpackAlignment = 2;
  texture.needsUpdate = true;
  const at = (x, z) => {
    const i = Math.floor(x - x0);
    const j = Math.floor(z - z0);
    return i < 0 || j < 0 || i >= w || j >= h ? -1 : j * w + i;
  };
  return {
    texture,
    onRoad: (x, z) => {
      const k = at(x, z);
      return k < 0 || data[2 * k] < 64;
    },
    surfaceAt: (x, z) => {
      const k = at(x, z);
      return k < 0 ? 0 : data[2 * k];
    },
    shadeAt: (x, z) => {
      const k = at(x, z);
      return k < 0 ? 0 : data[2 * k + 1];
    },
  };
}

// Walls from below the lowest ground under the footprint to the roof, and a flat roof. The facade style comes from
// the neighbourhood and the building's type and height.
function building(d, bld, n, at, restyle) {
  const ring = bld.ring;
  const count = ring.length / 2;
  if (count < 3) return;
  let cx = 0;
  let cz = 0;
  let low = Infinity;
  for (let k = 0; k < ring.length; k += 2) {
    cx += ring[k];
    cz += ring[k + 1];
    low = Math.min(low, sampleHeight(d.terrain, ring[k], ring[k + 1]));
  }
  cx /= count;
  cz /= count;
  const f = { ...facadeFor(d.types[bld.type], d.palettes[bld.palette], cx, cz, bld.height, n), ...restyle };
  const style = STYLES[f.style];
  const b = at(cx, cz);
  const wall = new THREE.Color(f.wall).multiplyScalar(0.93 + hash(n + 7919) * 0.12);
  const walls = look(wall, { trim: f.trim, cell: style.cell, reflect: REFLECT[f.style] ?? 0.2, cornice: style.cornice, top: bld.height / style.floor });
  const y0 = Math.min(bld.base, low) - 0.4;
  const y1 = bld.base + bld.height;
  const s = Math.sign(signedArea(ring));
  const vOf = (y) => (y - bld.base) / style.floor;
  // Each wall starts its bays where the last one ended, so windows run on round a corner.
  let along = hash(n + 31) * style.bay;
  for (let i = 0; i < count; i++) {
    const j = (i + 1) % count;
    const ax = ring[2 * i], az = ring[2 * i + 1], bx = ring[2 * j], bz = ring[2 * j + 1];
    const ex = bx - ax, ez = bz - az;
    const len = Math.hypot(ex, ez);
    if (len < 0.05) continue;
    const u0 = along / style.bay;
    const u1 = (along + len) / style.bay;
    along += len;
    b.quad(
      [
        [ax, y0, az, u0, vOf(y0)],
        [bx, y0, bz, u1, vOf(y0)],
        [bx, y1, bz, u1, vOf(y1)],
        [ax, y1, az, u0, vOf(y1)],
      ],
      [(s * ez) / len, 0, (-s * ex) / len],
      walls,
    );
  }
  const contour = [];
  for (let i = 0; i < count; i++) contour.push(new THREE.Vector2(ring[2 * i], ring[2 * i + 1]));
  const roof = look(new THREE.Color(style.roof).lerp(wall, 0.2), { cell: ROOF });
  b.polygon(
    contour.map((p) => [p.x, y1, p.y]),
    THREE.ShapeUtils.triangulateShape(contour, []).flat(),
    [0, 1, 0],
    roof,
  );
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

// A kerb: a 15 cm face and a 35 cm top strip just inside a block's outline, following the ground.
function kerb(ring, terrain, at, kerbLook) {
  const s = Math.sign(signedArea(ring));
  const n = ring.length / 2;
  const b = at(ring[0], ring[1]);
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
      b.quad(
        [
          [p0.x, p0.g - 0.1, p0.z],
          [p1.x, p1.g - 0.1, p1.z],
          [p1.x, p1.g + 0.15, p1.z],
          [p0.x, p0.g + 0.15, p0.z],
        ],
        [nx, 0, nz],
        kerbLook,
        0.8,
      );
      b.quad(
        [
          [p0.x, p0.g + 0.15, p0.z],
          [p1.x, p1.g + 0.15, p1.z],
          [p1.ix, p1.g + 0.15, p1.iz],
          [p0.ix, p0.g + 0.15, p0.iz],
        ],
        [0, 1, 0],
        kerbLook,
      );
    }
  }
}

// A strip draped `lift` over the ground in pieces of at most 3 m, skipping the gaps of a dash pattern and, when
// `onRoad` is given, any piece that would land off the street.
function paint({ pts, width, dash, lift = 0.04 }, terrain, at, paintLook, onRoad) {
  const b = at(pts[0], pts[1]);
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
      const clear = (t) => onRoad(ax + ux * t, az + uz * t);
      if (drawing && (!onRoad || (clear(s) && clear(s + step / 2) && clear(s + step)))) {
        const [p0, p1, q0, q1] = [s, s + step].flatMap((t) => {
          const x = ax + ux * t, z = az + uz * t;
          return [
            [x - hx, z - hz],
            [x + hx, z + hz],
          ];
        });
        b.quad([p0, q0, q1, p1].map(([x, z]) => [x, sampleHeight(terrain, x, z) + lift, z]), [0, 1, 0], paintLook);
      }
      s += step;
      phase = (phase + step) % (on + off);
    }
  }
}
