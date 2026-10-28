import * as THREE from "three";
import districtUrl from "./data/district.bin.gz?url";
import { createChaseCamera } from "./chase-camera.js";
import { buildCity } from "./city.js";
import { createCurbside } from "./curbside.js";
import { createAudio } from "./audio/index.js";
import { createCourse } from "./course.js";
import { createCourseView } from "./course-view.js";
import { buildPiles } from "./piles.js";
import { JUNK_KINDS } from "./junk-models.js";
import { buildStation } from "./station.js";
import { decodeDistrict } from "./district-format.js";
import { createHud } from "./hud.js";
import { createImpactFx } from "./impact-fx.js";
import { createCallouts } from "./callouts.js";
import { createCalloutView } from "./callout-view.js";
import { createInput } from "./input.js";
import { createMarkers } from "./markers.js";
import { createMeasure } from "./measure.js";
import { RENDERERS, createRenderer } from "./renderer.js";
import { loading, title } from "./shell.js";
import { RULES, createRun, press, stepRun } from "./run.js";
import { isBest, loadRecord, saveRecord, splitDelta } from "./records.js";
import { createCableCars } from "./cable-cars.js";
import { createCableCarView } from "./cable-car-view.js";
import { STEP, createTruck, forwardSpeed, speedOf, stepTruck } from "./truck.js";
import { buildTruck } from "./truck-model.js";
import { createWorld } from "./world.js";

const params = new URLSearchParams(location.search);
const kind = RENDERERS.includes(params.get("renderer")) ? params.get("renderer") : "webgl";

loading.source("code")(1);

async function loadDistrict(onProgress) {
  const res = await fetch(districtUrl);
  if (!res.ok) throw new Error(`district: HTTP ${res.status}`);
  // A host that decodes the gzip on the way sends more bytes than Content-Length says; the bar just tops out early.
  const length = Number(res.headers.get("content-length")) || 0;
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (let r = await reader.read(); !r.done; r = await reader.read()) {
    chunks.push(r.value);
    received += r.value.length;
    if (length) onProgress(received / length);
  }
  const bytes = new Uint8Array(received);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.length;
  }
  onProgress(1);
  // Served as raw gzip; a host that decodes it on the way leaves the JRD1 bytes, so check before inflating.
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer());
}

// The art pass's models may need loading; the placeholder's do not.
const loadArt = (art) => (art.loadArt ? art.loadArt(loading.source("art")) : loading.source("art")(1));
const [district, gfx] = await Promise.all([
  loadDistrict(loading.source("data")).then(decodeDistrict),
  createRenderer(kind),
  import("./junk-models.js").then(loadArt),
]);
const course = createCourse(district);
const site = course.transfer.station;
const world = createWorld(district, course);
const { renderer } = gfx;
const app = document.querySelector("#app");
app.append(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 6000);

const city = buildCity(district, scene, { station: site, keepOut: course.inside });
buildStation(scene, site, world.heightAt, district.buildings.filter((b) => site.covers(b.ring)).map((b) => b.ring));
const piles = buildPiles(course, { heightAt: world.heightAt });
const courseView = createCourseView(scene, course, world.heightAt);
loading.source("scene")(1);
const model = buildTruck();
scene.add(model.root);
const markers = createMarkers(scene, world);
const curbside = createCurbside(scene, world, piles, { tipping: site.floor, recycle: site.recycle });
const chase = createChaseCamera(camera, world);
const hud = createHud(app);
const impacts = createImpactFx(scene, app);
const callouts = createCallouts();
const calloutView = createCalloutView(app);
const burst = {};
const burstAnchor = new THREE.Vector3();
const burstTarget = new THREE.Vector3();
const cableCars = createCableCars(district, { heightAt: world.heightAt, blocked: course.inside });
const cableCarView = createCableCarView(scene, cableCars);
// The cable cars ring their bells as they go.
const audio = createAudio({ bells: cableCars.cars });
const measure = params.has("measure") ? createMeasure(gfx, { draw: () => gfx.render(scene, camera), frame }) : null;

// The personal best, and the one this run is compared against (it only changes when a run beats it).
let record = loadRecord();
let beaten = null; // the record a new best replaced, for the result card's deltas
title.best(record?.time ?? null);

