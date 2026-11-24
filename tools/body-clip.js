import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { hop, duck, step, ramp } from "../tests/body-motion.js";

export const WIDTH = 640,
  HEIGHT = 360;
const boothSession = new URLSearchParams(location.search).has("game");
export const SCRIPT = boothSession
  ? [
      [3.5, "hands"],
      [7.5, "left", 1], [9.5, "right", -1], [11.5, "right", -1], [13.5, "left", 1],
      [15.5, "jump"], [18, "slide"], [20.5, "jump"],
      [23, "leave", 4], [27, "leave", -4],
      [30.5, "left", 1], [32.5, "right", -1], [34.5, "slide"],
    ]
  : [
      [3.5, "left", 1], [5.5, "right", -1], [7.5, "right", -1], [9.5, "left", 1],
      [11.5, "jump"], [14.5, "jump"], [17, "slide"], [20.5, "slide"],
    ];
export const LENGTH = boothSession ? 38 : 25;
const WALKER = boothSession ? { start: 8, end: 15, z: -2.5, from: -3.5, to: 3.5 } : null;

function poseAt(t) {
  let side = 0, lift = 0, squash = 0, arms = 0;
  for (const [start, move, dir] of SCRIPT) {
    if (move === "left" || move === "right") side += dir * step(t - start).side;
    if (move === "leave") side += dir * ramp(t, start, 0.8);
    if (move === "hands") arms += ramp(t, start, 0.25) - ramp(t, start + 1.25, 0.25);
    if (move === "jump") lift += hop(t - start).lift;
    if (move === "slide") squash += -duck(t - start).lift / 0.25;
  }
  return { side, lift, squash, arms };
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

const arms = ["upper_arm_L", "upper_arm_R"].map((name, i) => {
  const bone = body.getObjectByName(name);
  return { bone, rest: bone.quaternion.clone(), sign: i === 0 ? 1 : -1 };
});
const forward = new THREE.Vector3(0, 0, 1);
const q = new THREE.Quaternion(), parent = new THREE.Quaternion(), turn = new THREE.Quaternion();
function raiseArms(amount) {
  for (const { bone, rest } of arms) bone.quaternion.copy(rest);
  if (!amount) return;
  body.updateMatrixWorld(true);
  for (const { bone, sign } of arms) {
    bone.getWorldQuaternion(q);
    bone.parent.getWorldQuaternion(parent);
    turn.setFromAxisAngle(forward, sign * amount * 2.5);
    bone.quaternion.copy(parent.invert().multiply(turn.multiply(q)));
  }
}

let walker = null, walkerMixer = null;
if (WALKER) {
  walker = clone(body);
  walker.rotation.y = WALKER.to > WALKER.from ? -Math.PI / 2 : Math.PI / 2;
  scene.add(walker);
  walkerMixer = new THREE.AnimationMixer(walker);
  walkerMixer.clipAction(gltf.animations.find((c) => c.name === "Jog")).play();
}

let last = 0;
window.clip = { WIDTH, HEIGHT, LENGTH, SCRIPT };
// Renders time t (seconds) and returns the frame as base64 RGBA, bottom row first.
window.frameAt = (t) => {
  mixer.update(t - last);
  walkerMixer?.update(t - last);
  last = t;
  const pose = poseAt(t);
  // Facing the camera, the player's left is world +x, the image's right.
  player.position.set(pose.side, pose.lift, 0);
  player.scale.y = 1 - 0.3 * pose.squash;
  raiseArms(pose.arms);
  if (walker) {
    const k = (t - WALKER.start) / (WALKER.end - WALKER.start);
    walker.visible = k > 0 && k < 1;
    walker.position.set(WALKER.from + k * (WALKER.to - WALKER.from), body.position.y, WALKER.z);
  }
  renderer.render(scene, camera);
  const gl = renderer.getContext();
  const pixels = new Uint8Array(WIDTH * HEIGHT * 4);
  gl.readPixels(0, 0, WIDTH, HEIGHT, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  let binary = "";
  for (let i = 0; i < pixels.length; i += 0x8000) binary += String.fromCharCode(...pixels.subarray(i, i + 0x8000));
  return btoa(binary);
};
window.ready = true;
