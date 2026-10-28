// One shift, per the approved concept and Nick's changes to it (docs/concept.md). Title, a countdown, then a 60 s
// clock. The dispatch's stops one at a time, then the transfer station. Stop with the truck fully inside the ring and
// the crew loads in a second; partly inside, they walk and it takes three. Par is the straight line at 30 mph.
// Under par is Fast, under 1.5× par is OK, slower is Slow, and the rank buys time back. Each stop is a pile, and the
// whole pile goes in the box: its weight times the multiplier goes to the score. The box holds every stop's pile,
// so it is full at the last one, and the arrow turns to the station. Dumping there finishes the shift, with a bonus
// for each second left on the clock. A clock that runs out first ends the shift short of the dump.
//
// Clean driving pays too: reaching a stop (or the station) without a crash since the last one is a Clean bonus,
// and clean stops in a row raise it (+250, +500, +750...); a crash ends the streak. Settling straight into the ring
// fully inside, without rolling through it first, is a Smooth bonus. Neither is multiplied.
//
// Phases, and what moves between them:
//   title --start--> countdown --(3 s)--> driving --(dump, or clock 0)--> over --start--> countdown (a fresh run)
//   countdown, driving --pause--> paused --resume--> back where it was
// stepRun and press return the events they caused, for the HUD and the curbside.

import { TRICKS, createCombo, createSense, detectTricks, stepCombo } from "./tricks.js";

export const RULES = {
  countdown: 3,
  clock: 60,
  ring: 7.5, // m radius of a stop's ring
  stopSpeed: 1.5, // m/s: slower than this counts as stopped
  loadFull: 1, // s to load with the truck fully inside the ring
  loadPartial: 3, // s with part of it inside
  parSpeed: 13.41, // m/s, 30 mph
  // s bought back, tuned with tools/simulate.mjs so a steady driver's shift runs two to four minutes.
  ranks: [
    { name: "Fast", within: 1, bonus: 30 },
    { name: "OK", within: 1.5, bonus: 20 },
    { name: "Slow", within: Infinity, bonus: 8 },
  ],
  finishBonus: 10, // points a second left on the clock at the dump
  clean: 250, // points for a stop reached without a crash, times the clean streak
  smooth: 100, // points for settling fully inside the ring first time
  truckHalf: [1.2, 3.6], // m half width and half length of the truck's footprint
  tricks: TRICKS,
};

// dispatch: { jobs: [{name, x, z, pile: {items, units, lb}, ...}], transfer: {name, x, z} } from dispatch.js.
export function createRun(dispatch, start, rules = RULES, phase = "title") {
  const run = {
    rules,
    dispatch,
    phase,
    resume: null, // the phase a pause returns to
    countdown: rules.countdown,
    clock: rules.clock,
    next: 0, // index into dispatch.jobs
    box: [], // piles loaded since the last dump
    score: 0,
    hauled: 0, // lb loaded this shift
    stops: 0, // pickups loaded this shift: communities served
    combo: createCombo(),
    sense: createSense(),
    progress: 0, // 0..1 while stopped in the ring
    inRing: "out", // "out" | "partly" | "fully"
    target: null,
    par: 0,
    elapsed: 0,
    capacity: dispatch.jobs.reduce((n, j) => n + j.pile.units, 0), // box units: every stop's pile
    finished: false, // dumped before the clock ran out
    finish: 0, // points paid for the time left at the dump
    streak: 0, // clean stops in a row
    bestStreak: 0,
    crashed: false, // a crash since the last stop
    settled: null, // how the truck first came to rest in this stop's ring: "fully" | "partly"
    overshot: false, // the truck went into this stop's ring and out of it again
  };
  assign(run, { kind: "pickup", ...dispatch.jobs[0] }, start);
  return run;
}

export const boxUnits = (run) => run.box.reduce((n, pile) => n + pile.units, 0);
export const distanceToTarget = (run, x, z) => Math.hypot(run.target.x - x, run.target.z - z);

