// One shift, per the approved concept and Nick's changes to it (docs/concept.md). Title, a countdown, then a 60 s
// clock. The dispatch's stops one at a time, then the transfer station. Stop with the truck fully inside the ring
// and the crew loads in a second; partly inside, they walk and it takes three. Par is the straight line at 30 mph.
// Under par is Fast, under 1.5× par is OK, slower is Slow, and the rank buys time back. Each stop is a pile, and the
// whole pile goes in the box, which holds every stop's pile, so it is full at the last one and the arrow turns to
// the station. Dumping there finishes the shift, with a bonus for each second left on the clock. A clock that runs
// out first ends the shift short of the dump.
//
// Tricks on the way (air, drifts, near misses) build a multiplier from ×1 to ×4, and stopping in the ring banks it:
// it multiplies the whole stop payout, the pile's weight and the bonuses below, then starts again at ×1. A crash
// loses only the multiplier not yet banked.
//
// Clean driving pays too: reaching a stop (or the station) without a crash since the last one is a Clean bonus,
// and clean stops in a row raise it (+100, +200, +300...); a crash ends the streak. Settling straight into the ring
// fully inside, without rolling through it first, is a Smooth bonus. Both are banked with the weight. A turn
// through a corner (70° or more within a few seconds) that keeps all four corners of the truck off the sidewalk is
// a small Turn bonus, paid at once and never multiplied.
//
// Phases, and what moves between them:
//   title --start--> countdown --(3 s)--> driving --(dump, or clock 0)--> over --start--> countdown (a fresh run)
//   countdown, driving --pause--> paused --resume--> back where it was
// stepRun and press return the events they caused, for the HUD and the curbside.

import { TRICKS, createCombo, createSense, detectTricks, slipAngle, stepCombo } from "./tricks.js";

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
  clean: 250, // points for a stop reached without a hit, times the clean streak
  smooth: 50, // points for settling fully inside the ring first time
  turn: { points: 25, angle: 1.2, within: 4, speed: 4, cooldown: 1.5 }, // a clean turn: rad of heading within s, above m/s
  line: { speed: 8, slip: 0.15 }, // a perfect line: a clean turn above m/s all the way, never sliding past rad
  shortcut: 40, // m down an alley to count as a shortcut
  grit: { points: 50, grade: 0.15, climb: 10, stall: 3 }, // a steep climb (grade) of m without dropping below m/s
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
    turn: { swept: 0, time: 0, clipped: false, slow: false, slid: false, cool: 0, heading: null }, // the turn in progress
    turns: 0, // clean turns this shift
    alley: 0, // m down the alley the truck is in
    climb: { from: null, stalled: false }, // the steep climb in progress: height it started at
    hits: 0, // hits this shift
    hitCool: 0, // s before another contact counts as another hit
    onTime: 0, // stops and the dump reached Fast or OK
    bestBank: 1, // the biggest multiplier banked at a stop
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
  const inside = [...corners(run, truck), [truck.x, truck.z]].filter(([x, z]) => distanceToTarget(run, x, z) < run.rules.ring).length;
  return inside === 5 ? "fully" : inside > 0 ? "partly" : "out";
}

// The truck's footprint corners, for the ring and the sidewalk.
function corners(run, truck) {
  const [hw, hl] = run.rules.truckHalf;
  const fx = Math.sin(truck.heading), fz = Math.cos(truck.heading);
  return [[hl, hw], [hl, -hw], [-hl, hw], [-hl, -hw]].map(([l, w]) => [truck.x + fx * l - fz * w, truck.z + fz * l + fx * w]);
}

// Sweeps the heading through a turn; a sweep big enough, quick enough and clear of the sidewalk pays, and one taken
// at speed all the way without sliding or touching anything is also a perfect line, a trick.
function stepTurn(run, truck, dt, onSidewalk, found) {
  const k = run.rules.turn;
  const t = run.turn;
  t.cool -= dt;
  const speed = Math.hypot(truck.vx, truck.vz);
  const d = t.heading === null ? 0 : Math.atan2(Math.sin(truck.heading - t.heading), Math.cos(truck.heading - t.heading));
  t.heading = truck.heading;
  // A turn the other way, a crawl, or too long: start over.
  if (speed < k.speed || Math.sign(d) !== Math.sign(t.swept) || t.time > k.within) Object.assign(t, { swept: 0, time: 0, clipped: false, slow: false, slid: false });
  t.swept += d;
  t.time += dt;
  if (corners(run, truck).some(([x, z]) => onSidewalk(x, z)) || (truck.bump ?? 0) > 0.6) t.clipped = true;
  if (speed < run.rules.line.speed) t.slow = true;
  if (slipAngle(truck) > run.rules.line.slip) t.slid = true;
  if (Math.abs(t.swept) < k.angle || t.cool > 0) return null;
  const { clipped, slow, slid } = t;
  Object.assign(t, { swept: 0, time: 0, clipped: false, slow: false, slid: false, cool: k.cooldown });
  if (clipped) return null;
  if (!slow && !slid) found.push("line");
  run.turns++;
  run.score += k.points;
  return { type: "turn", points: k.points };
}

