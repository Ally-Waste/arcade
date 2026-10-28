// Plays whole shifts in node with the autopilot under the real rules: whether each stand-in driver reaches the dump
// before the clock runs out, and how long it takes. Each pace is a driver: the same route-following keys with every
// target speed scaled.
//
//   node games/junk-run/tools/simulate.mjs [--paces 0.8,1,1.25] [--json out.json]

import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createDispatch } from "../src/dispatch.js";
import { decodeDistrict } from "../src/district-format.js";
import { RULES, createRun, press, stepRun } from "../src/run.js";
import { STEP, createTruck, stepTruck } from "../src/truck.js";
import { createWorld, nearestRoad } from "../src/world.js";
import { createPilot, plan } from "./autopilot.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const paces = flag("paces", "0.8,1,1.25").split(",").map(Number);

const district = decodeDistrict(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url))));
const dispatch = createDispatch(district);
const world = createWorld(district, { station: dispatch.transfer.station });
const graph = { nodes: Array.from(district.roads.nodes), links: district.roads.links.map((l) => ({ a: l.a, b: l.b, pts: Array.from(l.pts) })) };

export function simulate(pace, rules = RULES, limit = 600) {
  const truck = createTruck(district.start, world);
  const run = createRun(dispatch, district.start, rules);
  press(run, "start");
  while (run.phase === "countdown") stepRun(run, truck, STEP);
  const controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  const legs = [];
  let pilot = null;
  let target = null;
  let keys = {};
  let t = 0;
  let legStart = 0;
  let stuck = 0;
  let resets = 0;
  let lastReset = 0;
  for (; run.phase === "driving" && t < limit; t += STEP) {
    if (run.target !== target) {
      target = run.target;
      pilot = createPilot(plan(graph, truck, target), pace);
    }
    if (Math.round(t / STEP) % 4 === 0) keys = pilot.keys(truck, target);
    const want = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    controls.steer += (want - controls.steer) * (1 - Math.exp(-(want === 0 ? 10 : 5) * STEP));
    controls.throttle = keys.gas ? 1 : 0;
    controls.brake = keys.brake ? 1 : 0;
    stepTruck(truck, controls, STEP, world);
    const far = Math.hypot(target.x - truck.x, target.z - truck.z) > 9;
    stuck = Math.hypot(truck.vx, truck.vz) < 2.5 && far ? stuck + STEP : 0;
    // Pinned against a wall, or a minute without reaching the stop: press R, as a player would.
    if (stuck > 2.5 || t - lastReset > 60) {
      lastReset = t;
      Object.assign(truck, createTruck(nearestRoad(district, truck.x, truck.z, truck.heading), world));
      pilot = createPilot(plan(graph, truck, target), pace);
      stuck = 0;
      resets++;
    }
    for (const e of stepRun(run, truck, STEP)) {
      if (e.type === "loaded") legs.push({ to: e.stop.name, s: +(t - legStart).toFixed(1), rank: e.rank, bonus: e.bonus, clock: +run.clock.toFixed(1) });
      if (e.type === "dumped") legs.push({ to: "transfer", s: +(t - legStart).toFixed(1), rank: e.rank, finish: e.finish, clock: +run.clock.toFixed(1) });
      if (e.type === "loaded" || e.type === "dumped") legStart = lastReset = t;
    }
  }
  return { pace, seconds: Math.round(t), stops: run.stops, finished: run.finished, clockLeft: +run.clock.toFixed(1), lb: run.hauled, score: run.score, resets, legs };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const results = paces.map((p) => simulate(p));
  for (const r of results) {
    console.log(`pace ${r.pace}: ${r.seconds} s, ${r.stops} stops, ${r.finished ? `dumped with ${r.clockLeft} s left` : "out of time"}, ${r.score} points, ${r.resets} resets`);
    console.log("  " + r.legs.map((l) => `${l.to} ${l.s}s ${l.rank} clock ${l.clock}`).join(" | "));
  }
  if (flag("json")) writeFileSync(flag("json"), JSON.stringify(results, null, 2));
}
