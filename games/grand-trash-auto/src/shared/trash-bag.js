// A full kitchen trash bag: sagging and wide at the bottom where the weight
// sits, lumpy where the contents push out, pleated where the plastic is
// gathered up to the neck, tied off with a red drawstring knot, with the
// cut ends of the plastic sticking up above the tie. Crinkled all over.
//
// Shared by the big screen (valet carts, leveling, the trailer) and the
// valet cutaway on the phone and the big screen.

import * as THREE from "three";

const VARIANTS = 6;
const R = 0.27; // metres across the belly, from the middle
const H = 0.4; // metres per unit of profile height

// The bag's side, bottom to top: [t, radius, height]. Flat underneath, a
// heavy belly low down, a shoulder, then pulled in to the neck.
const PROFILE = [
  [0, 0, 0],
  [0.05, 0.6, 0.0],
  [0.12, 0.98, 0.05],
  [0.26, 1.13, 0.24],
  [0.42, 1.08, 0.52],
  [0.58, 0.9, 0.84],
  [0.7, 0.6, 1.06],
  [0.8, 0.28, 1.2],
  [0.88, 0.13, 1.27],
  [0.95, 0.07, 1.31],
  [1, 0, 1.33],
];
const smoothstep = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
// A smooth curve through the profile (Catmull-Rom), so the side has no
// creases where one stretch of it meets the next.
const cr = (p0, p1, p2, p3, k) => 0.5 * (2 * p1 + (p2 - p0) * k + (2 * p0 - 5 * p1 + 4 * p2 - p3) * k * k + (3 * p1 - p0 - 3 * p2 + p3) * k * k * k);
function profile(t) {
  const n = PROFILE.length;
  let i = 1;
  while (i < n - 1 && t > PROFILE[i][0]) i++;
  const P = (j) => PROFILE[Math.max(0, Math.min(n - 1, j))];
  const k = (t - P(i - 1)[0]) / (P(i)[0] - P(i - 1)[0]);
  return [1, 2].map((c) => Math.max(0, cr(P(i - 2)[c], P(i - 1)[c], P(i)[c], P(i + 1)[c], k)));
}
const NECK_Y = 1.24 * H; // where the drawstring is tied, above the base
const BASE = -0.27; // the bottom, below the bag's origin

function rand(seed) {
  let a = seed * 9301 + 49297;
  return () => ((a = (a * 16807) % 2147483647) / 2147483647);
}

const geos = [];
function bagGeometry(v) {
  if (geos[v]) return geos[v];
  const r = rand(v + 3);
  const g = new THREE.SphereGeometry(1, 72, 56);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  // Where the contents push out: a few soft bumps, each its own size.
  // Soft round lumps, and a few sharper ones where a box corner or a
  // bottle pokes at the plastic.
  const bumps = [
    ...Array.from({ length: 5 }, () => ({ a: r() * Math.PI * 2, t: 0.18 + r() * 0.42, h: 0.18 + r() * 0.2, w: 0.22 + r() * 0.28, s: 0.014 + r() * 0.02 })),
    ...Array.from({ length: 3 }, () => ({ a: r() * Math.PI * 2, t: 0.25 + r() * 0.35, h: 0.12 + r() * 0.08, w: 0.05 + r() * 0.05, s: 0.003 + r() * 0.003 })),
  ];
  const ph = Array.from({ length: 6 }, () => r() * Math.PI * 2);
  const lean = { x: (r() - 0.5) * 0.12, z: (r() - 0.5) * 0.12 };
  const squash = 0.9 + r() * 0.2; // some bags slump flatter than others
  for (let i = 0; i < pos.count; i++) {
    const a = uv.getX(i) * Math.PI * 2;
    const t = uv.getY(i);
    let [rad, y] = profile(t);
    const body = smoothstep(0.06, 0.2, t) * (1 - smoothstep(0.7, 0.85, t));
    // Big slow lumps of whatever is inside.
    rad *= 1 + body * (0.11 * Math.sin(2 * a + ph[0]) * Math.sin(Math.PI * 2.2 * t + ph[1]) + 0.07 * Math.sin(3 * a + ph[2] + 5 * t));
    for (const b of bumps) {
      const da = Math.atan2(Math.sin(a - b.a), Math.cos(a - b.a));
      rad += body * b.h * Math.exp(-(da * da) / b.w - ((t - b.t) * (t - b.t)) / b.s);
    }
    // Plastic gathered into the neck falls in pleats.
    const gather = smoothstep(0.5, 0.82, t) * (1 - smoothstep(0.9, 1, t));
    rad *= 1 + gather * (0.11 * Math.sin(9 * a + ph[3]) + 0.05 * Math.sin(17 * a + ph[4]));
    // Fine creases and crinkles everywhere.
    rad *= 1 + 0.012 * Math.sin(31 * a + 23 * t + ph[5]) + 0.008 * Math.sin(47 * a - 41 * t);
    // Heavier at the bottom: it spreads where it sits, and slumps.
    y *= squash + (1 - squash) * smoothstep(0.5, 0.9, t);
    const tilt = smoothstep(0.2, 1, t);
    // Same winding as the sphere it starts from (x = -cos), so it faces out.
    pos.setXYZ(i, -Math.cos(a) * rad * R + lean.x * tilt, BASE + y * H, Math.sin(a) * rad * R + lean.z * tilt);
  }
  g.computeVertexNormals();
  return (geos[v] = g);
}