function assign(run, target, from) {
  run.target = target;
  run.crashed = false;
  run.settled = null;
  run.overshot = false;
  run.par = Math.hypot(target.x - from.x, target.z - from.z) / run.rules.parSpeed;
  run.elapsed = 0;
}

// "start" begins a shift from the title or the result card; "pause" and "resume" toggle the pause.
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

// A reset to the road counts as a crash for the multiplier and the clean streak.
export function crash(run) {
  run.crashed = true;
  return stepCombo(run.combo, 0, [], Infinity, run.rules.tricks) === "lost" ? [{ type: "combo", change: "lost", level: 1 }] : [];
}

// How much of the truck's footprint sits inside the ring.
export function ringCover(run, truck) {
  const [hw, hl] = run.rules.truckHalf;
  const fx = Math.sin(truck.heading);
  const fz = Math.cos(truck.heading);
  let inside = 0;
  for (const [l, w] of [[hl, hw], [hl, -hw], [-hl, hw], [-hl, -hw], [0, 0]]) {
    const x = truck.x + fx * l - fz * w;
    const z = truck.z + fz * l + fx * w;
    if (distanceToTarget(run, x, z) < run.rules.ring) inside++;
  }
  return inside === 5 ? "fully" : inside > 0 ? "partly" : "out";
}

export function stepRun(run, truck, dt, obstacles = []) {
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

  run.clock -= dt;
  run.elapsed += dt;
  if (run.clock <= 0) {
    run.clock = 0;
    run.phase = "over";
    events.push({ type: "over", finished: false });
    return events;
  }

  const tricks = detectTricks(run.sense, truck, dt, obstacles, r.tricks);
  for (const kind of tricks) events.push({ type: "trick", kind });
  const change = stepCombo(run.combo, dt, tricks, truck.bump ?? 0, r.tricks);
  if (change) events.push({ type: "combo", change, level: run.combo.level });
  if ((truck.bump ?? 0) >= r.tricks.crash) run.crashed = true;

  const was = run.inRing;
  run.inRing = ringCover(run, truck);
  const stopped = Math.hypot(truck.vx, truck.vz) < r.stopSpeed;
  if (was !== "out" && run.inRing === "out" && !run.settled) run.overshot = true;
  if (stopped && run.inRing !== "out" && !run.settled) run.settled = run.inRing;
  const rate = run.inRing === "fully" ? 1 / r.loadFull : run.inRing === "partly" ? 1 / r.loadPartial : 0;
  run.progress = stopped && rate ? Math.min(1, run.progress + rate * dt) : 0;
  if (run.progress < 1) return events;

  run.progress = 0;
  const here = run.target;
  const rank = r.ranks.find((k) => run.elapsed <= run.par * k.within);
  const awards = [];
  run.streak = run.crashed ? 0 : run.streak + 1;
  run.bestStreak = Math.max(run.bestStreak, run.streak);
  if (run.streak) awards.push({ kind: "clean", streak: run.streak, points: r.clean * run.streak });
  if (run.settled === "fully" && !run.overshot) awards.push({ kind: "smooth", points: r.smooth });
  for (const a of awards) run.score += a.points;
  if (here.kind === "transfer") {
    // The finale: the box empties, the time left is paid out, and the shift is done.
    const finish = Math.ceil(run.clock) * r.finishBonus;
    run.score += finish;
    run.finish = finish;
    run.finished = true;
    run.phase = "over";
    events.push({ type: "dumped", units: boxUnits(run), piles: run.box, rank: rank.name, finish, awards }, { type: "over", finished: true });
    return events;
  }
  const points = here.pile.lb * run.combo.level;
  run.clock += rank.bonus;
  run.box.push(here.pile);
  run.stops++;
  run.hauled += here.pile.lb;
  run.score += points;
  run.next++;
  events.push({ type: "loaded", stop: here, pile: here.pile, rank: rank.name, bonus: rank.bonus, points, multiplier: run.combo.level, awards });
  const upcoming = run.dispatch.jobs[run.next];
  assign(run, upcoming ? { kind: "pickup", ...upcoming } : { kind: "transfer", ...run.dispatch.transfer }, here);
  return events;
}
