// Drives whole road tests in node, with the real traffic, signals and examiner: how long a stand-in driver takes,
// its splits, and what the examiner made of its driving (its tickets and safety score). A careful driver keeps to the limit, stops for red lights
// and hangs back from traffic; a reckless one floors it and ignores all three. Each pace scales the driver's
// cornering and braking.
//
//   node games/junk-run/tools/simulate.mjs [--paces 1,1.4] [--skilled | --reckless] [--seeds 1,2,3] [--empty]
//     [--json out.json]
//
// --skilled drives right at the speed the examiner allows (the limit's grace) rather than at the posted limit;
// --empty runs with no cars or buses.

import { readFileSync, writeFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { decodeArt } from "../src/art-format.js";
import { createCourse } from "../src/course.js";
import { MIN_BLOCK_AREA, ringArea } from "../src/dispatch.js";
import { decodeDistrict } from "../src/district-format.js";
import { createGuide, paceTimes } from "../src/guide.js";
import { createRoadIndex } from "../src/road-index.js";
import { RULES, createRun, penalize, press, stepRun } from "../src/run.js";
import { SAFETY, createSafety } from "../src/safety.js";
import { createBlockLookup } from "../src/streets.js";
import { STATION_KEEP_CLEAR, createTraffic, matchSignals, timeLights } from "../src/traffic.js";
import { STEP, createTruck, stepTruck } from "../src/truck.js";
import { createWorld } from "../src/world.js";
import { createPilot, densify, stopLineAhead } from "./autopilot.mjs";

const read = (name) => gunzipSync(readFileSync(new URL(`../src/data/${name}`, import.meta.url)));
export const district = decodeDistrict(read("district.bin.gz"));
const art = decodeArt(read("art.bin.gz"));
export const signals = matchSignals(district, art.streets);
export const course = createCourse(district);
export const world = createWorld(district, course);
const site = course.transfer.station;
// In the street in front of the station's driveway, lined up with the ring inside.
export const stationDoor = site.at(-6, -course.transfer.sidewalk - 7);
const sidewalk = createBlockLookup(district.blocks.filter((r) => ringArea(r) >= MIN_BLOCK_AREA).map((ring) => ({ ring })));

// Everything a run needs beyond the truck, built the way main.js builds it. seed: the traffic's.
export function setup({ seed = 7, cars = true } = {}) {
  const traffic = createTraffic(district, {
    heightAt: world.heightAt,
    signalNodes: signals.nodes,
    seed,
    rules: cars ? undefined : { cars: [0, 0], buses: 0, thicken: 1, near: 60, far: 210, restitution: 0.3 },
    keepOut: (x, z) => site.inside(x, z),
    keepClear: [{ x: stationDoor.x, z: stationDoor.z, r: STATION_KEEP_CLEAR }],
  });
  const roads = createRoadIndex(traffic.net);
  const targets = [
    ...course.jobs.map((j) => ({ x: j.x, z: j.z, heading: j.heading })),
    { x: stationDoor.x, z: stationDoor.z, heading: course.transfer.heading, aim: { x: course.transfer.x, z: course.transfer.z } },
  ];
  // guide: the arrow's way, wrong-way streets included; legal: the way a careful driver keeps to.
  const guide = createGuide(traffic.net, roads, targets, { links: district.roads.links });
  const legal = createGuide(traffic.net, roads, targets);
  // The lights along the course run as a green wave for a driver keeping a legal pace from GO.
  timeLights(traffic.net, paceTimes(legal.walk(course.start.x, course.start.z, course.start.heading), RULES.countdown));
  const safety = createSafety({
    links: district.roads.links,
    index: roads,
    sidewalkAt: (x, z) => Boolean(sidewalk(x, z)),
    exempt: (x, z) => site.inside(x, z) || Math.hypot(x - stationDoor.x, z - stationDoor.z) < 14,
  });
  return { traffic, roads, guide, legal, safety };
}

// One run, start to dump. Returns its time, penalties, splits and infractions, and where it got stuck if it did.
export function simulate({ pace = 1, reckless = false, skilled = false, seed = 7, cars = true, limit = 600, onStep = null } = {}) {
  const { traffic, roads, guide: arrow, legal, safety } = setup({ seed, cars });
  // A reckless driver follows the arrow; a careful one keeps to the legal way.
  const guide = reckless ? arrow : legal;
  const truck = createTruck(course.start, world);
  const run = createRun(course, RULES);
  traffic.populate(truck);
  press(run, "start");
  traffic.setTime(0);
  while (run.phase === "countdown") {
    traffic.step(STEP, truck);
    traffic.honks.length = 0;
    stepRun(run, truck, STEP);
  }
  const controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  let pilot = null;
  let target = null;
  let keys = {};
  let stuck = 0;
  let maxAir = 0;
  let replans = 0;
  let sinceProgress = 0;
  for (let t = 0; run.phase === "driving" && t < limit; t += STEP) {
    if (run.target !== target || sinceProgress > 12) {
      if (run.target === target) replans++;
      target = run.target;
      sinceProgress = 0;
      const path = guide.path(target.index, truck.x, truck.z, truck.heading);
      pilot = createPilot(densify(path ?? [truck.x, truck.z, target.x, target.z]), { pace, cap: reckless ? Infinity : skilled ? SAFETY.grace - 0.4 : SAFETY.limit - 0.3 });
    }
    if (Math.round(t / STEP) % 4 === 0) {
      const near = traffic.vehicles.filter((v) => v.live && Math.abs(v.x - truck.x) < 60 && Math.abs(v.z - truck.z) < 60).map((v) => ({ x: v.x + v.offX, z: v.z + v.offZ, vx: Math.sin(v.heading) * v.v, vz: Math.cos(v.heading) * v.v }));
      keys = pilot.keys(truck, target, t, reckless ? {} : { hold: stopLineAhead(roads, truck, traffic.time), traffic: near });
    }
    const want = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    controls.steer += (want - controls.steer) * (1 - Math.exp(-(want === 0 ? 10 : 5) * STEP));
    controls.throttle = keys.gas ? 1 : 0;
    controls.brake = keys.brake ? 1 : 0;
    truck.bump = 0;
    stepTruck(truck, controls, STEP, world);
    const wallBump = truck.bump;
    const hits = traffic.step(STEP, truck);
    for (const kind of safety.step(truck, STEP, { wallBump, hits, traffic })) penalize(run, kind);
    traffic.honks.length = 0;
    maxAir = Math.max(maxAir, truck.airTime);
    const speed = Math.hypot(truck.vx, truck.vz);
    stuck = speed < 1 && !keys.waiting && Math.hypot(target.x - truck.x, target.z - truck.z) > 9 ? stuck + STEP : 0;
    sinceProgress = speed < 1 ? sinceProgress + STEP : 0;
    onStep?.(truck, run, traffic);
    stepRun(run, truck, STEP);
    if (stuck > 20) break;
  }
  const count = {};
  for (const f of run.infractions) count[f.kind] = (count[f.kind] ?? 0) + 1;
  const round = (v) => Math.round(v * 10) / 10;
  return {
    pace,
    reckless,
    seed,
    finished: run.finished,
    time: round(run.time),
    safety: run.safety,
    stops: run.stops,
    splits: run.splits.map(round),
    infractions: count,
    maxAir: round(maxAir),
    replans,
    stuckAt: run.finished ? null : { x: Math.round(truck.x), z: Math.round(truck.z), target: target?.name, stops: run.stops },
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const flag = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
  const paces = flag("paces", "1,1.4").split(",").map(Number);
  const seeds = flag("seeds", "7").split(",").map(Number);
  const reckless = args.includes("--reckless");
  const skilled = args.includes("--skilled");
  const results = [];
  for (const seed of seeds)
    for (const pace of paces) {
      const r = simulate({ pace, reckless, skilled, seed, cars: !args.includes("--empty") });
      results.push(r);
      console.log(
        `seed ${seed} pace ${pace}${reckless ? " reckless" : skilled ? " skilled" : ""}: ${r.finished ? `${r.time} s, safety ${r.safety}` : `stuck ${JSON.stringify(r.stuckAt)} after ${r.time} s`}, splits ${r.splits.join(" ")}, ${JSON.stringify(r.infractions)}, air ${r.maxAir}, replans ${r.replans}`,
      );
    }
  const out = flag("json", null);
  if (out) writeFileSync(out, JSON.stringify(results, null, 2));
}
