import * as THREE from "three";
import districtUrl from "./data/district.bin.gz?url";
import { createChaseCamera } from "./chase-camera.js";
import { buildCity } from "./city.js";
import { createCurbside } from "./curbside.js";
import { createAudio } from "./audio/index.js";
import { createCourse } from "./course.js";
import { buildPiles } from "./piles.js";
import { JUNK_KINDS } from "./junk-models.js";
import { buildStation } from "./station.js";
import { decodeDistrict } from "./district-format.js";
import { createHud } from "./hud.js";
import { createImpactFx } from "./impact-fx.js";
import { CALLOUTS, createCallouts } from "./callouts.js";
import { createCalloutView } from "./callout-view.js";
import { createInput } from "./input.js";
import { createMarkers } from "./markers.js";
import { createMeasure } from "./measure.js";
import { RENDERERS, createRenderer } from "./renderer.js";
import { intro, loading, title } from "./shell.js";
import { RULES, createRun, penalize, press, stepRun } from "./run.js";
import { isBest, loadRecord, saveRecord, splitDelta } from "./records.js";
import { artData } from "./art.js";
import { MIN_BLOCK_AREA, ringArea } from "./dispatch.js";
import { TURN_PREVIEW, createGuide, paceTimes, turnReach } from "./guide.js";
import { cleanInitials, fetchBoard, isAllowedInitials, qualifies, submitRun } from "./leaderboard.js";
import { createRoadIndex } from "./road-index.js";
import { SAFETY, createSafety } from "./safety.js";
import { createSignalsView } from "./signals-view.js";
import { createBlockLookup } from "./streets.js";
import { STATION_KEEP_CLEAR, createTraffic, matchSignals, signalAt, timeLights } from "./traffic.js";
import { createTrafficView } from "./traffic-view.js";
import { STEP, createTruck, forwardSpeed, speedOf, stepTruck } from "./truck.js";
import { buildTruck } from "./truck-model.js";
import { createWorld } from "./world.js";
import { createIntroCamera } from "./intro-camera.js";
import { DIVE_HALF } from "./intro.js";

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

const city = buildCity(district, scene, { station: site });
buildStation(scene, site, world.heightAt, district.buildings.filter((b) => site.covers(b.ring)).map((b) => b.ring));
const piles = buildPiles(course, { heightAt: world.heightAt });
loading.source("scene")(1);
const model = buildTruck();
scene.add(model.root);
const markers = createMarkers(scene, world);
const curbside = createCurbside(scene, world, piles, { tipping: site.floor, recycle: site.recycle });
const chase = createChaseCamera(camera, world);
const introCamera = createIntroCamera(world);
const hud = createHud(app);
const impacts = createImpactFx(scene, app);
const callouts = createCallouts();
const calloutView = createCalloutView(app);
const burst = {};
const burstAnchor = new THREE.Vector3();
const burstTarget = new THREE.Vector3();
// Traffic, the signals it obeys, and the live lights at every signalled junction.
const signals = matchSignals(district, artData()?.streets);
// In the street in front of the station's driveway; the arrow points from there into the shed.
const stationDoor = site.at(-6, -course.transfer.sidewalk - 7);
// No traffic through the station's yard, and none stopping across its driveway.
const traffic = createTraffic(district, {
  heightAt: world.heightAt,
  signalNodes: signals.nodes,
  keepOut: (x, z) => site.inside(x, z),
  keepClear: [{ x: stationDoor.x, z: stationDoor.z, r: STATION_KEEP_CLEAR }],
});
const trafficView = createTrafficView(scene, traffic);
const signalsView = createSignalsView(scene, city.signals, traffic.net, signals.of);
// The way to each stop, and where the truck is on the streets, for the arrow and the examiner.
const roads = createRoadIndex(traffic.net);
const targets = [
  ...course.jobs.map((j) => ({ x: j.x, z: j.z, heading: j.heading })),
  { x: stationDoor.x, z: stationDoor.z, heading: course.transfer.heading, aim: { x: course.transfer.x, z: course.transfer.z } },
];
// The arrow's way: the shortest, wrong-way streets included. The lights are timed for the legal one.
const guide = createGuide(traffic.net, roads, targets, { links: district.roads.links });
// The lights along the course run as a green wave for a driver keeping a legal pace from GO; each run starts the
// signals' clock at its countdown, so the wave meets it.
timeLights(traffic.net, paceTimes(createGuide(traffic.net, roads, targets).walk(course.start.x, course.start.z, course.start.heading), RULES.countdown));
const sidewalk = createBlockLookup(district.blocks.filter((r) => ringArea(r) >= MIN_BLOCK_AREA).map((ring) => ({ ring })));
const newSafety = () =>
  createSafety({
    links: district.roads.links,
    index: roads,
    sidewalkAt: (x, z) => Boolean(sidewalk(x, z)),
    // The station's driveway crosses the sidewalk.
    exempt: (x, z) => site.inside(x, z) || Math.hypot(x - stationDoor.x, z - stationDoor.z) < 14,
  });