// A crinkled-plastic normal map: thin creases running every which way.
let crinkle = null;
function crinkleMap() {
  if (crinkle) return crinkle;
  const N = 256;
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const g = c.getContext("2d");
  g.fillStyle = "#808080";
  g.fillRect(0, 0, N, N);
  const r = rand(11);
  g.filter = "blur(1.2px)";
  for (let i = 0; i < 220; i++) {
    g.strokeStyle = `rgba(${r() < 0.5 ? "255,255,255" : "0,0,0"},${0.08 + r() * 0.18})`;
    g.lineWidth = 1 + r() * 2.5;
    const x = r() * N;
    const y = r() * N;
    const ang = r() * Math.PI;
    const len = 20 + r() * 90;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(ang + 0.4) * len * 0.5, y + Math.sin(ang + 0.4) * len * 0.5, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    g.stroke();
  }
  g.filter = "none";
  const src = g.getImageData(0, 0, N, N).data;
  const out = g.createImageData(N, N);
  const h = (x, y) => src[(((y + N) % N) * N + ((x + N) % N)) * 4] / 255;
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * 2.2;
      const dy = (h(x, y + 1) - h(x, y - 1)) * 2.2;
      const l = Math.hypot(dx, dy, 1);
      const k = (y * N + x) * 4;
      out.data[k] = (-dx / l * 0.5 + 0.5) * 255;
      out.data[k + 1] = (dy / l * 0.5 + 0.5) * 255;
      out.data[k + 2] = (1 / l * 0.5 + 0.5) * 255;
      out.data[k + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  crinkle = new THREE.CanvasTexture(c);
  crinkle.wrapS = crinkle.wrapT = THREE.RepeatWrapping;
  crinkle.repeat.set(4, 2);
  return crinkle;
}

const mats = new Map();
function plastic(color) {
  if (!mats.has(color)) {
    mats.set(
      color,
      new THREE.MeshPhysicalMaterial({
        color,
        roughness: 0.36,
        clearcoat: 0.45,
        clearcoatRoughness: 0.35,
        normalMap: crinkleMap(),
        normalScale: new THREE.Vector2(0.9, 0.9),
      }),
    );
  }
  return mats.get(color);
}
let red = null;
const tieMat = () => (red ??= new THREE.MeshStandardMaterial({ color: 0xd2232a, roughness: 0.5 }));

// The cut ends of the bag above the knot: a few crumpled flaps of plastic.
let flapGeo = null;
function flapGeometry() {
  if (flapGeo) return flapGeo;
  // A thin, crumpled wedge of plastic, wider at its cut end.
  const g = new THREE.ConeGeometry(0.035, 0.075, 12, 6, true);
  g.rotateX(Math.PI);
  g.translate(0, 0.0375, 0);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const k = 1 + 0.4 * Math.sin(6 * a + y * 60) * (y / 0.075);
    pos.setX(i, pos.getX(i) * k);
    pos.setZ(i, pos.getZ(i) * k * 0.3);
  }
  g.computeVertexNormals();
  return (flapGeo = g);
}

const handle = new THREE.TorusGeometry(0.058, 0.0095, 10, 32, Math.PI);
const knot = new THREE.SphereGeometry(0.024, 16, 12);
const band = new THREE.TorusGeometry(0.032, 0.0095, 10, 28);
// The gathered neck: a short twist of pleated plastic.
let neckGeo = null;
function neckGeometry() {
  if (neckGeo) return neckGeo;
  const g = new THREE.CylinderGeometry(0.03, 0.05, 0.06, 24, 4, true);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const k = 1 + 0.18 * Math.sin(10 * a + pos.getY(i) * 40);
    pos.setX(i, pos.getX(i) * k);
    pos.setZ(i, pos.getZ(i) * k);
  }
  g.computeVertexNormals();
  return (neckGeo = g);
}

// One bag. variant picks one of a handful of shapes; the colour is the
// plastic's (white kitchen bags, or the colours the game sorts by).
export function buildTrashBag(color = 0xf3f3f0, variant = 0) {
  const bag = new THREE.Group();
  const body = new THREE.Mesh(bagGeometry(Math.abs(variant) % VARIANTS), plastic(color));
  body.castShadow = body.receiveShadow = true;
  bag.add(body);
  const top = new THREE.Group();
  top.position.y = BASE + NECK_Y;
  bag.add(top);
  const n = new THREE.Mesh(neckGeometry(), plastic(color));
  n.position.y = -0.005;
  top.add(n);
  // The red drawstring: pulled tight round the neck, its two handles
  // brought up either side of the gathered plastic and knotted on top.
  const tie = tieMat();
  const b = new THREE.Mesh(band, tie);
  b.rotation.x = Math.PI / 2;
  b.position.y = 0.022;
  top.add(b);
  for (const sd of [-1, 1]) {
    const h = new THREE.Mesh(handle, tie);
    h.position.y = 0.022;
    h.rotation.y = sd * 0.5 + Math.PI / 2;
    h.scale.set(0.85, 1.15, 1);
    top.add(h);
  }
  const k = new THREE.Mesh(knot, tie);
  k.position.set(0, 0.088, 0);
  k.scale.set(1.5, 1, 1.1);
  top.add(k);
  // The plastic's cut ends, a crumpled tuft between the handles.
  const flaps = new THREE.Group();
  flaps.position.y = 0.03;
  top.add(flaps);
  for (let i = 0; i < 5; i++) {
    const f = new THREE.Mesh(flapGeometry(), plastic(color));
    const a = i * 1.26 + variant;
    f.rotation.set(0.55 * Math.cos(a), a, 0.55 * Math.sin(a));
    f.scale.setScalar(0.85 + ((i * 37 + variant * 11) % 10) / 25);
    flaps.add(f);
  }
  bag.rotation.y = variant * 1.7;
  return bag;
}
