// Ports slop-sanfrancisco js/sf-ground.js and the mesh layout of js/terrain-mesh.js (MIT, see NOTICE.md): the bay at the
// water level, the terrain surface over the whole art box, every curb island as a sidewalk draped CURB_H above the
// terrain behind granite curb faces (js/drape.js), lawn on the blocks that are mostly park, and the piers.
// Changed from the source: the terrain is static, in regions rather than camera-driven levels. Inside the district it
// is the truck's own 4 m height field, vertex for vertex; a 4 m ring out to the edge of the 1 m ground mask leans the
// art's 8 m ground onto the district's at the join; past that the art's ground at 8 m near the city and 16 m beyond.
// Each tile hangs skirts from its edges to hide the cracks where levels meet. The district keeps its own vertices on
// the water (the truck can drive there); elsewhere the bay's vertices drop under it into a seawall, as in the source.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { sampleHeight } from "../ground.js";
import { densify, polygon, wall } from "./drape.js";
import { createTerrainMaterial, createWaterMaterial, islandMaterial, maskTexture, pierMaterial } from "./ground-materials.js";

const CURB_H = 0.15; // San Francisco curb height: sidewalks and curb islands stand this far above the roadway
const CURB_BURY = 0.3; // curb faces reach this far below the road surface
const OUTLINE_STEP = 4; // metres between outline points, so curbs follow the grade of the district's 4 m ground
const OUTER_OUTLINE_STEP = 8; // and of the art's 8 m ground past the 1 m mask
const TILE = 512;
const OUTER_TILE = 1024;
const JOIN = 48; // metres outside the district over which the art's ground leans onto the district's
const WATER_DROP = 4;
const NEAR_OUTER = 600; // outer tiles this close to the 1 m mask's box keep 8 m between vertices, farther ones 16 m

