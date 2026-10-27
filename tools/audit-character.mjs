// Evaluate the shipped, compressed skin through Three.js, independently of Blender.
// Images are omitted from this geometry-only audit; vertex/morph/animation data is unchanged.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createCharacter } from "../src/game/character.js";

const file =
  process.argv[2] ?? fileURLToPath(new URL("../public/assets/models/squirrel.glb", import.meta.url));
const source = readFileSync(file);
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
for (const name of ["Jog", "Run"]) {
const run = gltf.animations.find((clip) => clip.name === name);
if (run) {
  mixer.stopAllAction();
  mixer.clipAction(run).reset().play();
  const gait = report[name + "Gait"] = {};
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
    gait[side] = {
      backwardGroundTravel: +backwardTravel.toFixed(3),
      forwardGroundTravel: +forwardTravel.toFixed(3),
    };
    if (backwardTravel < 0.2 || backwardTravel < forwardTravel * 2)
      failed = true;
  }
}
}
// Both gaits are sampled at the same phase in the game. Check the blended
// skin too: safe endpoints alone do not guarantee safe intermediate poses.
const jogClip = gltf.animations.find((clip) => clip.name === "Jog");
const runClip = gltf.animations.find((clip) => clip.name === "Run");
report.gaitBlends = [];
if (jogClip && runClip) {
  if (Math.abs(jogClip.duration - runClip.duration) > 1e-5)
    throw new Error("Jog and run no longer share a cycle duration");
  for (const blend of [0.25, 0.5, 0.75]) {
    mixer.stopAllAction();
    mixer.clipAction(jogClip).reset().setEffectiveWeight(1-blend).play();
    mixer.clipAction(runClip).reset().setEffectiveWeight(blend).play();
    let minY = Infinity, maxContact = -Infinity;
    for (let sample = 0; sample < 32; sample++) {
      mixer.setTime(runClip.duration * sample / 32);
      gltf.scene.updateMatrixWorld(true);
      let floor = Infinity;
      for (const mesh of meshes) {
        mesh.skeleton?.update();
        for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
          mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
          if (![v.x,v.y,v.z].every(Number.isFinite))
            throw new Error("Non-finite blended gait vertex");
          floor = Math.min(floor, v.y);
        }
      }
      minY = Math.min(minY, floor);
      maxContact = Math.max(maxContact, floor);
    }
    report.gaitBlends.push({blend, minY:+minY.toFixed(3),maxContact:+maxContact.toFixed(3)});
    if (minY < -0.04 || maxContact > 0.10) failed = true;
  }
}
// Exercise the actual runtime mixer too; clip-only checks cannot catch
// action-weight, interruption, or synchronization mistakes.
mixer.stopAllAction();
const loadAsync = GLTFLoader.prototype.loadAsync;
GLTFLoader.prototype.loadAsync = async () => gltf;
const character = createCharacter(`/assets/models/${basename(file)}`);
try { await character.ready; } finally { GLTFLoader.prototype.loadAsync = loadAsync; }
const model = {state:"ready",speed:11,lane:1,x:0,y:0,vy:0,slide:0,magnet:0,invincible:0};
for(let i=0;i<60;i++) character.update(1/60,model);
report.runtimeGaits = [];
for(const speed of [11,15.5,23]) {
  model.state="running";model.speed=speed;
  for(let i=0;i<60;i++) character.update(1/60,model);
  let minY=Infinity,maxContact=-Infinity;
  for(let sample=0;sample<60;sample++) {
    character.update(1/60,model);
    character.root.updateMatrixWorld(true);
    let floor=Infinity;
    for(const mesh of meshes) {
      mesh.skeleton?.update();
      for(let i=0;i<mesh.geometry.attributes.position.count;i++) {
        mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
        floor=Math.min(floor,v.y);
      }
    }
    minY=Math.min(minY,floor);maxContact=Math.max(maxContact,floor);
  }
  report.runtimeGaits.push({speed,minY:+minY.toFixed(3),maxContact:+maxContact.toFixed(3)});
  if(minY<-.04||maxContact>.10) failed=true;
}
// Re-enter locomotion after both interruptible actions; companion Jog must
// fade out rather than contaminating Slide, and resume at a shared phase.
report.runtimeInterruptions = [];
for (const pose of ["Jump", "Slide"]) {
  model.y = pose === "Jump" ? 0.45 : 0;
  model.slide = pose === "Slide" ? 1 : 0;
  for(let i=0;i<45;i++) character.update(1/60,model);
  character.root.updateMatrixWorld(true);
  let height=-Infinity;
  for(const mesh of meshes) {
    mesh.skeleton?.update();
    for(let i=0;i<mesh.geometry.attributes.position.count;i++) {
      mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
      height=Math.max(height,v.y);
    }
  }
  if(pose==="Slide" && height>1.585) failed=true;
  report.runtimeInterruptions.push({pose,maxY:+height.toFixed(3)});
  model.y=0;model.slide=0;
  for(let i=0;i<60;i++) character.update(1/60,model);
}
console.log(JSON.stringify(report, null, 2));
if (failed) {
  console.error(
    "Character pose exceeds clearance tolerance or run ground phase is reversed.",
  );
  process.exitCode = 1;
}
