// Street furniture from the art file's streets, on the curb islands around the district: a signal mast on the near
// right of every signalised approach and a stop sign where DataSF has one facing the traffic, a hydrant at every
// junction, street lights (Market St's three-globe Path of Gold standards, cobra heads elsewhere), Muni stop poles and
// shelters, trolleybus wires from OSM with their span wires and poles, and parking meters downtown. The placement
// rules follow slop-sanfrancisco js/sf-street-details.js (MIT, see NOTICE.md); the models are this project's.
// Each kind is one instanced draw.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const CURB_H = 0.15;
const MARGIN = 220;
const LAMP_STEP = 30;
const GOLD_STEP = 32;
const TROLLEY_H = 5.6;
const TROLLEY_SPAN = 32;
const METER_STEP = 6.5;
const METER_NHOODS = new Set(["Financial District/South Beach", "South of Market", "Tenderloin", "Chinatown"]);
const ALLEY = 32;

// A point-in-curb-island lookup over a 32 m grid of the islands' bounding boxes.
export function createBlockLookup(blocks) {
  const C = 32;
  const grid = new Map();
  blocks.forEach((b, k) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const r = b.ring;
    for (let i = 0; i < r.length; i += 2) {
      x0 = Math.min(x0, r[i]);
      x1 = Math.max(x1, r[i]);
      z0 = Math.min(z0, r[i + 1]);
      z1 = Math.max(z1, r[i + 1]);
    }
    for (let gx = Math.floor(x0 / C); gx <= Math.floor(x1 / C); gx++)
      for (let gz = Math.floor(z0 / C); gz <= Math.floor(z1 / C); gz++) {
        const key = gx * 100000 + gz;
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(k);
      }
  });
  return (x, z) => {
    for (const k of grid.get(Math.floor(x / C) * 100000 + Math.floor(z / C)) ?? []) if (insideRing(blocks[k].ring, x, z)) return blocks[k];
    return null;
  };
}

export function insideRing(r, x, z) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}

// Streets as directed edges: start, unit direction, right-hand normal, half width and length, one per way traffic
// runs (both for two-way streets), with the stop sign facing the arriving traffic.
function edgesOf(streets, keep) {
  const out = [];
  for (const l of streets.links) {
    if (!keep(l)) continue;
    const p = l.pts;
    const n = p.length / 2;
    const ax = p[0], az = p[1], bx = p[2 * n - 2], bz = p[2 * n - 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 4) continue;
    const dx = (bx - ax) / len, dz = (bz - az) / len;
    const half = l.width / 2;
    const edge = (sx, sz, ux, uz, to, stop) => ({ sx, sz, dx: ux, dz: uz, rx: -uz, rz: ux, len, half, to, stop, link: l });
    if (l.oneway >= 0) out.push(edge(ax, az, dx, dz, l.b, l.stopB));
    if (l.oneway <= 0) out.push(edge(bx, bz, -dx, -dz, l.a, l.stopA));
  }
  return out;
}