// The cable cars ring their bells as they go.
const audio = createAudio({ bells: traffic.vehicles.filter((v) => v.kind === "cable") });
const measure = params.has("measure") ? createMeasure(gfx, { draw: () => gfx.render(scene, camera), frame }) : null;

// The personal best, and the one this run is compared against (it only changes when a run beats it).
let record = loadRecord();
let beaten = null; // the record a new best replaced, for the result card's deltas
title.best(record?.time ?? null);

let truck;
let run;
let safety;
let prev;
let events = [];
let newBest = false;
// The finale: a wide shot of the shed, the load cascading at half speed, the pounds counting up.
let finale = null; // { lb }
let resultAt = null; // when the result card comes up, after the run ends
// The leaderboard on the result card: null until it is up; entry: this run's initials while they are typed.
let board = null; // { entries, shared, mine, rank, entry: { letters } | null, loading, sending }
function startRun(phase) {
  finale = null;
  resultAt = null;
  board = null;
  hud.tally(null);
  truck = createTruck(course.start, world);
  run = createRun(course, RULES, phase);
  safety = newSafety();
  prev = { ...truck };
  events = [];
  chase.snap();
  hud.hideResult();
  traffic.populate(truck);
  if (phase === "countdown") traffic.setTime(0);
}

// True where the camera could see a point, so traffic is only ever moved out of sight.
const viewDir = new THREE.Vector3();
function inView(x, z) {
  const dx = x - camera.position.x, dz = z - camera.position.z;
  const d = Math.hypot(dx, dz);
  if (d < 60) return true;
  if (d > 420) return false;
  return (dx * viewDir.x + dz * viewDir.z) / (d * Math.hypot(viewDir.x, viewDir.z) || 1) > 0.45;
}

startRun("title");

// Quick retries: Backspace, or R held for a moment, starts the run again from the countdown.
const RESTART_HOLD = 400; // ms
let restartFrom = null; // when R went down
const restart = () => {
  if (run.phase !== "title") startRun("countdown");
};
const act = (action) => {
  const happened = press(run, action);
  if (happened.some((e) => e.type === "countdown")) traffic.setTime(0);
  events.push(...happened);
};
const INITIALS_KEY = "junk-run-initials";
const typing = () => Boolean(board?.entry);
const input = createInput((code) => {
  audio.unlock(`key ${code}`);
  // During the opening, a key skips to the title.
  if (intro.playing()) return intro.skip();
  if (typing()) return typeInitials(code);
  if (code === "KeyM") audio.toggleMute();
  if (code === "Enter") {
    if (run.phase === "title") act("start");
    else if (run.phase === "over" && resultAt === null && board && !board.loading && !board.sending) startRun("countdown");
    else if (run.phase === "paused") act("resume");
  }
  if (code === "Escape") act(run.phase === "paused" ? "resume" : "pause");
  if (code === "Backspace") restart();
  if (code === "KeyR") restartFrom = performance.now();
});

// The leaderboard after a run: fetched, then either this run's initials typed in (when it makes the board) and
// sent, or shown as it stands.
function openBoard() {
  board = { entries: [], shared: false, mine: -1, rank: null, entry: null, loading: true };
  hud.board(board);
  const mine = run;
  fetchBoard().then((b) => {
    if (run !== mine) return;
    Object.assign(board, b, { loading: false });
    if (qualifies(b.entries, run.time)) {
      let saved = "";
      try {
        saved = cleanInitials(localStorage.getItem(INITIALS_KEY) ?? "");
      } catch {}
      board.entry = { letters: saved.split("") };
    }
    hud.board(board);
  });
}
function typeInitials(code) {
  const entry = board.entry;
  if (/^Key[A-Z]$/.test(code) && entry.letters.length < 3) entry.letters.push(code.slice(3));
  else if (code === "Backspace") entry.letters.pop();
  else if (code === "Enter" && entry.letters.length === 3 && isAllowedInitials(entry.letters.join("")) && !board.sending) {
    const initials = entry.letters.join("");
    try {
      localStorage.setItem(INITIALS_KEY, initials);
    } catch {}
    board.sending = true;
    board.entry = null;
    board.loading = true;
    hud.board(board);
    const mine = run;
    // The board ranks the time on the stopwatch; the safety score rides along to show beside it.
    submitRun({ initials, time: run.time, safety: run.safety, infractions: run.infractions.length }).then((r) => {
      if (run !== mine) return;
      board.sending = false;
      board.loading = false;
      board.entries = r.entries;
      board.shared = r.shared;
      board.rank = r.rank;
      board.mine = r.rank && r.rank <= r.entries.length ? r.rank - 1 : -1;
      hud.board(board);
    });
    return;
  } else if (code === "Escape") board.entry = null;
  hud.board(board);
}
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

