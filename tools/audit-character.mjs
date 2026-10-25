// Evaluate the shipped, compressed skin through Three.js, independently of Blender.
// Images are omitted from this geometry-only audit; vertex/morph/animation data is unchanged.
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const source = readFileSync(
  process.argv[2] ??
    new URL("../public/assets/models/valet.glb", import.meta.url),
);
const jsonLength = source.readUInt32LE(12);
const doc = JSON.parse(source.subarray(20, 20 + jsonLength).toString());
for (const material of doc.materials ?? []) {
  for (const key of Object.keys(material))
    if (key.endsWith("Texture")) delete material[key];
  for (const key of Object.keys(material.pbrMetallicRoughness ?? {}))
    if (key.endsWith("Texture")) delete material.pbrMetallicRoughness[key];
  delete material.extensions;
}
const json = Buffer.from(JSON.stringify(doc));
const padded = Buffer.alloc(Math.ceil(json.length / 4) * 4, 32);
json.copy(padded);
const binary = source.subarray(20 + jsonLength);
const output = Buffer.alloc(20 + padded.length + binary.length);
output.writeUInt32LE(0x46546c67, 0);
output.writeUInt32LE(2, 4);
output.writeUInt32LE(output.length, 8);
output.writeUInt32LE(padded.length, 12);
output.writeUInt32LE(0x4e4f534a, 16);
padded.copy(output, 20);
binary.copy(output, 20 + padded.length);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const gltf = await loader.parseAsync(
  output.buffer.slice(output.byteOffset, output.byteOffset + output.byteLength),
  "",
);
const meshes = [];
gltf.scene.traverse((node) => {
  if (node.isMesh) meshes.push(node);
});
const mixer = new THREE.AnimationMixer(gltf.scene),
  v = new THREE.Vector3();
const report = {
  bytes: source.length,
  meshes: meshes.length,
  vertices: meshes.reduce(
    (n, m) => n + m.geometry.attributes.position.count,
    0,
  ),
  clips: {},
};
let failed = false;
for (const clip of gltf.animations) {
  mixer.stopAllAction();
  const action = mixer.clipAction(clip).reset().play();
  let min = Infinity,
    max = -Infinity,
    lowestContact = Infinity,
    highestContact = -Infinity;
  for (let sample = 0; sample <= 16; sample++) {
    mixer.setTime((clip.duration * sample) / 16);
    gltf.scene.updateMatrixWorld(true);
    for (const mesh of meshes) mesh.skeleton?.update();
    let frameMin = Infinity;
    for (const mesh of meshes)
      for (
        let index = 0;
        index < mesh.geometry.attributes.position.count;
        index++
      ) {
        mesh.getVertexPosition(index, v).applyMatrix4(mesh.matrixWorld);
        if (![v.x, v.y, v.z].every(Number.isFinite))
          throw new Error(`Invalid deformed vertex in ${clip.name}`);
        min = Math.min(min, v.y);
        max = Math.max(max, v.y);
        frameMin = Math.min(frameMin, v.y);
      }
    lowestContact = Math.min(lowestContact, frameMin);
    highestContact = Math.max(highestContact, frameMin);
  }
  report.clips[clip.name] = {
    duration: clip.duration,
    minY: +min.toFixed(3),
    maxY: +max.toFixed(3),
    contactRange: [+lowestContact.toFixed(3), +highestContact.toFixed(3)],
  };
  // Slide's collider leaves 1.585m below the overhead obstacle.
  if (min < -0.08 || (clip.name === "Slide" && max > 1.585)) failed = true;
  action.stop();
}
// In-place forward locomotion faces -Z: the grounded foot must travel +Z
// (backward beneath the body). An inverted recovery phase looks like backpedaling.
const run = gltf.animations.find((clip) => clip.name === "Run");
if (run) {
  mixer.stopAllAction();
  mixer.clipAction(run).reset().play();
  report.runGait = {};
  for (const side of ["L", "R"]) {
    const foot = gltf.scene.getObjectByName(`foot_${side}`);
    const samples = [];
    for (let i = 0; i <= 96; i++) {
      mixer.setTime((run.duration * i) / 96);
      gltf.scene.updateMatrixWorld(true);
      samples.push(foot.getWorldPosition(new THREE.Vector3()));
    }
    const floor = Math.min(...samples.map((p) => p.y));
    let backwardTravel = 0,
      forwardTravel = 0;
    for (let i = 1; i < samples.length; i++) {
      if (Math.max(samples[i].y, samples[i - 1].y) > floor + 0.12) continue;
      const dz = samples[i].z - samples[i - 1].z;
      backwardTravel += Math.max(0, dz);
      forwardTravel += Math.max(0, -dz);
    }
    report.runGait[side] = {
      backwardGroundTravel: +backwardTravel.toFixed(3),
      forwardGroundTravel: +forwardTravel.toFixed(3),
    };
    if (backwardTravel < 0.2 || backwardTravel < forwardTravel * 2)
      failed = true;
  }
}
console.log(JSON.stringify(report, null, 2));
if (failed) {
  console.error(
    "Character pose exceeds clearance tolerance or run ground phase is reversed.",
  );
  process.exitCode = 1;
}
