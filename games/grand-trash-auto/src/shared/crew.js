// The loader: the second person on the truck. Shared by the big screen
// (riding the truck and in the valet cutaway) and the loader's phone (the
// valet cutaway), so they look the same everywhere.

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { BASE } from "./base.js";

const mats = new Map();
function mat(color, opts = {}) {
  const key = `${color}|${JSON.stringify(opts)}`;
  if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...opts }));
  return mats.get(key);
}
const geos = new Map();
function geo(key, make) {
  if (!geos.has(key)) geos.set(key, make());
  return geos.get(key);
}
function box(w, h, d, material, shadow = true) {
  const min = Math.min(w, h, d);
  const r = min < 0.2 ? 0 : Math.min(0.14, min * 0.22);
  const m = new THREE.Mesh(geo(`b${w},${h},${d},${r}`, () => (r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d))), material);
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}
function put(parent, obj, x, y, z) {
  obj.position.set(x, y, z);
  parent.add(obj);
  return obj;
}
function textTexture(draw, w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// color: black on the vest; the cans in the valet hallway wear it in green.
export function makeVestMark(color = "#111") {
  // The company mark (public/ally-mark.svg, the icon from the monorepo) for
  // the back of the loader's vest: the shape alone, printed in black
  // straight onto the vest. No lettering and no patch behind it.
  const patch = textTexture((g, CW, CH) => g.clearRect(0, 0, CW, CH), 256, 256);
  const icon = new Image();
  icon.onload = () => {
    const g = patch.image.getContext("2d");
    const h = 232;
    const w = (h * 126) / 130;
    g.clearRect(0, 0, 256, 256);
    // Stamped round a small circle as well as in place, which fattens
    // every stroke of the mark so it reads from the chase camera.
    const BOLD = 9;
    g.drawImage(icon, (256 - w) / 2, (256 - h) / 2, w, h);
    for (let i = 0; i < 16; i++) {
      const turn = (i / 16) * Math.PI * 2;
      g.drawImage(icon, (256 - w) / 2 + Math.cos(turn) * BOLD, (256 - h) / 2 + Math.sin(turn) * BOLD, w, h);
    }
    // Keep the shape, replace its green with black.
    g.globalCompositeOperation = "source-in";
    g.fillStyle = color;
    g.fillRect(0, 0, 256, 256);
    g.globalCompositeOperation = "source-over";
    patch.needsUpdate = true;
  };
  icon.src = BASE + "ally-mark.svg";
  const vestMark = new THREE.MeshStandardMaterial({ map: patch, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  return vestMark;
}

// The second person on the truck: hi-vis vest, hard hat, standing in the
// bed. They turn at the waist and swing both arms, which is all it takes
// to reach for the kerb and throw over a shoulder into the trailer.
export function buildCrewFigure(logo) {
  const group = new THREE.Group();
  const vest = mat(0xd7f23a, { roughness: 0.6, emissive: 0x6f8f00, emissiveIntensity: 0.35 });
  const dark = mat(0x2a3140);
  const skin = mat(0xc98d62, { roughness: 0.7 });
  const stripe = mat(0xf2f2f2, { roughness: 0.3, emissive: 0xffffff, emissiveIntensity: 0.25 });
  // Two legs, each jointed at the hip and the knee, in brown work boots.
  const legs = [-1, 1].map((sx) => {
    const hip = put(group, new THREE.Group(), sx * 0.095, 0.8, 0);
    put(hip, box(0.17, 0.4, 0.22, dark), 0, -0.19, 0);
    const knee = put(hip, new THREE.Group(), 0, -0.38, 0);
    put(knee, box(0.16, 0.24, 0.2, dark), 0, -0.11, 0);
    put(knee, box(0.18, 0.2, 0.34, mat(0x6b4423, { roughness: 0.75 })), 0, -0.32, -0.04);
    return { hip, knee };
  });
  const waist = put(group, new THREE.Group(), 0, 0.8, 0);
  const torso = put(waist, new THREE.Group(), 0, 0, 0);
  put(torso, box(0.48, 0.62, 0.28, vest), 0, 0.31, 0);
  put(torso, box(0.5, 0.07, 0.3, stripe, false), 0, 0.22, 0);
  put(torso, box(0.5, 0.07, 0.3, stripe, false), 0, 0.42, 0);
  // The company mark on the back of the vest, and on the front too: the
  // valet hallway camera sees the loader coming towards it.
  const mark = geo("vestLogo", () => new THREE.PlaneGeometry(0.34, 0.34));
  put(torso, new THREE.Mesh(mark, logo), 0, 0.33, 0.156);
  put(torso, new THREE.Mesh(mark, logo), 0, 0.33, -0.156).rotation.y = Math.PI;
  const head = new THREE.Mesh(geo("loaderHead", () => new THREE.SphereGeometry(0.135, 16, 12)), skin);
  put(torso, head, 0, 0.78, 0).castShadow = true;
  const hat = new THREE.Mesh(geo("loaderHat", () => new THREE.SphereGeometry(0.16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), mat(0xffffff, { roughness: 0.35 }));
  put(torso, hat, 0, 0.8, 0);
  put(torso, box(0.3, 0.03, 0.16, mat(0xffffff, { roughness: 0.35 }), false), 0, 0.81, -0.12);
  // Arms hang from the shoulders and swing forward and up together.
  const arms = [-1, 1].map((sx) => {
    const arm = put(torso, new THREE.Group(), sx * 0.31, 0.56, 0);
    put(arm, box(0.13, 0.62, 0.13, vest), 0, -0.29, 0);
    put(arm, box(0.15, 0.16, 0.15, mat(0xffd21f, { roughness: 0.6 })), 0, -0.64, 0); // yellow gloves
    return arm;
  });
  // What they are carrying rides here, held up over their head.
  const carry = put(torso, new THREE.Object3D(), 0, 1.2, -0.05);
  return { group, waist, torso, arms, legs, carry, home: new THREE.Vector3(0, 0.82, 1.7), reach: 0, lift: 0.12, lean: 0, want: { lift: 0.12, lean: 0 }, jobs: [], job: null };
}

// A walking step for a crew figure: phase runs on with the distance walked
// (one pi a step), k fades the swing in and out (0 standing, 1 walking).
// Each leg swings from the hip and bends at the knee as it comes through;
// the arms swing against the legs. Returns how high the body rides.
export function stride(fig, phase, k = 1) {
  fig.legs.forEach(({ hip, knee }, i) => {
    const p = phase + i * Math.PI;
    hip.rotation.x = Math.sin(p) * 0.55 * k;
    // The knee folds while the leg swings forward, straight while it bears weight.
    knee.rotation.x = -Math.max(0, Math.cos(p)) * 0.95 * k;
  });
  fig.arms.forEach((a, i) => (a.rotation.x = Math.sin(phase + (1 - i) * Math.PI) * 0.45 * k));
  return Math.abs(Math.cos(phase)) * 0.035 * k;
}