// The title looks back at the truck parked at the top of Nob Hill, drifting slowly across the street; Enter hands
// over to the chase camera. The opening (intro.js) flies down into it from the plan of the road test.
const titleView = { eye: new THREE.Vector3(), at: new THREE.Vector3() };
function titlePose(time) {
  const fx = Math.sin(truck.heading), fz = Math.cos(truck.heading);
  const side = Math.sin(time * 0.18) * 3;
  const x = truck.x + fx * 26 - fz * side, z = truck.z + fz * 26 + fx * side;
  titleView.eye.set(x, world.heightAt(x, z) + 4.2, z);
  titleView.at.set(truck.x, truck.y + 3.2, truck.z);
  return titleView;
}
function titleShot(time) {
  const view = intro.view(time * 1000);
  if (view?.overhead) return introCamera.overhead(camera, view.overhead);
  const pose = titlePose(time);
  if (view) return introCamera.flight(camera, view.flight, pose, { x: Math.sin(truck.heading), z: Math.cos(truck.heading) }, DIVE_HALF);
  camera.position.copy(pose.eye);
  camera.lookAt(pose.at);
}

// ?autoplay=1 (the gallery's preview recording): the careful stand-in driver from the simulator drives instead of
// the keys, along the guide's route, stopping for red lights and hanging back from traffic. ?autoplay=wild floors it
// and ignores both, the way the game is meant to be played.
let autopilot = null;
if (params.has("autoplay")) {
  const { createPilot, densify, stopLineAhead } = await import("../tools/autopilot.mjs");
  const wild = params.get("autoplay") === "wild";
  const controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, horn: false };
  let target = null;
  let pilot = null;
  autopilot = {
    update(real) {
      if (run.phase !== "driving") return controls;
      if (run.target !== target) {
        target = run.target;
        const path = guide.path(target.index, truck.x, truck.z, truck.heading);
        pilot = createPilot(densify(path ?? [truck.x, truck.z, target.x, target.z]), wild ? { pace: 1.4 } : { cap: SAFETY.limit - 0.3 });
      }
      const near = traffic.vehicles
        .filter((v) => v.live && Math.abs(v.x - truck.x) < 60 && Math.abs(v.z - truck.z) < 60)
        .map((v) => ({ x: v.x + v.offX, z: v.z + v.offZ, vx: Math.sin(v.heading) * v.v, vz: Math.cos(v.heading) * v.v }));
      const keys = pilot.keys(truck, target, run.time, wild ? {} : { hold: stopLineAhead(roads, truck, traffic.time), traffic: near });
      const want = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      controls.steer += (want - controls.steer) * (1 - Math.exp(-(want === 0 ? 10 : 5) * real));
      controls.throttle = keys.gas ? 1 : 0;
      controls.brake = keys.brake ? 1 : 0;
      return controls;
    },
  };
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
  const controls = autopilot ? autopilot.update(real) : input.update(real);
  const moving = run.phase === "driving" || run.phase === "over";
  acc = run.phase === "paused" ? 0 : acc + dt;
  while (acc >= STEP) {
    prev.x = truck.x;
    prev.y = truck.y;
    prev.z = truck.z;
    prev.heading = truck.heading;
    const drive = run.phase === "driving" ? controls : IDLE;
    truck.hit = null;
    truck.bump = 0;
    if (moving) stepTruck(truck, drive, STEP, world);
    const wallBump = truck.bump;
    const wallHit = truck.hit;
    const hits = traffic.step(STEP, truck, { view: inView, elapsed: run.time });
    if (wallHit) impacts.hit(wallHit, truck.y);
    // A car bumped: a jolt, not a show. The damage report counts it.
    if (truck.hit && truck.hit !== wallHit) impacts.hit({ ...truck.hit, speed: Math.min(truck.hit.speed, 2.5) }, truck.y);
    if (run.phase === "driving") for (const kind of safety.step(truck, STEP, { wallBump, hits, traffic })) events.push(...penalize(run, kind));
    for (const h of traffic.honks) events.push({ type: "honk", near: Math.hypot(h.x - truck.x, h.z - truck.z) });
    traffic.honks.length = 0;
    if (run.phase !== "paused") audio.step(truck, drive, world, STEP);
    events.push(...stepRun(run, truck, STEP));
    acc -= STEP;
  }
  if (restartFrom !== null && (!input.down("KeyR") || typing())) restartFrom = null;
  if (restartFrom !== null && performance.now() - restartFrom > RESTART_HOLD) {
    restartFrom = null;
    restart();
  }
  for (const e of events) {
    if (e.type === "go") hud.say("GO", now, 0.8);
    if (e.type === "loaded" || e.type === "dumped") {
      e.delta = splitDelta(record, e.index, e.split);
      hud.split(e.type === "dumped" ? null : e.split, e.delta, now);
      if (e.nailed) callouts.offer("nailed");
      if (e.hustled) callouts.offer("hustle");
    }
    if (e.type === "infraction" && CALLOUTS[e.kind]) callouts.offer(e.kind);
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
  if (callouts.take(now / 1000, finale !== null && slowMotion, burst)) {
    // A wild moment shows how many of them so far.
    const count = burst.tone === "hit" ? run.infractions.filter((f) => f.kind === burst.kind).length : 0;
    if (count > 1) burst.word = `${burst.word} ×${count}`;
    calloutView.show(burst, now / 1000);
  }
  if (resultAt !== null && now >= resultAt) {
    resultAt = null;
    hud.showResult(run, { record: beaten, best: newBest, aside: true });
    openBoard();
    if (newBest) events.push({ type: "best" });
  }
  impacts.update(run.phase === "paused" ? 0 : dt, world.heightAt);
  camera.getWorldDirection(viewDir);
  // While the crew loads, the camera swings round to the curb side so the pile is in view beside the box.
  const loading = run.target.kind === "pickup" && (run.progress > 0 || (run.inRing !== "out" && speedOf(truck) < 2));
  const side = Math.sign(run.target.out.x * -Math.cos(truck.heading) + run.target.out.z * Math.sin(truck.heading));
  chase.update(poseTruck(run.phase === "paused" ? 1 : acc / STEP, run.phase === "paused" ? 0 : dt), dt, impacts.shake, loading ? side * 0.3 : 0);
  if (finale && slowMotion) wideShot();
  if (run.phase === "title") titleShot(now / 1000);
  title.show(run.phase === "title");
  city.update(camera);
  trafficView.update(camera, world.heightAt, run.phase === "paused" ? 0 : dt);
  signalsView.update(traffic.time);
  const way = guide.route(run.target.index, truck.x, truck.z, truck.heading, 28, TURN_PREVIEW);
  markers.update(run, truck, clock, camera, way);
  hud.turn(run.phase === "driving" ? way.turn : null, way.turn !== null && way.turn.metres <= turnReach(speedOf(truck)));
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
  // While the plan covers the city there is nothing to draw.
  if (!intro.covered()) gfx.render(scene, camera);
  measure?.frame(now, performance.now() - t0);
}
renderer.setAnimationLoop(frame);

