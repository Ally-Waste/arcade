// One time trial on the closed course (docs/concept.md). Title, a countdown at the start gantry, then the stopwatch
// runs from GO. The course's five bulk stops come one at a time, in order, then the transfer station. Stop with the
// truck fully inside a stop's ring and the crew loads in a second; partly inside, they walk and it takes three.
// Each stop's whole pile goes in the box, so it is full at the fifth and the station is next. Dumping there stops
// the watch. Time is the only score: the split at each stop and the finish are what the run records.
//
// Nothing else pays or costs points. A contact with a barrier or a wall costs speed, and so time, and is counted
// for the SAFE stamp on the result card. Air, a held drift, a clean line through a corner, a shortcut and a steep
// climb taken without stalling are found here for the comic call-outs only.
//
// Phases, and what moves between them:
//   title --start--> countdown --(3 s)--> driving --(dump)--> over
//   countdown, driving --pause--> paused --resume--> back where it was
// A restart is a fresh run created in the countdown phase (main.js). stepRun and press return the events they
// caused, for the HUD, the curbside, the call-outs and the sound.

import { TRICKS, createSense, detectTricks, slipAngle } from "./tricks.js";

export const RULES = {
  countdown: 3,
  ring: 7.5, // m radius of a stop's ring
  stopSpeed: 1.5, // m/s: slower than this counts as stopped
  loadFull: 1, // s to load with the truck fully inside the ring
  loadPartial: 3, // s with part of it inside
  contact: 2, // m/s into a barrier or a wall that counts as a contact; a scrape does not
  line: { angle: 1.2, within: 4, speed: 8, slip: 0.15, cooldown: 1.5 }, // a clean line: rad of heading within s, above m/s all the way, never sliding past rad
  shortcut: 25, // m into a shortcut before it counts
  grit: { grade: 0.15, climb: 10, stall: 3 }, // a steep climb (grade) of m without dropping below m/s or a contact
  truckHalf: [1.2, 3.6], // m half width and half length of the truck's footprint
  tricks: TRICKS,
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
    contacts: 0, // barrier and wall contacts this run
    contactCool: 0, // s before another contact counts as another one
    sense: createSense(),
    turn: { swept: 0, time: 0, slow: false, slid: false, touched: false, cool: 0, heading: null }, // the corner in progress
    shortcut: 0, // m into the shortcut the truck is in
    climb: { from: null, stalled: false }, // the steep climb in progress: height it started at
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

// Sweeps the heading through a corner; 70° or more within a few seconds, taken at speed all the way without sliding
// or touching anything, is a clean line.
function stepLine(run, truck, dt, found) {
  const k = run.rules.line;
  const t = run.turn;
  t.cool -= dt;
  const speed = Math.hypot(truck.vx, truck.vz);
  const d = t.heading === null ? 0 : Math.atan2(Math.sin(truck.heading - t.heading), Math.cos(truck.heading - t.heading));
  t.heading = truck.heading;
  const reset = () => Object.assign(t, { swept: 0, time: 0, slow: false, slid: false, touched: false });
  if (speed < 4 || Math.sign(d) !== Math.sign(t.swept) || t.time > k.within) reset();
  t.swept += d;
  t.time += dt;
  if (speed < k.speed) t.slow = true;
  if (slipAngle(truck) > k.slip) t.slid = true;
  if ((truck.bump ?? 0) > 0.6) t.touched = true;
  if (Math.abs(t.swept) < k.angle || t.cool > 0) return;
  const clean = !t.slow && !t.slid && !t.touched;
  reset();
  t.cool = k.cooldown;
  if (clean) found.push("line");
}

function stepShortcut(run, truck, dt, onShortcut, found) {
  if (!onShortcut(truck.x, truck.z)) {
    run.shortcut = 0;
    return;
  }
  const before = run.shortcut;
  run.shortcut += Math.hypot(truck.vx, truck.vz) * dt;
  if (before < run.rules.shortcut && run.shortcut >= run.rules.shortcut) found.push("shortcut");
}

function stepClimb(run, truck, gradeAt, found) {
  const k = run.rules.grit;
  const c = run.climb;
  const grade = gradeAt(truck.x, truck.z, truck.heading);
  if (grade >= k.grade && truck.grounded) {
    if (c.from === null) Object.assign(c, { from: truck.y, stalled: false });
    if (Math.hypot(truck.vx, truck.vz) < k.stall || (truck.bump ?? 0) >= run.rules.contact) c.stalled = true;
    return;
  }
  if (c.from === null || grade > 0.05) return;
  const climbed = truck.y - c.from;
  const clean = !c.stalled;
  c.from = null;
  if (clean && climbed >= k.climb) found.push("grit");
}

// ground: { onShortcut(x, z) for the shortcut call-out, gradeAt(x, z, heading) for grit }.
const FLAT = { onShortcut: () => false, gradeAt: () => 0 };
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

  run.time += dt;
  const found = detectTricks(run.sense, truck, dt, r.tricks);
  stepLine(run, truck, dt, found);
  stepShortcut(run, truck, dt, ground.onShortcut, found);
  stepClimb(run, truck, ground.gradeAt, found);
  for (const kind of found) events.push({ type: "trick", kind });
  // A contact that goes on (a scrape along a barrier) counts once.
  run.contactCool -= dt;
  if ((truck.bump ?? 0) >= r.contact) {
    if (run.contactCool <= 0) run.contacts++;
    run.contactCool = 0.5;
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
  run.splits.push(run.time);
  // Settled straight into the ring, fully inside, without rolling through it first.
  const nailed = run.settled === "fully" && !run.overshot;
  const passed = { index: here.index, split: run.time, nailed };
  if (here.kind === "transfer") {
    run.finished = true;
    run.phase = "over";
    events.push({ type: "dumped", units: boxUnits(run), piles: run.box, ...passed }, { type: "over", time: run.time });
    return events;
  }
  run.box.push(here.pile);
  run.stops++;
  run.next++;
  events.push({ type: "loaded", stop: here, pile: here.pile, ...passed });
  aim(run);
  return events;
}
