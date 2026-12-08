// The Ally pickup and its dump trailer, from the same models the big screen
// drives, for the places that are not the big screen: the truck waiting at
// the kerb in the loader's valet run, and the top-down picture of it on the
// loader's kerb view (baked by src/host/bake-sprites.js).
//
// The big screen dresses these models in its own materials (src/host/assets.js);
// a phone has not loaded those, so the same paints are set out here.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { TRAILER_LENGTH, TRUCK } from "../game/sim.js";
import { BASE } from "./base.js";

const flat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
const PAINT = {
  paint_white: new THREE.MeshPhysicalMaterial({ color: 0xf2f3f1, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12 }),
  paint_green: new THREE.MeshPhysicalMaterial({ color: 0x7eb141, roughness: 0.4, clearcoat: 0.8, clearcoatRoughness: 0.2 }),
  paint_deep: new THREE.MeshPhysicalMaterial({ color: 0x3f6a23, roughness: 0.5, clearcoat: 0.5, clearcoatRoughness: 0.35 }),
  glass: flat(0x0d151b, { roughness: 0.04, metalness: 0.95 }),
  trim: flat(0xe6e2da, { roughness: 0.6 }),
  trim_black: flat(0x141516, { roughness: 0.6 }),
  metal: flat(0x2c2f33, { roughness: 0.45, metalness: 0.7 }),
  metal_light: flat(0xb9bdc2, { roughness: 0.5, metalness: 0.5 }),
  tarp: flat(0x22282c, { roughness: 0.85 }),
  tyre: flat(0x101112, { roughness: 0.9 }),
  rim: flat(0xc9cdd1, { roughness: 0.4, metalness: 0.6 }),
  shadow: flat(0x08090a),
  lamp: new THREE.MeshStandardMaterial({ color: 0xfff4d6, emissive: 0xfff0c0, emissiveIntensity: 0.3 }),
  tail: new THREE.MeshStandardMaterial({ color: 0x7a0f0c, roughness: 0.15, metalness: 0.2, emissive: 0xff2a1a, emissiveIntensity: 0.5 }),
  amber: new THREE.MeshStandardMaterial({ color: 0x8a4a00, roughness: 0.15, metalness: 0.2, emissive: 0xff8a00, emissiveIntensity: 0.4 }),
};

let loading = null;
const parts = {};

// Fetch the models once. Resolves when buildRig() can be called.
export function loadRig() {
  loading ??= Promise.all(
    ["pickup", "wheel", "trailer_14", "trailer_20", "trailer_30"].map(async (name) => {
      const gltf = await new GLTFLoader().loadAsync(`${BASE}assets/models/built/${name}.glb`);
      gltf.scene.traverse((o) => {
        if (o.isMesh) o.material = PAINT[o.material.name] ?? PAINT.metal;
      });
      parts[name] = gltf.scene;
    }),
  );
  return loading;
}

// The pickup on its wheels, facing -z, its middle at the origin.
export function buildPickup() {
  const g = new THREE.Group();
  g.add(parts.pickup.clone());
  const W = TRUCK.halfW * 2 - 0.1;
  for (const z of [-1.72, 1.72]) {
    for (const sx of [-1, 1]) {
      const w = parts.wheel.clone();
      w.scale.setScalar(0.4 / 0.55);
      w.position.set(sx * (W / 2 - 0.12), 0.4, z);
      g.add(w);
    }
  }
  // The amber beacon on the cab roof.
  const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.09, 0.16), PAINT.amber);
  beacon.position.set(0, 2.02, 0.1);
  g.add(beacon);
  return g;
}

// A dump trailer of the given size (14, 20 or 30 yards), its middle at the origin.
export function buildTrailer(size) {
  const len = TRAILER_LENGTH[size];
  const g = new THREE.Group();
  g.add(parts[`trailer_${size}`].clone());
  const axles = size >= 30 ? [-0.6, 0.6] : size >= 20 ? [0, 0.9] : [0.3];
  for (const z of axles) {
    for (const sx of [-1, 1]) {
      const w = parts.wheel.clone();
      w.scale.setScalar(0.45 / 0.55);
      w.position.set(sx * 1.05, 0.45, len / 2 - 1.6 + z);
      g.add(w);
    }
  }
  return g;
}

// How far behind the pickup's middle a trailer's middle sits when hitched.
export const trailerOffset = (size) => TRUCK.back + TRUCK.hitch + TRAILER_LENGTH[size] / 2;

// The whole rig: pickup with a trailer hitched behind it (towards +z).
export function buildRig(size = 20) {
  const g = new THREE.Group();
  g.add(buildPickup());
  const t = buildTrailer(size);
  t.position.z = trailerOffset(size);
  g.add(t);
  return g;
}
