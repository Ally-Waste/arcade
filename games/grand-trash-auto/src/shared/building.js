// An apartment building from the same models the big screen's streets are
// built with, for the valet run's view of the door the loader walks in at.
// The big screen dresses these models in its own materials
// (src/host/assets.js); a phone has not loaded those, so the same walls,
// glass and trim are set out here.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { BASE } from "./base.js";

const flat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });
// A wall surface from the texture library, repeating every few metres.
function tiled(id, color, metres = 3) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.9 });
  const loader = new THREE.TextureLoader();
  for (const [slot, file, srgb] of [["map", "Color", true], ["normalMap", "NormalGL", false], ["roughnessMap", "Roughness", false]]) {
    loader.load(`${BASE}assets/tex/${id}_${file}.jpg`, (t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1 / metres, 1 / metres);
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      m[slot] = t;
      m.needsUpdate = true;
    });
  }
  return m;
}

let paints = null;
const paint = () =>
  (paints ??= {
    wall_brick: tiled("Bricks059", 0xffffff),
    wall_plaster: tiled("Plaster001", 0xeee6d6),
    wall_tan: tiled("Plaster001", 0xd2b48c),
    wall_cream: tiled("Plaster001", 0xf1e6cc),
    wall_dark: tiled("Bricks059", 0x7a6a66),
    wall_white: tiled("Plaster001", 0xf6f4ef),
    wall_concrete: tiled("Plaster001", 0xa9aaa8),
    concrete: flat(0x9c9c98),
    core: flat(0x9c9c98),
    trim: flat(0xe6e2da, { roughness: 0.6 }),
    metal: flat(0x2c2f33, { roughness: 0.45, metalness: 0.7 }),
    metal_light: flat(0xb9bdc2, { roughness: 0.5, metalness: 0.5 }),
    roof: flat(0x45484d),
    roof_tile: flat(0x6b4a3c, { roughness: 0.9 }),
    shadow: flat(0x08090a),
    glass_dark: flat(0x16222e, { roughness: 0.06, metalness: 0.9 }),
    glass_blue: flat(0x27425c, { roughness: 0.05, metalness: 0.9 }),
    store_glass: new THREE.MeshStandardMaterial({ color: 0x4a4234, roughness: 0.15, metalness: 0.2, emissive: 0xffdca6, emissiveIntensity: 0.5 }),
    glass_lit: new THREE.MeshStandardMaterial({ color: 0x3a342a, roughness: 0.15, metalness: 0.2, emissive: 0xffd09a, emissiveIntensity: 0.5 }),
    rail_glass: new THREE.MeshStandardMaterial({ color: 0xa9c8d6, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.35 }),
  });

const loaded = {};

// The named building ("garden", "apt_town", ...), standing on the ground with
// its middle at the origin. Its long side runs along z.
export function loadBuilding(name = "garden") {
  loaded[name] ??= new GLTFLoader().loadAsync(`${BASE}assets/models/built/${name}.glb`).then((gltf) => {
    const p = paint();
    gltf.scene.traverse((o) => {
      if (o.isMesh) o.material = p[o.material.name] ?? p.concrete;
    });
    return gltf.scene;
  });
  return loaded[name].then((scene) => scene.clone());
}
