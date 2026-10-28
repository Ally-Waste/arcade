// Street furniture, instanced so each kind is one draw: street lights (Market St's Path of Gold standards, cobra
// heads elsewhere), street trees, Embarcadero palms and the Muni overhead wires on Market and Mission. Cable-car
// tracks on California and Powell are road paint, so trackStrips hands them to the city tiles.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { offsetLine, trimLine } from "./lines.js";
import { sampleHeight } from "./ground.js";
import { PALETTE, hash, neighbourhood } from "./look.js";
import { withHeightFog } from "./shading.js";

const ALLEY = 32;

// Cable cars run on an underground cable, so their streets get tracks and the slot, not wires: two tracks a
// little either side of the centre, each a concrete bed with two rails and the cable slot between them.
export function trackStrips(d) {
  const out = [];
  const lines = ["CALIFORNIA ST", "POWELL ST"].map((s) => d.names.indexOf(s));
  for (const l of d.roads.links) {
    if (!lines.includes(l.name)) continue;
    for (const side of [1, -1]) {
      const track = offsetLine(l.pts, side * 1.6);
      out.push({ pts: track, width: 1.9, colour: PALETTE.trackBed, lift: 0.03, clip: false });
      for (const r of [-0.54, 0.54]) out.push({ pts: offsetLine(track, r), width: 0.09, colour: PALETTE.rail, lift: 0.05, clip: false });
      out.push({ pts: track, width: 0.05, colour: "#2b2927", lift: 0.05, clip: false });
    }
  }
  return out;
}

const merged = (parts) => mergeGeometries(parts.map(([g, colour]) => paintGeometry(g, colour)));
function paintGeometry(g, colour) {
  const geo = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(colour);
  const col = new Float32Array(geo.attributes.position.count * 3);
  for (let k = 0; k < col.length; k += 3) c.toArray(col, k);
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.deleteAttribute("uv");
  return geo;
}

const POLE = "#5f6a66";
const cobraLight = () =>
  merged([
    [new THREE.CylinderGeometry(0.09, 0.13, 8.4, 6).translate(0, 4.2, 0), POLE],
    [new THREE.BoxGeometry(0.12, 0.12, 2.0).translate(0, 8.2, 1.0), POLE],
    [new THREE.BoxGeometry(0.34, 0.16, 0.7).translate(0, 8.12, 2.1), "#6b7470"],
    [new THREE.BoxGeometry(0.26, 0.04, 0.5).translate(0, 8.03, 2.1), "#fff1cf"],
  ]);
// Market St's Path of Gold: a fluted standard with three globes, which also carries the Muni span wires.
const pathOfGold = () =>
  merged([
    [new THREE.CylinderGeometry(0.28, 0.36, 1.2, 8).translate(0, 0.6, 0), "#4f5a53"],
    [new THREE.CylinderGeometry(0.13, 0.17, 8.2, 8).translate(0, 5.3, 0), "#56635b"],
    [new THREE.CylinderGeometry(0.06, 0.06, 1.5, 4).rotateZ(Math.PI / 2).translate(0, 8.9, 0), "#56635b"],
    ...[-0.75, 0, 0.75].map((x) => [new THREE.IcosahedronGeometry(0.3, 0).translate(x, x === 0 ? 9.75 : 9.35, 0), "#f6e7bf"]),
    [new THREE.ConeGeometry(0.12, 0.5, 6).translate(0, 10.25, 0), "#b39545"],
  ]);
const tree = () =>
  merged([
    [new THREE.CylinderGeometry(0.13, 0.19, 3.2, 5).translate(0, 1.6, 0), "#6e5844"],
    [new THREE.IcosahedronGeometry(2.1, 0).scale(1, 0.85, 1).translate(0, 4.3, 0), "#6f9a4e"],
    [new THREE.IcosahedronGeometry(1.4, 0).translate(0.9, 5.2, 0.4), "#7ea957"],
  ]);