// keepOut(x, z): true where nothing may stand (the station's driveway).
export function buildStreets(art, scene, { groundAt, district, keepOut = () => false }) {
  const d = district.bounds;
  const region = { x0: d.x0 - MARGIN, z0: d.z0 - MARGIN, x1: d.x1 + MARGIN, z1: d.z1 + MARGIN };
  const inRegion = (x, z) => x >= region.x0 && x <= region.x1 && z >= region.z0 && z <= region.z1;
  const blockAt = createBlockLookup(art.blocks);
  const onIsland = (x, z, pad = 0.5) => [[0, 0], [pad, 0], [-pad, 0], [0, pad], [0, -pad]].every(([ox, oz]) => blockAt(x + ox, z + oz));
  const findSpot = (x, z, ax, az, bx, bz) => {
    for (const a of [0, 1, -1, 2, -2, 3])
      for (const b of [0, 0.6, 1.2, 1.8, 2.4]) {
        const px = x + ax * a + bx * b, pz = z + az * a + bz * b;
        if (onIsland(px, pz)) return { x: px, z: pz };
      }
    return null;
  };
  const S = art.streets;
  const signal = (node) => S.signals[node] === 1;
  const edges = edgesOf(S, (l) => !(l.flags & ALLEY) && l.pts.some((v, k) => k % 2 === 0 && inRegion(v, l.pts[k + 1])));
  const kinds = Object.fromEntries(Object.keys(MODELS).map((k) => [k, []]));
  const heads = [];
  const dummy = new THREE.Object3D();
  const put = (kind, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) => {
    if (keepOut(x, z)) return;
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    kinds[kind].push(dummy.matrix.clone());
  };

  // Signals and stop signs on the right of each approach, just short of the junction.
  for (const e of edges) {
    if (!signal(e.to) && !e.stop) continue;
    const lx = e.sx + e.dx * e.len, lz = e.sz + e.dz * e.len;
    const back = 6 + e.half * 0.3;
    const spot = findSpot(lx - e.dx * back + e.rx * (e.half + 0.9), lz - e.dz * back + e.rz * (e.half + 0.9), e.dx, e.dz, e.rx, e.rz);
    if (!spot) continue;
    const base = groundAt(spot.x, spot.z) + CURB_H;
    const facing = Math.atan2(-e.dx, -e.dz);
    if (signal(e.to)) {
      put("signalPole", spot.x, base, spot.z);
      const reach = Math.max(2, Math.min(8, e.half));
      const out = Math.atan2(-e.rx, -e.rz);
      put("signalArm", spot.x, base + 6.1, spot.z, out, 1, 1, reach);
      put("signalHead", spot.x - e.rx * reach, base + 5.4, spot.z - e.rz * reach, facing);
      put("signalHead", spot.x, base + 3.2, spot.z, facing);
      // Where each head's lamps are, for the live lights (signals-view.js): the art's node the approach arrives at,
      // and the way it arrives.
      if (!keepOut(spot.x, spot.z))
        for (const [x, y, z] of [[spot.x - e.rx * reach, base + 5.4, spot.z - e.rz * reach], [spot.x, base + 3.2, spot.z]])
          heads.push({ x, y, z, facing, node: e.to, dx: e.dx, dz: e.dz });
    } else put("stopSign", spot.x, base, spot.z, facing);
  }

  // Street lights along every street, each road once, on alternate sides; Path of Gold standards on Market St.
  const seen = new Set();
  for (const e of edges) {
    const key = e.link;
    if (seen.has(key)) continue;
    seen.add(key);
    const gold = e.link.name === "MARKET ST";
    const step = gold ? GOLD_STEP : LAMP_STEP;
    for (let s = step / 2, k = 0; s < e.len - 4; s += step, k++) {
      for (const side of gold ? [1, -1] : [k % 2 === 0 ? 1 : -1]) {
        const off = e.half + 0.6;
        const spot = findSpot(e.sx + e.dx * s + e.rx * off * side, e.sz + e.dz * s + e.rz * off * side, e.dx, e.dz, e.rx * side, e.rz * side);
        if (!spot || !inRegion(spot.x, spot.z)) continue;
        put(gold ? "gold" : "cobra", spot.x, groundAt(spot.x, spot.z) + CURB_H, spot.z, Math.atan2(-e.rx * side, -e.rz * side));
      }
    }
  }

  // A hydrant on a corner of every junction.
  const corner = new Set();
  for (const e of edges) {
    if (corner.has(e.to)) continue;
    corner.add(e.to);
    const lx = e.sx + e.dx * e.len, lz = e.sz + e.dz * e.len;
    const spot = findSpot(lx - e.dx * (e.half + 6) + e.rx * (e.half + 0.5), lz - e.dz * (e.half + 6) + e.rz * (e.half + 0.5), -e.dx, -e.dz, e.rx, e.rz);
    if (spot && inRegion(spot.x, spot.z)) put("hydrant", spot.x, groundAt(spot.x, spot.z) + CURB_H, spot.z, e.len);
  }

  // The edge nearest a point (optionally running within ~45° of a direction), with how far along and to the right of
  // it the point lies, from edges binned by 20 m cell every 10 m along them.
  const EC = 20;
  const edgeGrid = new Map();
  for (const e of edges)
    for (let t = 0; t <= e.len; t += 10) {
      const k = Math.floor((e.sx + e.dx * t) / EC) * 100000 + Math.floor((e.sz + e.dz * t) / EC);
      if (!edgeGrid.has(k)) edgeGrid.set(k, new Set());
      edgeGrid.get(k).add(e);
    }
  const nearby = (x, z) => {
    const out = new Set();
    for (let gx = Math.floor(x / EC) - 1; gx <= Math.floor(x / EC) + 1; gx++)
      for (let gz = Math.floor(z / EC) - 1; gz <= Math.floor(z / EC) + 1; gz++) for (const e of edgeGrid.get(gx * 100000 + gz) ?? []) out.add(e);
    return out;
  };
  const nearestEdge = (x, z, dx = 0, dz = 0, maxD = 15) => {
    let best = null;
    for (const e of nearby(x, z)) {
      if ((dx || dz) && e.dx * dx + e.dz * dz < 0.7) continue;
      const s = Math.max(0, Math.min(e.len, (x - e.sx) * e.dx + (z - e.sz) * e.dz));
      const px = e.sx + e.dx * s, pz = e.sz + e.dz * s;
      const dd = Math.hypot(x - px, z - pz);
      if (dd < maxD && (!best || dd < best.d)) best = { e, s, d: dd, off: (x - px) * e.rx + (z - pz) * e.rz };
    }
    return best;
  };

  // Muni stops: a pole at the curb, and a shelter behind it where the stop has one and the sidewalk is wide enough.
  const M = art.muni;
  for (let i = 0; i < M.length; i += 3) {
    if (!inRegion(M[i], M[i + 1])) continue;
    const near = nearestEdge(M[i], M[i + 1]);
    if (!near) continue;
    const { e } = near;
    const side = near.off >= 0 ? 1 : -1;
    const sx = e.rx * side, sz = e.rz * side;
    const cx = e.sx + e.dx * near.s, cz = e.sz + e.dz * near.s;
    const spot = findSpot(cx + sx * (e.half + 0.5), cz + sz * (e.half + 0.5), e.dx, e.dz, sx, sz);
    if (!spot) continue;
    put("muniPole", spot.x, groundAt(spot.x, spot.z) + CURB_H, spot.z);
    if (!M[i + 2]) continue;
    const bx = spot.x + sx * 1.7, bz = spot.z + sz * 1.7;
    const fits = [[-1.8, -0.75], [1.8, -0.75], [-1.8, 0.75], [1.8, 0.75]].every(([a, o]) => onIsland(bx + e.dx * a + sx * o, bz + e.dz * a + sz * o, 0.2));
    if (fits) put("shelter", bx, groundAt(bx, bz) + CURB_H, bz, Math.atan2(sx, sz));
  }

  // Trolleybus wires: a pair over the curb lane of each way a wired street runs, span wires to poles every 32 m.
  const wire = [];
  for (const tw of art.trolley) {
    const P = tw.pts;
    const samples = [];
    for (let i = 2; i < P.length; i += 2) {
      const ax = P[i - 2], az = P[i - 1], bx = P[i], bz = P[i + 1];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 0.5) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L;
      for (let t = 0; t < L; t += 8) samples.push({ x: ax + ux * t, z: az + uz * t, ux, uz });
      if (i + 2 >= P.length) samples.push({ x: bx, z: bz, ux, uz });
    }
    if (samples.length < 2 || !samples.some((p) => inRegion(p.x, p.z))) continue;
    for (const w of tw.oneway ? [tw.oneway] : [1, -1]) {
      let prev = null;
      samples.forEach((p, k) => {
        const near = nearestEdge(p.x, p.z, p.ux * w, p.uz * w, 12);
        if (!near || !inRegion(p.x, p.z)) {
          prev = null;
          return;
        }
        const rx = -p.uz * w, rz = p.ux * w;
        const off = Math.max(1.6, near.e.half - 2.2) - near.off;
        const y = groundAt(p.x, p.z) + TROLLEY_H;
        const cur = [p.x + rx * off, y, p.z + rz * off, rx, rz];
        if (prev) for (const o of [-0.3, 0.3]) wire.push(prev[0] + prev[3] * o, prev[1], prev[2] + prev[4] * o, cur[0] + cur[3] * o, cur[1], cur[2] + cur[4] * o);
        prev = cur;
        if (k % (TROLLEY_SPAN / 8) !== 0) return;
        const half = near.e.half - near.off;
        const spot = findSpot(p.x + rx * (half + 0.5), p.z + rz * (half + 0.5), p.ux, p.uz, rx, rz);
        if (!spot) return;
        const base = groundAt(spot.x, spot.z) + CURB_H;
        put("trolleyPole", spot.x, base, spot.z);
        wire.push(spot.x, base + 6.6, spot.z, cur[0] - rx * 0.6, y + 0.35, cur[2] - rz * 0.6);
      });
    }
  }

  // Parking meters downtown, a space apart along both curbs, clear of the junctions.
  const metered = new Set();
  for (const e of edges) {
    if (metered.has(e.link) || e.len < 30 || !METER_NHOODS.has(e.link.nhood)) continue;
    metered.add(e.link);
    for (const side of [1, -1])
      for (let s = 12; s < e.len - 12; s += METER_STEP) {
        const x = e.sx + e.dx * s + e.rx * side * (e.half + 0.45), z = e.sz + e.dz * s + e.rz * side * (e.half + 0.45);
        if (!inRegion(x, z) || !onIsland(x, z, 0.3)) continue;
        put("meter", x, groundAt(x, z) + CURB_H, z, Math.atan2(e.rx * side, e.rz * side));
      }
  }

  const materials = {
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 }),
    glass: new THREE.MeshStandardMaterial({ color: "#b9c9d2", roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, depthWrite: false }),
    lamp: new THREE.MeshStandardMaterial({ vertexColors: true, emissive: "#ffd9a0", emissiveIntensity: 0, roughness: 0.4 }),
  };
  const counts = {};
  let triangles = 0;
  for (const [kind, matrices] of Object.entries(kinds)) {
    counts[kind] = matrices.length;
    if (!matrices.length) continue;
    for (const [part, geometry] of Object.entries(MODELS[kind]())) {
      const mesh = new THREE.InstancedMesh(geometry, materials[part], matrices.length);
      matrices.forEach((m, k) => mesh.setMatrixAt(k, m));
      mesh.castShadow = part !== "glass";
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      scene.add(mesh);
      triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3 * matrices.length;
    }
  }
  if (wire.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(wire, 3));
    scene.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: "#2f2c2a" })));
  }
  counts.wireSegments = wire.length / 6;
  return { drawn: true, signals: heads, stats: { ...counts, triangles: Math.round(triangles) } };
}

