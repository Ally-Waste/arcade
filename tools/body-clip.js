import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { hop, duck, step } from "../tests/body-motion.js";

export const WIDTH = 640,
  HEIGHT = 360;
export const SCRIPT = [
  [3.5, "left", 1], [5.5, "right", -1], [7.5, "right", -1], [9.5, "left", 1],
  [11.5, "jump"], [14.5, "jump"], [17, "slide"], [20.5, "slide"],
];
export const LENGTH = 25;

function poseAt(t) {
  let side = 0, lift = 0, squash = 0;
  for (const [start, move, dir] of SCRIPT) {
    if (dir) side += dir * step(t - start).side;
    if (move === "jump") lift += hop(t - start).lift;
    if (move === "slide") squash += -duck(t - start).lift / 0.25;
  }
  return { side, lift, squash };
}

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(WIDTH, HEIGHT, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.append(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color("#8d8a84");
scene.add(new THREE.HemisphereLight("#ffffff", "#7a6f62", 2));
const key = new THREE.DirectionalLight("#fff4e0", 2.5);
key.position.set(1.5, 3, 4);
scene.add(key);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: "#6e675e" }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);
const camera = new THREE.PerspectiveCamera(50, WIDTH / HEIGHT, 0.1, 30);
camera.position.set(0, 1.3, 3);
camera.lookAt(0, 0.95, 0);

const player = new THREE.Group();
scene.add(player);
const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync("/assets/models/valet.glb");
const body = gltf.scene;
body.traverse((n) => {
  if (/^Snow_(teeth|gums|tongue)/.test(n.name)) n.visible = false;
  if (n.isMesh) n.frustumCulled = false;
});
const mixer = new THREE.AnimationMixer(body);
mixer.clipAction(gltf.animations.find((c) => c.name === "Idle")).play();
mixer.update(0);
const box = new THREE.Box3().setFromObject(body);
const scale = 1.75 / (box.max.y - box.min.y);
body.scale.setScalar(scale);
body.position.y = -box.min.y * scale;
player.add(body);
body.rotation.y = Math.PI;

let last = 0;
window.clip = { WIDTH, HEIGHT, LENGTH, SCRIPT };
// Renders time t (seconds) and returns the frame as base64 RGBA, bottom row first.
window.frameAt = (t) => {
  mixer.update(t - last);
  last = t;
  const { side, lift, squash } = poseAt(t);
  // Facing the camera, the player's left is world +x, the image's right.
  player.position.set(side, lift, 0);
  player.scale.y = 1 - 0.3 * squash;
  renderer.render(scene, camera);
  const gl = renderer.getContext();
  const pixels = new Uint8Array(WIDTH * HEIGHT * 4);
  gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  let binary = "";
  for (let i = 0; i < pixels.length; i += 0x8000) binary += String.fromCharCode(...pixels.subarray(i, i + 0x8000));
  return btoa(binary);
};
window.ready = true;