const palm = () => {
  const fronds = [];
  for (let k = 0; k < 7; k++) {
    const leaf = new THREE.BoxGeometry(0.5, 0.06, 3.4).translate(0, 0, 1.7).rotateX(0.45).rotateY((k / 7) * Math.PI * 2).translate(0, 9.2, 0);
    fronds.push([leaf, k % 2 ? "#6f9850" : "#5d8a45"]);
  }
  return merged([[new THREE.CylinderGeometry(0.26, 0.34, 9.2, 6).translate(0, 4.6, 0), "#8a7559"], [new THREE.SphereGeometry(0.5, 6, 4).translate(0, 9.2, 0), "#7d6a4e"], ...fronds]);
};

// Points along each street's sidewalks: every `step` metres, `inset` in from the kerb, away from the junctions,
// on sidewalk and clear of building walls.
function curbside(d, ground, { step, inset, keep, both = true, phase = 0 }) {
  const out = [];
  const degree = new Map();
  for (const l of d.roads.links) for (const n of [l.a, l.b]) degree.set(n, (degree.get(n) ?? 0) + 1);
  d.roads.links.forEach((l, li) => {
    if (l.flags & ALLEY || !keep(l)) return;
    const back = (n) => (degree.get(n) > 2 ? 12 : 3);
    const pts = trimLine(l.pts, back(l.a), back(l.b));
    if (pts.length < 4) return;
    for (const side of both ? [1, -1] : [1]) {
      const line = offsetLine(pts, side * (l.width / 2 + inset));
      let carry = phase * step + hash(li * 3 + side) * step * 0.5;
      for (let k = 2; k < line.length; k += 2) {
        const ax = line[k - 2], az = line[k - 1], ex = line[k] - ax, ez = line[k + 1] - az;
        const len = Math.hypot(ex, ez);
        for (; carry < len; carry += step) {
          const x = ax + (ex * carry) / len, z = az + (ez * carry) / len;
          if (ground.surfaceAt(x, z) < 64 || ground.shadeAt(x, z) > 90) continue;
          out.push({ x, z, y: sampleHeight(d.terrain, x, z), facing: Math.atan2(-side * ez, side * ex), link: l, n: out.length });
        }
        carry -= len;
      }
    }
  });
  return out;
}

function instanced(geometry, spots, material, { shadow = false, scale = () => 1, tint } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, spots.length));
  mesh.count = spots.length;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  spots.forEach((s, k) => {
    const k1 = scale(s);
    m.compose(new THREE.Vector3(s.x, s.y - 0.05, s.z), q.setFromAxisAngle(up, s.facing ?? hash(k) * 6.28), new THREE.Vector3(k1, k1, k1));
    mesh.setMatrixAt(k, m);
    if (tint) mesh.setColorAt(k, tint(s, c));
  });
  mesh.castShadow = shadow;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export function createFurniture(d, scene, ground, { trees: withTrees = true, lights = true } = {}) {
  const name = (l) => d.names[l.name];
  const market = (l) => name(l) === "MARKET ST";
  const material = withHeightFog(new THREE.MeshLambertMaterial({ vertexColors: true }));

  const golds = lights ? curbside(d, ground, { step: 32, inset: 0.7, keep: market }) : [];
  const cobras = lights ? curbside(d, ground, { step: 44, inset: 0.6, keep: (l) => !market(l) && l.width >= 9 && name(l) !== "THE EMBARCADERO" }) : [];
  const leafy = (l) => !market(l) && l.width >= 11 && ["soma", "tenderloin", "union-square"].includes(neighbourhood(l.pts[0], l.pts[1]));
  const trees = !withTrees ? [] : [
    ...curbside(d, ground, { step: 15, inset: 1.6, keep: market, phase: 0.5 }),
    ...curbside(d, ground, { step: 19, inset: 1.5, keep: leafy, phase: 0.3 }).filter((s) => hash(s.n * 7 + 1) < 0.55),
    ...parkTrees(d),
  ];
  const palms = withTrees ? curbside(d, ground, { step: 16, inset: 2.4, keep: (l) => name(l) === "THE EMBARCADERO" }) : [];

  const meshes = [
    instanced(pathOfGold(), golds, material),
    instanced(cobraLight(), cobras, material),
    instanced(tree(), trees, material, {
      shadow: true,
      scale: (s) => 0.85 + 0.4 * hash(s.n + 17),
      tint: (s, c) => c.setRGB(0.88 + 0.2 * hash(s.n), 0.92 + 0.14 * hash(s.n + 1), 0.85 + 0.15 * hash(s.n + 2)),
    }),
    instanced(palm(), palms, material, { shadow: true, scale: (s) => 0.9 + 0.25 * hash(s.n + 5) }),
    ...(lights ? [wires(d, market, name)] : []),
  ];
  for (const m of meshes) scene.add(m);
  return { counts: { lights: golds.length + cobras.length, trees: trees.length, palms: palms.length } };
}