const coloured = (g, colour) => {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(colour);
  const col = new Float32Array(geo.attributes.position.count * 3);
  for (let k = 0; k < col.length; k += 3) c.toArray(col, k);
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return geo;
};
const merged = (parts) => mergeGeometries(parts.map(([g, colour]) => coloured(g, colour)));
const cyl = (r0, r1, h, y, n = 8) => new THREE.CylinderGeometry(r1, r0, h, n).translate(0, y + h / 2, 0);
const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const GREEN = "#4c5a52";
const GREY = "#7f8584";

// Each model stands on y = 0; +z faces the road (lamps, signs) or along the pole's arm (signal arms, scaled in z).
const MODELS = {
  cobra: () => ({
    paint: merged([
      [cyl(0.13, 0.09, 8.2, 0), GREY],
      [box(0.08, 0.08, 1.6, 0, 8.1, 0.8), GREY],
      [box(0.32, 0.16, 0.7, 0, 8.04, 1.7), "#8c9290"],
    ]),
    lamp: coloured(box(0.24, 0.04, 0.5, 0, 7.95, 1.7), "#fff2cf"),
  }),
  gold: () => ({
    paint: merged([
      [cyl(0.34, 0.26, 1.3, 0, 10), GREEN],
      [cyl(0.17, 0.12, 8.0, 1.3, 10), GREEN],
      [box(1.6, 0.07, 0.07, 0, 9.2, 0), GREEN],
      [new THREE.ConeGeometry(0.12, 0.5, 8).translate(0, 10.55, 0), "#b39545"],
    ]),
    lamp: merged([-0.78, 0, 0.78].map((x) => [new THREE.SphereGeometry(0.3, 10, 8).translate(x, x === 0 ? 10.0 : 9.55, 0), "#f6e7bf"])),
  }),
  signalPole: () => ({ paint: merged([[cyl(0.16, 0.12, 6.4, 0, 10), "#3f4a46"], [cyl(0.3, 0.3, 0.3, 0, 10), "#3f4a46"]]) }),
  signalArm: () => ({ paint: coloured(box(0.12, 0.12, 1, 0, 0, 0.5), "#3f4a46") }),
  signalHead: () => ({
    paint: merged([
      [box(0.36, 1.0, 0.28, 0, 0, 0), "#2b3330"],
      ...[0.31, 0, -0.31].map((y) => [box(0.34, 0.06, 0.18, 0, y + 0.14, 0.2), "#2b3330"]),
    ]),
    // Unlit lenses; signals-view.js lights the one the junction shows.
    lamp: merged([
      [new THREE.CircleGeometry(0.11, 12).translate(0, 0.31, 0.145), "#3a1a17"],
      [new THREE.CircleGeometry(0.11, 12).translate(0, 0, 0.145), "#3a3119"],
      [new THREE.CircleGeometry(0.11, 12).translate(0, -0.31, 0.145), "#17332a"],
    ]),
  }),
  stopSign: () => ({
    paint: merged([
      [cyl(0.035, 0.035, 2.4, 0, 6), GREY],
      [new THREE.CylinderGeometry(0.38, 0.38, 0.03, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8).translate(0, 2.35, 0.04), "#b5281e"],
      [new THREE.CylinderGeometry(0.33, 0.33, 0.032, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8).translate(0, 2.35, 0.045), "#c62f24"],
      [box(0.4, 0.09, 0.01, 0, 2.35, 0.065), "#f4f1ea"],
    ]),
  }),
  hydrant: () => ({
    paint: merged([
      [cyl(0.15, 0.13, 0.55, 0, 10), "#e6e1d6"],
      [new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.55, 0), "#c9b24a"],
      [cyl(0.06, 0.06, 0.4, 0.25, 8).rotateZ(Math.PI / 2).translate(0.2, 0.35, 0), "#e6e1d6"],
      [cyl(0.2, 0.2, 0.06, 0, 10), "#d8d2c5"],
    ]),
  }),
  muniPole: () => ({ paint: merged([[cyl(0.055, 0.055, 3.2, 0, 8), GREY], [cyl(0.063, 0.063, 0.45, 2.1, 8), "#e2b62a"], [box(0.4, 0.5, 0.03, 0, 2.85, 0.05), "#c5372b"]]) }),
  shelter: () => ({
    paint: merged([
      [box(3.7, 0.08, 1.6, 0, 2.45, 0), "#9ea4a6"],
      ...[-1.75, 1.75].map((x) => [box(0.08, 2.4, 0.08, x, 1.2, -0.72), "#8d9395"]),
      [box(0.12, 1.9, 1.25, 1.78, 1.25, 0.1), "#e9e0c8"],
      [box(1.8, 0.06, 0.4, -0.6, 0.45, -0.5), "#8d9395"],
    ]),
    glass: mergeGeometries([box(3.6, 2.1, 0.03, 0, 1.3, -0.72), box(0.03, 2.1, 1.25, -1.78, 1.3, 0.1)]),
  }),
  trolleyPole: () => ({ paint: coloured(cyl(0.13, 0.1, 7.6, 0, 8), "#5a5f5d") }),
  meter: () => ({ paint: merged([[cyl(0.035, 0.035, 1.1, 0, 6), GREY], [box(0.2, 0.32, 0.14, 0, 1.25, 0), "#6c7270"], [box(0.14, 0.1, 0.02, 0, 1.3, 0.075), "#c9d6d9"]]) }),
};
