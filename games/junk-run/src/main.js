import "./style.css";
import * as THREE from "three";
import districtUrl from "./data/district.bin.gz?url";
import { createChaseCamera } from "./chase-camera.js";
import { PALETTE, VIEW, buildCity } from "./city.js";
import { decodeDistrict } from "./district-format.js";
import { createHud } from "./hud.js";
import { createInput } from "./input.js";
import { createMarkers } from "./markers.js";
import { createMeasure } from "./measure.js";
import { RENDERERS, createRenderer } from "./renderer.js";
import { RULES, createRun, distanceToTarget, stepRun } from "./run.js";
import { STEP, createTruck, forwardSpeed, speedOf, stepTruck } from "./truck.js";
import { buildTruck } from "./truck-model.js";
import { createWorld, nearestRoad } from "./world.js";

const params = new URLSearchParams(location.search);
const kind = RENDERERS.includes(params.get("renderer")) ? params.get("renderer") : "webgl";
// ?clock=600 gives scripted drives a longer shift.
const rules = { ...RULES, clock: Number(params.get("clock")) || RULES.clock };

async function loadDistrict() {
  const res = await fetch(districtUrl);
  if (!res.ok) throw new Error(`district: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Served as raw gzip; a host that decodes it on the way leaves the JRD1 bytes, so check before inflating.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

const [district, gfx] = await Promise.all([loadDistrict().then(decodeDistrict), createRenderer(kind)]);
const world = createWorld(district);
const { renderer } = gfx;
const app = document.querySelector("#app");
app.append(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(PALETTE.fog, 160, VIEW - 20);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 2000);
scene.add(new THREE.HemisphereLight("#cfe0ee", "#a08670", 1.75));
const sun = new THREE.DirectionalLight("#ffd29a", 2.4);
const SUN_FROM = new THREE.Vector3(-0.62, 0.62, 0.32).normalize().multiplyScalar(160);
const SHADOW_HALF = 80;
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 420 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

const city = buildCity(district, scene);
const model = buildTruck();
scene.add(model.root);
const markers = createMarkers(scene, world);
const chase = createChaseCamera(camera, world);
const hud = createHud(app);
const measure = params.has("measure") ? createMeasure(gfx, { draw: () => renderer.render(scene, camera), frame }) : null;

let truck;
let run;
let prev;
function startShift() {
  truck = createTruck(district.start, world);
  run = createRun(district.stops, district.start, rules);
  prev = { ...truck };
  chase.snap();
  hud.hideResult();
}
startShift();

const input = createInput((code) => {
  if (code === "Enter" && run.phase === "over") startShift();
  if (code === "KeyR" && run.phase === "driving") {
    const p = nearestRoad(district, truck.x, truck.z, truck.heading);
    Object.assign(truck, createTruck(p, world));
    prev = { ...truck };
  }
});
const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: true };

addEventListener("resize", resize);
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
resize();

// The drawn truck: interpolated between physics steps, tilted to the ground under its axles, and sprung on top
// of that by acceleration and cornering. The camera follows the same interpolated pose.
const view = { pitch: 0, roll: 0, squat: 0, lean: 0, lastSpeed: 0 };
const pose = {};
function poseTruck(alpha, dt) {
  const x = prev.x + (truck.x - prev.x) * alpha;
  const y = prev.y + (truck.y - prev.y) * alpha;
  const z = prev.z + (truck.z - prev.z) * alpha;
  const heading = prev.heading + (truck.heading - prev.heading) * alpha;
  const fx = Math.sin(heading), fz = Math.cos(heading);
  let pitch, roll;
  if (truck.grounded) {
    const front = world.heightAt(x + fx * 2.4, z + fz * 2.4);
    const back = world.heightAt(x - fx * 1.8, z - fz * 1.8);
    const left = world.heightAt(x + fz * 1.1, z - fx * 1.1);
    const right = world.heightAt(x - fz * 1.1, z + fx * 1.1);
    pitch = -Math.atan2(front - back, 4.2);
    roll = Math.atan2(left - right, 2.2);
  } else {
    pitch = -Math.atan2(truck.vy, Math.max(4, speedOf(truck))) * 0.7;
    roll = view.roll * 0.98;
  }
  const k = 1 - Math.exp(-(truck.grounded ? 14 : 3) * dt);
  view.pitch += (pitch - view.pitch) * k;
  view.roll += (roll - view.roll) * k;
  const v = forwardSpeed(truck);
  const accel = dt > 0 ? (v - view.lastSpeed) / dt : 0;
  view.lastSpeed = v;
  view.squat += (Math.max(-0.07, Math.min(0.07, -accel * 0.006)) - view.squat) * (1 - Math.exp(-6 * dt));
  view.lean += (Math.max(-0.08, Math.min(0.08, truck.yawRate * v * 0.006)) - view.lean) * (1 - Math.exp(-5 * dt));
  model.root.position.set(x, y, z);
  model.root.rotation.set(view.pitch, heading, view.roll, "YXZ");
  model.body.rotation.set(view.squat, 0, view.lean);
  model.animate(input.controls.steer, v * dt);
  return Object.assign(pose, truck, { x, y, z, heading });
}

const texel = (SHADOW_HALF * 2) / 2048;
function placeSun() {
  const sx = Math.round(truck.x / texel) * texel;
  const sz = Math.round(truck.z / texel) * texel;
  sun.target.position.set(sx, truck.y, sz);
  sun.position.copy(sun.target.position).add(SUN_FROM);
}

let last = 0;
let acc = 0;
function frame(now) {
  const t0 = performance.now();
  const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  const controls = input.update(dt);
  acc += dt;
  while (acc >= STEP) {
    prev.x = truck.x;
    prev.y = truck.y;
    prev.z = truck.z;
    prev.heading = truck.heading;
    if (run.phase !== "countdown") stepTruck(truck, run.phase === "driving" ? controls : IDLE, STEP, world);
    for (const e of stepRun(run, truck, STEP)) {
      if (e.type === "go") hud.say("Go", now, 0.8);
      if (e.type === "loaded") hud.say(`${e.rank} +${e.bonus}`, now);
      if (e.type === "dumped") hud.say(`+${e.bonus}`, now);
      if (e.type === "over") hud.showResult(run);
    }
    acc -= STEP;
  }
  chase.update(poseTruck(acc / STEP, dt), dt);
  model.setLoad(run.load);
  placeSun();
  city.update(camera);
  markers.update(run, truck, now / 1000);
  hud.update(run, distanceToTarget(run, truck.x, truck.z), speedOf(truck), now);
  renderer.render(scene, camera);
  measure?.frame(now, performance.now() - t0);
}
renderer.setAnimationLoop(frame);

// For scripted drives and measurements: read-only views of the live state.
window.__junk = {
  district,
  scene,
  world,
  get truck() {
    return truck;
  },
  get run() {
    return run;
  },
  renderer: { kind, backend: gfx.backend, device: gfx.device() },
  city: { buildMs: city.buildMs, tiles: city.tiles, tileTriangles: city.tileTriangles },
  ready: true,
};