// Trees scattered inside the parks (Union Square's edge, Huntington Park, the SoMa plazas).
function parkTrees(d) {
  const out = [];
  d.parks.forEach((r, pi) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let k = 0; k < r.length; k += 2) {
      x0 = Math.min(x0, r[k]);
      x1 = Math.max(x1, r[k]);
      z0 = Math.min(z0, r[k + 1]);
      z1 = Math.max(z1, r[k + 1]);
    }
    for (let x = x0 + 4; x < x1 - 4; x += 11)
      for (let z = z0 + 4; z < z1 - 4; z += 11) {
        const jx = x + (hash(pi * 991 + x * 7 + z) - 0.5) * 6, jz = z + (hash(pi * 571 + z * 3 + x) - 0.5) * 6;
        if (hash(Math.round(jx * 13 + jz * 7)) < 0.4 || !insideRing(r, jx, jz)) continue;
        out.push({ x: jx, z: jz, y: sampleHeight(d.terrain, jx, jz), n: out.length + 50000 });
      }
  });
  return out;
}

// Muni overhead: two pairs of trolley wires over each Market and Mission carriageway, hung 6 m up, with a span
// wire across the street every 32 m.
function wires(d, market, name) {
  const pts = [];
  const H = 6.2;
  for (const l of d.roads.links) {
    if (!(market(l) || name(l) === "MISSION ST") || l.flags & ALLEY) continue;
    const half = l.width / 2;
    for (const off of [-half * 0.5 - 0.3, -half * 0.5 + 0.3, half * 0.5 - 0.3, half * 0.5 + 0.3]) {
      const line = offsetLine(l.pts, off);
      for (let k = 2; k < line.length; k += 2) {
        const ax = line[k - 2], az = line[k - 1], bx = line[k], bz = line[k + 1];
        const len = Math.hypot(bx - ax, bz - az);
        const steps = Math.max(1, Math.ceil(len / 8));
        for (let s = 0; s < steps; s++) {
          const f0 = s / steps, f1 = (s + 1) / steps;
          const x0 = ax + (bx - ax) * f0, z0 = az + (bz - az) * f0, x1 = ax + (bx - ax) * f1, z1 = az + (bz - az) * f1;
          pts.push(x0, sampleHeight(d.terrain, x0, z0) + H, z0, x1, sampleHeight(d.terrain, x1, z1) + H, z1);
        }
      }
    }
    const across = offsetLine(l.pts, 0);
    let carry = 10;
    for (let k = 2; k < across.length; k += 2) {
      const ax = across[k - 2], az = across[k - 1], ex = across[k] - ax, ez = across[k + 1] - az;
      const len = Math.hypot(ex, ez);
      for (; carry < len; carry += 32) {
        const x = ax + (ex * carry) / len, z = az + (ez * carry) / len;
        const nx = ez / len, nz = -ex / len;
        const y = sampleHeight(d.terrain, x, z) + H + 0.15;
        pts.push(x - nx * (half + 0.7), y + 0.5, z - nz * (half + 0.7), x + nx * (half + 0.7), y + 0.5, z + nz * (half + 0.7));
      }
      carry -= len;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: "#3a3634", transparent: true, opacity: 0.85 }));
}

function insideRing(r, x, z) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const xi = r[i], zi = r[i + 1], xj = r[j], zj = r[j + 1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