let truck;
let run;
let prev;
let events = [];
let newBest = false;
// The finale: a wide shot of the shed, the load cascading at half speed, the pounds counting up.
let finale = null; // { lb }
let resultAt = null; // when the result card comes up, after the run ends
function startRun(phase) {
  finale = null;
  resultAt = null;
  hud.tally(null);
  truck = createTruck(course.start, world);
  run = createRun(course, RULES, phase);
  prev = { ...truck };
  events = [];
  chase.snap();
  hud.hideResult();
}

startRun("title");

// Time trials live on quick retries: Backspace, or R held for a moment, starts the run again from the countdown.
const RESTART_HOLD = 400; // ms
let restartFrom = null; // when R went down
const restart = () => {
  if (run.phase !== "title") startRun("countdown");
};
const act = (action) => events.push(...press(run, action));
const input = createInput((code) => {
  audio.unlock(`key ${code}`);
  if (code === "KeyM") audio.toggleMute();
  if (code === "Enter") {
    if (run.phase === "title") act("start");
    else if (run.phase === "over" && resultAt === null) startRun("countdown");
    else if (run.phase === "paused") act("resume");
  }
  if (code === "Escape") act(run.phase === "paused" ? "resume" : "pause");
  if (code === "Backspace") restart();
  if (code === "KeyR") restartFrom = performance.now();
});
title.onStart(() => {
  audio.unlock("click");
  if (run.phase === "title") act("start");
});
addEventListener("pointerdown", () => audio.unlock("pointer"));
addEventListener("blur", () => act("pause"));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) act("pause");
  audio.setHidden(document.hidden);
});
const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: true };

addEventListener("resize", resize);
function resize() {
  gfx.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
resize();

// The drawn truck: interpolated between physics steps, tilted to the ground under its axles, and sprung on top
// of that by acceleration and cornering. The camera follows the same interpolated pose.
const view = { pitch: 0, roll: 0, squat: 0, lean: 0, lastSpeed: 0, load: 0 };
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
  // A hit jolts the body on its springs.
  const jolt = impacts.shake * impacts.shake * 0.07;
  // Each piece landing in the box squats the rear a little on the springs.
  view.load *= Math.exp(-3 * dt);
  model.body.rotation.set(view.squat - view.load + Math.sin(performance.now() * 0.041) * jolt, 0, view.lean + Math.sin(performance.now() * 0.033 + 1) * jolt);
  model.animate(input.controls.steer, v * dt);
  return Object.assign(pose, truck, { x, y, z, heading });
}

// The finale's wide shot: from the shed's open side, across the truck to the heap.
const wideFrom = site.at(16, 2);
const wideAt = new THREE.Vector3();
function wideShot() {
  camera.position.set(wideFrom.x, world.heightAt(wideFrom.x, wideFrom.z) + 7.5, wideFrom.z);
  wideAt.set((truck.x + site.floor.x) / 2, truck.y + 1.5, (truck.z + site.floor.z) / 2);
  camera.lookAt(wideAt);
  camera.fov = 64;
  camera.updateProjectionMatrix();
}

// The title looks back up the course at the truck waiting behind the start gantry, drifting slowly across the
// street; Enter hands over to the chase camera.
function titleShot(time) {
  const fx = Math.sin(truck.heading), fz = Math.cos(truck.heading);
  const side = Math.sin(time * 0.18) * 3;
  const x = truck.x + fx * 26 - fz * side, z = truck.z + fz * 26 + fx * side;
  camera.position.set(x, world.heightAt(x, z) + 4.2, z);
  camera.lookAt(truck.x, truck.y + 3.2, truck.z);
}