export function buildGround(art, district, scene) {
  const t0 = performance.now();
  const d = district.bounds;
  const D = district.terrain;
  const water = district.waterLevel;
  const fineBox = { x0: art.mask.originX, z0: art.mask.originZ, x1: art.mask.originX + art.mask.w, z1: art.mask.originZ + art.mask.h };
  const box = art.box;

  // The drawn ground before the seawall: the district's own heights inside it, the art's outside leaning onto the
  // district's edge across JOIN metres.
  const heightAt = (x, z) => {
    if (x >= d.x0 && x <= d.x1 && z >= d.z0 && z <= d.z1) return sampleHeight(D, x, z);
    const cx = Math.min(d.x1, Math.max(d.x0, x));
    const cz = Math.min(d.z1, Math.max(d.z0, z));
    const out = Math.hypot(x - cx, z - cz);
    const lean = out >= JOIN ? 0 : 1 - smooth(out / JOIN);
    return sampleHeight(art.terrain, x, z) + lean * (sampleHeight(D, cx, cz) - sampleHeight(art.terrain, cx, cz));
  };
  const normalAt = (x, z, o) => {
    const e = D.cell;
    const gx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e);
    const gz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
    const len = Math.hypot(gx, 1, gz);
    o.x = -gx / len;
    o.y = 1 / len;
    o.z = -gz / len;
    return o;
  };

  const fineMask = maskTexture(art.mask);
  const coarseMask = maskTexture(art.coarseMask);
  const terrainMaterials = { fine: createTerrainMaterial(fineMask, art.mask), coarse: createTerrainMaterial(coarseMask, art.coarseMask) };

  // The terrain's regions: [rect, metres between vertices, mask, inside the district].
  const strips = (outer, inner) => [
    { x0: outer.x0, z0: outer.z0, x1: outer.x1, z1: inner.z0 },
    { x0: outer.x0, z0: inner.z1, x1: outer.x1, z1: outer.z1 },
    { x0: outer.x0, z0: inner.z0, x1: inner.x0, z1: inner.z1 },
    { x0: inner.x1, z0: inner.z0, x1: outer.x1, z1: inner.z1 },
  ];
  const regions = [
    { rect: d, step: D.cell, mask: "fine", district: true },
    ...strips(fineBox, d).map((rect) => ({ rect, step: 4, mask: "fine", district: false })),
    ...strips(box, fineBox).map((rect) => ({ rect, step: 8, mask: "coarse", district: false, outer: true })),
  ];
  const group = new THREE.Group();
  group.name = "SFGround";
  let terrainTris = 0;
  let tiles = 0;
  for (const r of regions) {
    const size = r.outer ? OUTER_TILE : TILE;
    for (let z0 = r.rect.z0; z0 < r.rect.z1; z0 += size)
      for (let x0 = r.rect.x0; x0 < r.rect.x1; x0 += size) {
        const t = { x0, z0, x1: Math.min(r.rect.x1, x0 + size), z1: Math.min(r.rect.z1, z0 + size) };
        const coarse = r.outer && rectDistance(t, fineBox) > NEAR_OUTER && (t.x1 - t.x0) % 16 === 0 && (t.z1 - t.z0) % 16 === 0;
        const step = coarse ? 16 : r.step;
        const yAt = r.district
          ? (x, z) => D.heights[Math.round((z - D.originZ) / D.cell) * D.w + Math.round((x - D.originX) / D.cell)]
          : (x, z) => {
              const y = heightAt(x, z);
              return y > water + 0.05 ? y : water - WATER_DROP;
            };
        const g = terrainTile(t, step, yAt, normalAt, r.district ? null : water);
        if (!g) continue;
        const mesh = new THREE.Mesh(g, terrainMaterials[r.mask]);
        mesh.name = "SFTerrainTile";
        mesh.receiveShadow = true;
        group.add(mesh);
        terrainTris += g.index.count / 3;
        tiles++;
      }
  }

  // The bay, just over the district's lowest ground so the waterfront cells sit under it.
  const bay = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), createWaterMaterial());
  bay.position.y = water + 0.03;
  bay.name = "SFBay";
  bay.receiveShadow = true;
  group.add(bay);

  // Curb islands: sidewalk tops draped CURB_H above the terrain and granite faces down into the roadway, merged per
  // cell; blocks that are mostly park (and are not traffic islands) are lawn on top.
  const island = islandMaterial();
  const parkShare = parkCover(art.parks);
  const cells = new Map();
  let islandTris = 0;
  for (const b of art.blocks) {
    const ring = toPoints(b.ring);
    if (ring.length < 3) continue;
    const bb = bounds(ring);
    const inner = bb.x0 >= fineBox.x0 && bb.x1 <= fineBox.x1 && bb.z0 >= fineBox.z0 && bb.z1 <= fineBox.z1;
    const size = inner ? TILE : OUTER_TILE;
    const key = `${Math.floor((bb.x0 + bb.x1) / 2 / size)},${Math.floor((bb.z0 + bb.z1) / 2 / size)},${size}`;
    let c = cells.get(key);
    if (!c) cells.set(key, (c = { pos: [], nrm: [], idx: [], lawn: [] }));
    const from = c.pos.length / 3;
    const dense = densify(ring, inner ? OUTLINE_STEP : OUTER_OUTLINE_STEP);
    polygon(dense, heightAt, normalAt, CURB_H, c, inner ? D.cell : art.terrain.cell);
    wall(dense, heightAt, -CURB_BURY, CURB_H, c);
    const lawn = !b.island && parkShare(ring, bb) > 0.5 ? 1 : 0;
    for (let k = from; k < c.pos.length / 3; k++) c.lawn.push(lawn);
  }
  for (const c of cells.values()) {
    if (!c.idx.length) continue;
    const g = meshGeometry(c);
    g.setAttribute("lawn", new THREE.Float32BufferAttribute(c.lawn, 1));
    const mesh = new THREE.Mesh(g, island);
    mesh.name = "SFCurbIslands";
    mesh.receiveShadow = true;
    group.add(mesh);
    islandTris += c.idx.length / 3;
  }

  // Piers: concrete decks on the bay, level with the shore they leave from (the highest ground under their outline),
  // and a metre over the water where the outline never reaches land.
  const piers = art.piers
    .map((p) => toPoints(p.ring))
    .filter((ring) => ring.length > 2)
    .map((ring) => prism(ring, water - 0.3, Math.max(...ring.map((p) => heightAt(p.x, p.z)), water + 1) + 0.1));
  if (piers.length) {
    const mesh = new THREE.Mesh(mergeGeometries(piers.map((g) => (g.index ? g.toNonIndexed() : g)), false), pierMaterial());
    mesh.name = "SFPiers";
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  scene.add(group);
  const stats = { buildMs: Math.round(performance.now() - t0), terrainTiles: tiles, terrainTriangles: terrainTris, islandCells: cells.size, islandTriangles: islandTris, piers: piers.length };
  return { drawn: true, heightAt, update() {}, stats };
}