// A run down an alley long enough is a shortcut, a trick, once per alley.
function stepAlley(run, truck, dt, onAlley, found) {
  if (!onAlley(truck.x, truck.z)) {
    run.alley = 0;
    return;
  }
  const before = run.alley;
  run.alley += Math.hypot(truck.vx, truck.vz) * dt;
  if (before < run.rules.shortcut && run.alley >= run.rules.shortcut) found.push("shortcut");
}

// A steep climb taken without stalling or a hit is grit: a small bonus when it crests.
function stepClimb(run, truck, gradeAt) {
  const k = run.rules.grit;
  const c = run.climb;
  const grade = gradeAt(truck.x, truck.z, truck.heading);
  if (grade >= k.grade && truck.grounded) {
    if (c.from === null) Object.assign(c, { from: truck.y, stalled: false });
    if (Math.hypot(truck.vx, truck.vz) < k.stall || (truck.bump ?? 0) >= run.rules.tricks.crash) c.stalled = true;
    return null;
  }
  if (c.from === null || grade > 0.05) return null;
  const climbed = truck.y - c.from;
  const clean = !c.stalled;
  c.from = null;
  if (!clean || climbed < k.climb) return null;
  run.score += k.points;
  return { type: "grit", points: k.points, climbed };
}

// The property manager's rating, 1 to 5 stars: on time at every stop and the dump, every curb left clear (a pile
// counts only when all of it is in the box), and no hits. Only a shift with all three earns five.
export function rating(run) {
  const legs = run.dispatch.jobs.length + 1;
  const onTime = run.onTime / legs;
  const cleared = run.stops / run.dispatch.jobs.length;
  const safe = run.hits === 0 ? 1 : run.hits <= 2 ? 0.5 : 0;
  return Math.max(1, Math.min(5, Math.floor(1 + 2 * onTime + cleared + safe + 1e-9)));
}

// ground: { onSidewalk(x, z) for the turn bonus, onAlley(x, z) for shortcuts, gradeAt(x, z, heading) for grit }.
const FLAT = { onSidewalk: () => false, onAlley: () => false, gradeAt: () => 0 };
export function stepRun(run, truck, dt, ground = FLAT) {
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

  const tricks = detectTricks(run.sense, truck, dt, r.tricks);
  const turned = stepTurn(run, truck, dt, ground.onSidewalk, tricks);
  if (turned) events.push(turned);
  stepAlley(run, truck, dt, ground.onAlley, tricks);
  const grit = stepClimb(run, truck, ground.gradeAt);
  if (grit) events.push(grit);
  for (const kind of tricks) events.push({ type: "trick", kind });
  const change = stepCombo(run.combo, dt, tricks, truck.bump ?? 0, r.tricks);
  if (change) events.push({ type: "combo", change, level: run.combo.level });
  // A hit ends the clean streak; contact that goes on (a scrape along a car) counts once.
  run.hitCool -= dt;
  if ((truck.bump ?? 0) >= r.tricks.crash) {
    run.crashed = true;
    if (run.hitCool <= 0) run.hits++;
    run.hitCool = 0.5;
  }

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
  // The stop's payout: the pile's weight, the Clean and Smooth bonuses, all times the multiplier the tricks on the
  // way built. Stopping banks it: the multiplier goes back to ×1 for the next leg.
  const awards = [];
  run.streak = run.crashed ? 0 : run.streak + 1;
  run.bestStreak = Math.max(run.bestStreak, run.streak);
  if (run.streak) awards.push({ kind: "clean", streak: run.streak, points: r.clean * run.streak });
  if (run.settled === "fully" && !run.overshot) awards.push({ kind: "smooth", points: r.smooth });
  const lb = here.kind === "transfer" ? 0 : here.pile.lb;
  const base = lb + awards.reduce((n, a) => n + a.points, 0);
  const multiplier = run.combo.level;
  const payout = base * multiplier;
  run.score += payout;
  run.combo.level = 1;
  run.bestBank = Math.max(run.bestBank, multiplier);
  const paid = { lb, awards, base, multiplier, payout };
  const rank = r.ranks.find((k) => run.elapsed <= run.par * k.within);
  if (rank.name !== "Slow") run.onTime++;
  if (here.kind === "transfer") {
    // The finale: the box empties, the time left is paid out, and the shift is done.
    const finish = Math.ceil(run.clock) * r.finishBonus;
    run.score += finish;
    run.finish = finish;
    run.finished = true;
    run.phase = "over";
    events.push({ type: "dumped", units: boxUnits(run), piles: run.box, hauled: run.hauled, finish, ...paid }, { type: "over", finished: true });
    return events;
  }
  run.clock += rank.bonus;
  run.box.push(here.pile);
  run.stops++;
  run.hauled += here.pile.lb;
  run.next++;
  events.push({ type: "loaded", stop: here, pile: here.pile, rank: rank.name, bonus: rank.bonus, ...paid });
  const upcoming = run.dispatch.jobs[run.next];
  assign(run, upcoming ? { kind: "pickup", ...upcoming } : { kind: "transfer", ...run.dispatch.transfer }, here);
  return events;
}
