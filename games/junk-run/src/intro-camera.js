// The opening's camera (intro.js times it). overhead: straight down over the plan's framing, north up, at the height
// where the city fills the screen exactly as the plan did, so one dissolves into the other. flight: from the end of
// the dive, down and round in one curve to the title shot, the view turning from the map's north to the truck.
import * as THREE from "three";
import { START } from "./intro-map.js";

const m = new THREE.Matrix4();
const eye = new THREE.Vector3();
const at = new THREE.Vector3();
const up = new THREE.Vector3();
const NORTH = new THREE.Vector3(0, 0, -1);
const SKY = new THREE.Vector3(0, 1, 0);
const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const from = new THREE.Vector3();

function place(camera) {
  m.lookAt(eye, at, up);
  camera.position.copy(eye);
  camera.quaternion.setFromRotationMatrix(m);
}

export function createIntroCamera(world) {
  const ground = world.heightAt(START.x, START.z);
  const heightFor = (camera, h) => h / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  return {
    overhead(camera, { x, z, h }) {
      eye.set(x, ground + heightFor(camera, h), z);
      at.set(x, ground, z);
      up.copy(NORTH);
      place(camera);
    },
    // u: 0..1, already eased. end: the title shot this frame, { eye, at } (Vector3s); forward: the truck's facing,
    // { x, z }; h: the dive's last half-height.
    flight(camera, u, end, forward, h) {
      from.set(START.x, ground + heightFor(camera, h), START.z);
      p[0].copy(from);
      p[1].set(from.x, from.y * 0.45 + ground * 0.55, from.z);
      p[2].set(end.eye.x + forward.x * 40, end.eye.y + 26, end.eye.z + forward.z * 40);
      p[3].copy(end.eye);
      const v = 1 - u;
      eye
        .copy(p[0])
        .multiplyScalar(v * v * v)
        .addScaledVector(p[1], 3 * v * v * u)
        .addScaledVector(p[2], 3 * v * u * u)
        .addScaledVector(p[3], u * u * u);
      at.set(START.x, ground, START.z).lerp(end.at, u);
      up.copy(NORTH).lerp(SKY, Math.min(1, u * 1.4)).normalize();
      place(camera);
    },
  };
}