// Before the plan dissolves into it, the city's shaders are built for each of the opening's ends (the dive's last
// framing and the title shot) as the last of the loading, then, once the finished plan stands still, the city is
// drawn from both behind it so the handover does not stall.
{
  const shots = [
    () => introCamera.overhead(camera, { x: course.start.x, z: course.start.z, h: DIVE_HALF }),
    () => {
      const pose = titlePose(0);
      camera.position.copy(pose.eye);
      camera.lookAt(pose.at);
    },
  ];
  const warm = loading.source("warm");
  for (const [i, shot] of shots.entries()) {
    shot();
    city.update(camera);
    await renderer.compileAsync?.(scene, camera).catch(() => {});
    warm((i + 1) / shots.length);
  }
  await intro.traced();
  for (const shot of shots) {
    shot();
    city.update(camera);
    gfx.render(scene, camera);
  }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  intro.ready();
}

// For scripted drives and measurements: read-only views of the live state.
window.__junk = {
  district,
  scene,
  camera,
  world,
  get truck() {
    return truck;
  },
  get run() {
    return run;
  },
  course,
  audio,
  traffic,
  guide,
  roads,
  signalAt,
  // For scripted screenshots: offer a call-out as if its moment happened.
  callout: (kind, speed = 8) => callouts.offer(kind, speed),
  renderer: { kind, backend: gfx.backend, device: gfx.device() },
  city: { buildMs: city.buildMs, tiles: city.tiles, tileTriangles: city.tileTriangles },
  ready: true,
  // False until the opening has handed over to the title.
  get titled() {
    return !intro.playing();
  },
};
