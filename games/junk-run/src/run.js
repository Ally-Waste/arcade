// One road test (docs/concept.md): can you drive for Ally? Title, a countdown parked at the curb, then the stopwatch
// runs from GO. The five bulk stops come one at a time, in order, then the transfer station; the streets are open,
// with traffic and signals, and the route is the driver's. Stop with the truck fully inside a stop's ring and the
// crew loads in a second; partly inside, they walk and it takes three. Dumping at the station stops the watch.
//
// The score is the time on the stopwatch. Every unsafe moment the examiner (safety.js) finds is kept, silently, with
// when it happened, and takes points off a safety score out of 100 that rides along on the leaderboard; the result
// card's damage report tallies them all, with the top speed. A stop reached without one since the last is a clean
// leg.
//
// Phases, and what moves between them:
//   title --start--> countdown --(3 s)--> driving --(dump)--> over
//   countdown, driving --pause--> paused --resume--> back where it was
// A restart is a fresh run created in the countdown phase (main.js). stepRun, press and penalize return the events
// they caused, for the HUD, the curbside, the call-outs and the sound.

import { INFRACTIONS } from "./safety.js";

export const RULES = {
  countdown: 3,
  ring: 7.5, // m radius of a stop's ring
  stopSpeed: 1.5, // m/s: slower than this counts as stopped
  loadFull: 1, // s to load with the truck fully inside the ring
  loadPartial: 3, // s with part of it inside
  // A forgiving crew: once loading has started it carries on while the truck creeps off (under `crawl`, within
  // `reach` m of the ring); pull away with the load at least `grace` done and they hustle the rest in; under that,
  // it drains back at `drain` a second, so stopping again picks up where it left off.
  crawl: 5, // m/s, about 11 mph
  reach: 6, // m past the ring's edge
  grace: 0.5,
  drain: 0.5,
  truckHalf: [1.2, 3.6], // m half width and half length of the truck's footprint
  infractions: INFRACTIONS,
};

// course: { jobs: [{name, x, z, pile: {items, units, lb}, ...}], transfer: {name, x, z} } from course.js.
export function createRun(course, rules = RULES, phase = "title") {
  const run = {
    rules,
    course,
    phase,
    resume: null, // the phase a pause returns to
    countdown: rules.countdown,
    time: 0, // s on the stopwatch since GO
    next: 0, // index into course.jobs; jobs.length when the station is next
    splits: [], // the stopwatch at each stop loaded, then at the dump
    box: [], // piles loaded this run
    stops: 0, // pickups loaded
    capacity: course.jobs.reduce((n, j) => n + j.pile.units, 0), // box units: every stop's pile
    progress: 0, // 0..1 while stopped in the ring
    inRing: "out", // "out" | "partly" | "fully"
    target: null,
    settled: null, // how the truck first came to rest in this stop's ring: "fully" | "partly"
    overshot: false, // the truck went into this stop's ring and out of it again
    finished: false,
    safety: 100, // the safety score: 100 less every infraction's points, never below 0
    infractions: [], // [{ kind, time, points }] in the order they happened
    legInfractions: 0, // since the last stop
    top: 0, // m/s, the fastest the truck went while the watch ran
  };
  aim(run);
  return run;
}

export const boxUnits = (run) => run.box.reduce((n, pile) => n + pile.units, 0);
export const distanceToTarget = (run, x, z) => Math.hypot(run.target.x - x, run.target.z - z);

function aim(run) {
  const job = run.course.jobs[run.next];
  run.target = job ? { kind: "pickup", index: run.next, ...job } : { kind: "transfer", index: run.next, ...run.course.transfer };
  run.settled = null;
  run.overshot = false;
}

// "start" begins the countdown from the title; "pause" and "resume" toggle the pause.
export function press(run, action) {
  if (action === "start" && run.phase === "title") {
    run.phase = "countdown";
    return [{ type: "countdown" }];
  }
  if (action === "pause" && (run.phase === "countdown" || run.phase === "driving")) {
    run.resume = run.phase;
    run.phase = "paused";
    return [{ type: "paused" }];
  }
  if (action === "resume" && run.phase === "paused") {
    run.phase = run.resume;
    run.resume = null;
    return [{ type: "resumed" }];
  }
  return [];
}

// How much of the truck's footprint sits inside the ring.
export function ringCover(run, truck) {
  const inside = [...corners(run, truck), [truck.x, truck.z]].filter(([x, z]) => distanceToTarget(run, x, z) < run.rules.ring).length;
  return inside === 5 ? "fully" : inside > 0 ? "partly" : "out";
}

function corners(run, truck) {
  const [hw, hl] = run.rules.truckHalf;
  const fx = Math.sin(truck.heading), fz = Math.cos(truck.heading);
  return [[hl, hw], [hl, -hw], [-hl, hw], [-hl, -hw]].map(([l, w]) => [truck.x + fx * l - fz * w, truck.z + fz * l + fx * w]);
}

// An infraction the examiner found: it takes its points off the safety score and is kept for the scoresheet.
// Counted only while driving.
export function penalize(run, kind) {
  if (run.phase !== "driving") return [];
  const { points } = run.rules.infractions[kind];
  run.safety = Math.max(0, run.safety - points);
  run.infractions.push({ kind, time: run.time, points });
  run.legInfractions++;
  return [{ type: "infraction", kind, points }];
}

export function stepRun(run, truck, dt) {
  const events = [];
  const r = run.rules;
  if (run.phase === "countdown") {
    run.countdown -= dt;
    if (run.countdown <= 0) {
      run.phase = "driving";
      events.push({ type: "go" });
    }
    return events;
  }
  if (run.phase !== "driving") return events;
  run.top = Math.max(run.top, Math.hypot(truck.vx, truck.vz));

  run.time += dt;

  const was = run.inRing;
  run.inRing = ringCover(run, truck);
  const stopped = Math.hypot(truck.vx, truck.vz) < r.stopSpeed;
  if (was !== "out" && run.inRing === "out" && !run.settled) run.overshot = true;
  if (stopped && run.inRing !== "out" && !run.settled) run.settled = run.inRing;
  const rate = run.inRing === "fully" ? 1 / r.loadFull : run.inRing === "partly" ? 1 / r.loadPartial : 0;
  const speed = Math.hypot(truck.vx, truck.vz);
  const near = distanceToTarget(run, truck.x, truck.z) < r.ring + r.reach;
  if (stopped && rate) run.progress = Math.min(1, run.progress + rate * dt);
  else if (run.progress > 0 && speed < r.crawl && near) run.progress = Math.min(1, run.progress + (rate || 1 / r.loadPartial) * dt);
  else if (run.progress >= r.grace) {
    run.progress = 1;
    run.hustled = true;
  } else run.progress = Math.max(0, run.progress - r.drain * dt);
  if (run.progress < 1) return events;

  run.progress = 0;
  const here = run.target;
  run.splits.push(run.time);
  // Settled straight into the ring, fully inside, without rolling through it first.
  const nailed = run.settled === "fully" && !run.overshot;
  const passed = { index: here.index, split: run.time, nailed, clean: run.legInfractions === 0, hustled: Boolean(run.hustled) };
  run.hustled = false;
  run.legInfractions = 0;
  if (here.kind === "transfer") {
    run.finished = true;
    run.phase = "over";
    events.push({ type: "dumped", units: boxUnits(run), piles: run.box, ...passed }, { type: "over", time: run.time, safety: run.safety });
    return events;
  }
  run.box.push(here.pile);
  run.stops++;
  run.next++;
  events.push({ type: "loaded", stop: here, pile: here.pile, ...passed });
  aim(run);
  return events;
}