let last = 0;
let acc = 0;
let clock = 0; // s of game time: frame time, slowed in the finale and held in a hit stop
let hitStop = 0; // s of real time the game holds still
const slowMotion = !matchMedia("(prefers-reduced-motion: reduce)").matches;
function frame(now) {
  const t0 = performance.now();
  const real = last ? Math.min(0.1, (now - last) / 1000) : 0;
  last = now;
  hitStop = Math.max(0, hitStop - real);
  const dt = hitStop > 0 ? 0 : real * (finale && slowMotion && curbside.dumping ? 0.5 : 1);
  clock += dt;
  const controls = input.update(real);
  const moving = run.phase === "driving" || run.phase === "over";
  acc = run.phase === "paused" ? 0 : acc + dt;
  while (acc >= STEP) {
    prev.x = truck.x;
    prev.y = truck.y;
    prev.z = truck.z;
    prev.heading = truck.heading;
    const drive = run.phase === "driving" ? controls : IDLE;
    truck.hit = null;
    if (moving) stepTruck(truck, drive, STEP, world);
    cableCars.step(STEP, truck);
    if (truck.hit) {
      impacts.hit(truck.hit, truck.y);
      callouts.offer("hit", truck.hit.speed);
    }
    if (run.phase !== "paused") audio.step(truck, drive, world, STEP);
    events.push(...stepRun(run, truck, STEP, world));
    acc -= STEP;
  }
  if (restartFrom !== null && !input.down("KeyR")) restartFrom = null;
  if (restartFrom !== null && performance.now() - restartFrom > RESTART_HOLD) {
    restartFrom = null;
    restart();
  }
  for (const e of events) {
    if (e.type === "go") hud.say("GO", now, 0.8);
    if (e.type === "trick") callouts.offer(e.kind);
    if (e.type === "loaded" || e.type === "dumped") {
      e.delta = splitDelta(record, e.index, e.split);
      hud.split(e.type === "dumped" ? null : e.split, e.delta, now);
      if (e.nailed) callouts.offer("nailed");
    }
    if (e.type === "dumped") {
      callouts.offer("finale");
      finale = { lb: 0 };
    }
    if (e.type === "over") {
      newBest = isBest(record, e.time);
      beaten = record;
      if (newBest) {
        record = { time: e.time, splits: [...run.splits] };
        saveRecord(record);
      }
      // The dump plays out before the card.
      resultAt = now + 4000;
      title.best(record.time);
    }
  }
  if (callouts.take(now / 1000, finale !== null && slowMotion, burst)) calloutView.show(burst, now / 1000);
  if (resultAt !== null && now >= resultAt) {
    resultAt = null;
    hud.showResult(run, { record: beaten, best: newBest, aside: true });
    if (newBest) events.push({ type: "best" });
  }
  impacts.update(run.phase === "paused" ? 0 : dt, world.heightAt);
  // While the crew loads, the camera swings round to the curb side so the pile is in view beside the box.
  const loading = run.target.kind === "pickup" && (run.progress > 0 || (run.inRing !== "out" && speedOf(truck) < 2));
  const side = Math.sign(run.target.out.x * -Math.cos(truck.heading) + run.target.out.z * Math.sin(truck.heading));
  chase.update(poseTruck(run.phase === "paused" ? 1 : acc / STEP, run.phase === "paused" ? 0 : dt), dt, impacts.shake, loading ? side * 0.3 : 0);
  if (finale && slowMotion) wideShot();
  if (run.phase === "title") titleShot(now / 1000);
  title.show(run.phase === "title");
  city.update(camera);
  cableCarView.update(world.heightAt);
  courseView.update(run, clock);
  markers.update(run, truck, clock);
  calloutView.update(now / 1000, camera, burstAnchor.set(truck.x, truck.y + 4.2, truck.z), burstTarget.set(run.target.x, truck.y, run.target.z));
  const landings = curbside.update(run, truck, events, clock);
  for (const land of landings) {
    if (land.station !== undefined && finale) hud.tally((finale.lb += JUNK_KINDS[land.kind].lb));
    if (land.station === undefined) view.load += 0.012;
    if (land.last) hitStop = 0.09;
  }
  audio.frame({ run, events, landings, controls, dt, camera, truck });
  events = [];
  hud.update(run, speedOf(truck), now);
  gfx.render(scene, camera);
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
  course,
  audio,
  cableCars,
  // For scripted screenshots: offer a call-out as if its moment happened.
  callout: (kind, speed = 8) => callouts.offer(kind, speed),
  renderer: { kind, backend: gfx.backend, device: gfx.device() },
  city: { buildMs: city.buildMs, tiles: city.tiles, tileTriangles: city.tileTriangles },
  ready: true,
};
