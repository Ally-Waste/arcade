// Drives whole time trials in node with the autopilot under the real rules and the real barriers: how long each
// stand-in driver takes, its splits, and its contacts. Each pace is a driver: the same route-following keys with
// every target speed scaled. --shortcut takes the alleys, --style slides through the corners on the handbrake.
//
//   node games/junk-run/tools/simulate.mjs [--paces 1,1.25,1.5] [--shortcut] [--style] [--json out.json]

import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createCourse } from "../src/course.js";
import { decodeDistrict } from "../src/district-format.js";
import { RULES, createRun, press, stepRun } from "../src/run.js";
import { STEP, createTruck, stepTruck } from "../src/truck.js";
import { createWorld } from "../src/world.js";
import { along, createPilot, plan } from "./autopilot.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);

const district = decodeDistrict(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url))));
export const course = createCourse(district);
export const world = createWorld(district, course);
// In the street in front of the station's driveway, lined up with the ring inside.
export const stationDoor = course.transfer.station.at(-6, -course.transfer.sidewalk - 7);

export function simulate(pace, { shortcut = false, style = false, limit = 400 } = {}) {
  const graph = course.graph(true);
  let progress = 0; // m along the route line passed
  const truck = createTruck(course.start, world);
  const run = createRun(course, RULES);
  press(run, "start");
  while (run.phase === "countdown") stepRun(run, truck, STEP);
  const controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  let pilot = null;
  let target = null;
  let keys = {};
  let stuck = 0;
  let maxAir = 0;
  const tricks = {};
  for (let t = 0; run.phase === "driving" && t < limit; t += STEP) {
    if (run.target !== target) {
      target = run.target;
      // The route line to each stop; with --shortcut the last leg is planned over the alleys too.
      const leg = along(course.line, truck, target, progress, target.kind === "transfer" ? stationDoor : null);
      progress = leg.at;
      pilot = createPilot(shortcut && target.kind === "transfer" ? [...plan(graph, truck, stationDoor), target.x, target.z] : leg.route, pace);
    }
    if (Math.round(t / STEP) % 4 === 0) keys = pilot.keys(truck, target, t);
    const want = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    controls.steer += (want - controls.steer) * (1 - Math.exp(-(want === 0 ? 10 : 5) * STEP));
    controls.throttle = keys.gas ? 1 : 0;
    controls.brake = keys.brake ? 1 : 0;
    controls.handbrake = false;
    if (style && (keys.left || keys.right) && Math.hypot(truck.vx, truck.vz) > 9 && Math.hypot(target.x - truck.x, target.z - truck.z) > 40) {
      controls.handbrake = true;
      controls.throttle = 1;
      controls.brake = 0;
    }
    stepTruck(truck, controls, STEP, world);
    maxAir = Math.max(maxAir, truck.airTime);
    stuck = Math.hypot(truck.vx, truck.vz) < 1 && Math.hypot(target.x - truck.x, target.z - truck.z) > 9 ? stuck + STEP : 0;
    if (stuck > 8) break;
    for (const e of stepRun(run, truck, STEP, world)) if (e.type === "trick") tricks[e.kind] = (tricks[e.kind] ?? 0) + 1;
  }
  return {
    pace,
    shortcut,
    style,
    finished: run.finished,
    time: +run.time.toFixed(2),
    splits: run.splits.map((s) => +s.toFixed(1)),
    stops: run.stops,
    contacts: run.contacts,
    maxAir: +maxAir.toFixed(2),
    tricks,
    stuckAt: run.finished ? null : { x: Math.round(truck.x), z: Math.round(truck.z), target: run.target.name },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const paces = flag("paces", "1,1.25,1.5").split(",").map(Number);
  const results = paces.map((p) => simulate(p, { shortcut: args.includes("--shortcut"), style: args.includes("--style") }));
  console.log(`course ${Math.round(course.length)} m`);
  for (const r of results)
    console.log(`pace ${r.pace}${r.shortcut ? " shortcut" : ""}${r.style ? " stylish" : ""}: ${r.finished ? `${r.time} s` : `stuck at ${JSON.stringify(r.stuckAt)} after ${r.time} s`}, splits ${r.splits.join(" ")}, ${r.contacts} contacts, air ${r.maxAir} s, ${JSON.stringify(r.tricks)}`);
  if (flag("json")) writeFileSync(flag("json"), JSON.stringify(results, null, 2));
}
