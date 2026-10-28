// Plays whole shifts in node with the autopilot under the real rules: whether each stand-in driver reaches the dump
// before the clock runs out, how long it takes, and where the score came from. Each pace is a driver: the same
// route-following keys with every target speed scaled. A stylish driver also slides through the corners on the
// handbrake, for the drift trick.
//
//   node games/junk-run/tools/simulate.mjs [--paces 0.8,1,1.25] [--style] [--json out.json]

import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createDispatch } from "../src/dispatch.js";
import { decodeDistrict } from "../src/district-format.js";
import { RULES, createRun, press, rating, stepRun } from "../src/run.js";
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

export function simulate(pace, rules = RULES, limit = 600, style = false) {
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
  const split = { pounds: 0, clean: 0, smooth: 0, multiplier: 0, turns: 0, finish: 0, tricks: {} };
  // Each leg's weight, Smooth bonus and the highest multiplier it reached, to score the same driving without hits.
  const paidLegs = [];
  let peak = 1;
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
    controls.handbrake = false;
    // A stylish driver slides through the corners on the handbrake, keeping the gas in.
    if (style && (keys.left || keys.right) && Math.hypot(truck.vx, truck.vz) > 9 && Math.hypot(target.x - truck.x, target.z - truck.z) > 40) {
      controls.handbrake = true;
      controls.throttle = 1;
      controls.brake = 0;
    }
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
    peak = Math.max(peak, run.combo.level);
    for (const e of stepRun(run, truck, STEP, world)) {
      if (e.type === "trick") split.tricks[e.kind] = (split.tricks[e.kind] ?? 0) + 1;
      if (e.type === "turn") split.turns += e.points;
      if (e.type === "loaded" || e.type === "dumped") {
        paidLegs.push({ lb: e.lb, smooth: e.awards.some((a) => a.kind === "smooth") ? rules.smooth : 0, peak });
        peak = 1;
        split.pounds += e.lb;
        for (const a of e.awards) split[a.kind] += a.points;
        split.multiplier += e.payout - e.base;
      }
      if (e.type === "dumped") split.finish += e.finish;
      if (e.type === "loaded") legs.push({ to: e.stop.name, s: +(t - legStart).toFixed(1), rank: e.rank, bonus: e.bonus, clock: +run.clock.toFixed(1) });
      if (e.type === "dumped") legs.push({ to: "transfer", s: +(t - legStart).toFixed(1), rank: e.rank, finish: e.finish, clock: +run.clock.toFixed(1) });
      if (e.type === "loaded" || e.type === "dumped") legStart = lastReset = t;
    }
  }
  // The same legs with no hits: the streak unbroken, every leg banking the highest multiplier it reached.
  const clean = paidLegs.reduce((n, l, i) => n + (l.lb + l.smooth + rules.clean * (i + 1)) * l.peak, 0) + split.turns + split.finish;
  return { pace, style, ifClean: run.hits ? clean : run.score, seconds: Math.round(t), stops: run.stops, finished: run.finished, clockLeft: +run.clock.toFixed(1), lb: run.hauled, score: run.score, hits: run.hits, stars: rating(run), split, resets, legs };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const results = paces.map((p) => simulate(p, RULES, 600, args.includes("--style")));
  for (const r of results) {
    console.log(`pace ${r.pace}${r.style ? " stylish" : ""}: ${r.seconds} s, ${r.stops} stops, ${r.finished ? `dumped with ${r.clockLeft} s left` : "out of time"}, ${r.score} points (${r.ifClean} with no hits), ${r.hits} hits, ${r.stars} stars, ${r.resets} resets`);
    console.log(`  split ${JSON.stringify(r.split)}`);
    console.log("  " + r.legs.map((l) => `${l.to} ${l.s}s ${l.rank} clock ${l.clock}`).join(" | "));
  }
  if (flag("json")) writeFileSync(flag("json"), JSON.stringify(results, null, 2));
}