const smooth = (t) => t * t * (3 - 2 * t);
const toPoints = (flat) => {
  const pts = [];
  for (let k = 0; k < flat.length; k += 2) pts.push({ x: flat[k], z: flat[k + 1] });
  return pts;
};
const bounds = (ring) => ({
  x0: Math.min(...ring.map((p) => p.x)),
  x1: Math.max(...ring.map((p) => p.x)),
  z0: Math.min(...ring.map((p) => p.z)),
  z1: Math.max(...ring.map((p) => p.z)),
});
// The share of a block's area that parks cover, sampled every 4 m.
function parkCover(parks) {
  const rings = parks.map((p) => ({ ring: p, bb: bounds(toPoints(p)) }));
  return (ring, bb) => {
    const near = rings.filter((p) => p.bb.x0 < bb.x1 && p.bb.x1 > bb.x0 && p.bb.z0 < bb.z1 && p.bb.z1 > bb.z0);
    if (!near.length) return 0;
    const flat = ring.flatMap((p) => [p.x, p.z]);
    let inBlock = 0;
    let inPark = 0;
    for (let x = bb.x0 + 2; x < bb.x1; x += 4)
      for (let z = bb.z0 + 2; z < bb.z1; z += 4) {
        if (!inside(flat, x, z)) continue;
        inBlock++;
        if (near.some((p) => inside(p.ring, x, z))) inPark++;
      }
    return inBlock ? inPark / inBlock : 0;
  };
}
function inside(r, x, z) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
const rectDistance = (a, b) => Math.hypot(Math.max(0, b.x0 - a.x1, a.x0 - b.x1), Math.max(0, b.z0 - a.z1, a.z0 - b.z1));

// One terrain tile: a grid `step` apart over the rect with world y in its vertices, the same diagonal as the district's
// old ground (so road paint draped on its bilinear heights sits the same way), and a skirt hanging from each edge.
// Normals come from the ground itself, so neighbouring tiles agree along their shared edge. With `water` set, quads
// whose four corners are all on the bay are left out.
function terrainTile(t, step, yAt, normalAt, water) {
  const ni = Math.round((t.x1 - t.x0) / step) + 1;
  const nj = Math.round((t.z1 - t.z0) / step) + 1;
  const pos = [];
  const nrm = [];
  const idx = [];
  const wet = new Uint8Array(ni * nj);
  const n = { x: 0, y: 1, z: 0 };
  for (let j = 0; j < nj; j++)
    for (let i = 0; i < ni; i++) {
      const x = t.x0 + i * step;
      const z = t.z0 + j * step;
      const y = yAt(x, z);
      if (water !== null && y < water) wet[j * ni + i] = 1;
      pos.push(x, y, z);
      normalAt(x, z, n);
      nrm.push(n.x, n.y, n.z);
    }
  for (let j = 0; j < nj - 1; j++)
    for (let i = 0; i < ni - 1; i++) {
      const a = j * ni + i;
      if (wet[a] && wet[a + 1] && wet[a + ni] && wet[a + ni + 1]) continue;
      idx.push(a, a + ni, a + 1, a + 1, a + ni, a + ni + 1);
    }
  if (!idx.length) return null;
  const skirt = Math.max(2, step / 2);
  const edges = [
    { at: (k) => k, n: ni, flip: false },
    { at: (k) => (nj - 1) * ni + k, n: ni, flip: true },
    { at: (k) => k * ni, n: nj, flip: true },
    { at: (k) => k * ni + ni - 1, n: nj, flip: false },
  ];
  for (const e of edges) {
    const s0 = pos.length / 3;
    for (let k = 0; k < e.n; k++) {
      const v = e.at(k);
      pos.push(pos[3 * v], pos[3 * v + 1] - skirt, pos[3 * v + 2]);
      nrm.push(nrm[3 * v], nrm[3 * v + 1], nrm[3 * v + 2]);
    }
    for (let k = 0; k < e.n - 1; k++) {
      const top0 = e.at(k), top1 = e.at(k + 1), bot0 = s0 + k, bot1 = s0 + k + 1;
      if (e.flip) idx.push(top0, bot0, top1, top1, bot0, bot1);
      else idx.push(top0, top1, bot0, top1, bot1, bot0);
    }
  }
  return meshGeometry({ pos, nrm, idx });
}

function meshGeometry(out) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(out.nrm, 3));
  g.setIndex(out.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(out.idx, 1) : new THREE.Uint16BufferAttribute(out.idx, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

// A prism over a ring from y0 to y1 (world xz), flat-shaded.
function prism(pts, y0, y1) {
  const s = new THREE.Shape();
  pts.forEach((p, i) => (i ? s.lineTo(p.x, -p.z) : s.moveTo(p.x, -p.z)));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, y0, 0);
  return g;
}
