// Evaluate the shipped, compressed skin through Three.js, independently of Blender.
// Images are omitted from this geometry-only audit; vertex/morph/animation data is unchanged.
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

const source = readFileSync(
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
console.log(JSON.stringify(report, null, 2));
if (failed) {
  console.error("Character pose exceeds floor/slide clearance tolerance.");
  process.exitCode = 1;
}
