// The scanned furniture and appliance models (public/assets/models/ph), for
// the mini-games on both the big screen and the phones. Each loads once, is
// sized to 1 m along its longest side and stood on the ground at its middle;
// prop(id, size) hands out a copy at that size.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { BASE } from "./base.js";

const cache = new Map();

export function loadProp(id) {
  if (!cache.has(id)) {
    cache.set(
      id,
      new GLTFLoader().loadAsync(`${BASE}assets/models/ph/${id}/${id}.gltf`).then((gltf) => {
        const scene = gltf.scene;
        const box = new THREE.Box3().setFromObject(scene);
        const size = box.getSize(new THREE.Vector3());
        const mid = box.getCenter(new THREE.Vector3());
        const k = 1 / Math.max(size.x, size.y, size.z);
        scene.position.set(-mid.x * k, -box.min.y * k, -mid.z * k);
        scene.scale.setScalar(k);
        scene.traverse((o) => {
          if (o.isMesh) o.castShadow = o.receiveShadow = true;
        });
        const holder = new THREE.Group();
        holder.add(scene);
        return holder;
      }),
    );
  }
  return cache.get(id);
}

// A copy of a loaded model at a given size, its materials its own (so one
// can glow or fade without the others doing it too).
export async function prop(id, size) {
  const one = (await loadProp(id)).clone(true);
  one.traverse((o) => {
    if (o.isMesh) o.material = o.material.clone();
  });
  one.scale.setScalar(size);
  return one;
}
