// What the game sounds like, as data. The listener turns the run's events and the truck's state into cues, one
// list per frame, and a mix: the levels the continuous sounds should sit at. It never touches Web Audio, so every
// rule here runs in node.
//
//   sense(l, truck, controls, world, dt)  every physics step: the engine model, landings, wall hits, jolts
//   listen(l, frame)                      every frame: { cues, mix }
//
// A cue is { sound, gain, rate } for the effects bank (sfx.js) or { sting } for a music sting.

import { createIntensity, stingFor, tensionOf } from "./music-tracks.js";
import { createEngine, stepEngine } from "./engine-model.js";
import { INFRACTIONS } from "../safety.js";

export const SCENES = { title: "title", countdown: "countdown", driving: "run", over: "over" };

export const HEARING = {
  air: 0.12, // s off the ground before a landing thumps
  bigAir: 0.9, // s of air for the heaviest thump
  jolt: 1.2, // m/s of vertical impact, with no air, for a jolt
  bump: 0.6, // m/s into a wall for a bump
  crunch: 3, // m/s into a wall for the harder knock
  hitGap: 0.15, // s between wall sounds
  beep: 1, // s between reverse beeps
  rattleGap: [0.4, 1.4], // s between loose-load rattles at speed
  squeal: [2, 6], // m/s of sideways slip where tyre squeal starts and where it is full
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// What each run event sounds like. Events come from run.js (stepRun and press); main.js adds a stop's split delta
// against the personal best (null with no best).
// The load sound for each kind that borrows another's.
const THUNK = { dryer: "washer", boxspring: "mattress", bookshelf: "desk", recliner: "armchair" };
const thunk = (kind) => `load-${THUNK[kind] ?? kind}`;

const ON_EVENT = {
  go: () => [{ sound: "go", gain: 1 }],
  loaded: (e) => [{ sting: stingFor(e.type, e.delta ?? null) }],
  dumped: (e) => [{ sting: stingFor(e.type, e.delta ?? null) }, { sound: "dump", gain: 1 }],
  best: () => [{ sound: "full", gain: 1, rate: 1.12 }],
  honk: (e) => [{ sound: "honk", gain: Math.max(0.15, Math.min(1, 12 / (e.near + 6))) }],
  infraction: (e) => [{ sound: INFRACTIONS[e.kind].major ? "ticket-major" : "ticket", gain: 1 }],
};

export function createListener(seed = 1) {
  let s = seed >>> 0;
  return {
    engine: createEngine(),
    intensity: createIntensity(),
    rand: () => ((s = (Math.imul(s ^ (s >>> 15), 2654435761) + 0x6d2b79f5) >>> 0) / 4294967296),
    // Gathered by sense() between frames; listen() turns them into cues and clears them.
    pending: [],
    air: 0,
    bump: 0,
    sinceHit: Infinity,
    // Latches, so a sound plays once per thing that causes it.
    run: null,
    braked: null, // the target whose air brake has hissed
    target: null,
    count: 0,
    lead: 0, // s ahead of the personal best at the last split
    beepIn: 0,
    rattleIn: 0,
    dumped: [], // item kinds of the last dump, in the order they fly out
    slip: 0,
    speed: 0,
    reverse: false,
  };
}

// One physics step. truck: the plain state from truck.js; controls: input.js's; world: heightAt and gradientAt.
const grad = { x: 0, z: 0 };
export function sense(l, truck, controls, world, dt, k = HEARING) {
  const fx = Math.sin(truck.heading);
  const fz = Math.cos(truck.heading);
  const forward = truck.vx * fx + truck.vz * fz;
  world.gradientAt(truck.x, truck.z, grad);
  const grade = -(grad.x * fx + grad.z * fz);
  const shift = stepEngine(l.engine, { throttle: controls.throttle, speed: forward, grade, grounded: truck.grounded }, dt);
  if (shift === "up" || shift === "down") l.pending.push({ sound: "shift", gain: 0.35 + 0.4 * l.engine.load });
  if (shift === "blowoff") l.pending.push({ sound: "blowoff", gain: l.engine.boost });

  if (!truck.grounded) l.air = truck.airTime;
  else if (l.air) {
    if (l.air >= k.air) {
      const hard = clamp01((l.air - k.air) / (k.bigAir - k.air));
      l.pending.push({ sound: "thump", gain: 0.35 + 0.65 * hard }, { rattle: 0.4 + 0.6 * hard });
    }
    l.air = 0;
  } else if (truck.impact > k.jolt) {
    const hard = clamp01((truck.impact - k.jolt) / 4);
    l.pending.push({ sound: "thump", gain: 0.2 + 0.3 * hard }, { rattle: 0.25 + 0.5 * hard });
  }

  l.sinceHit += dt;
  l.bump = Math.max(l.bump, truck.bump);
  if (l.bump >= k.bump && l.sinceHit >= k.hitGap) {
    const crunch = l.bump >= k.crunch;
    l.pending.push(
      { sound: crunch ? "crunch" : "bump", gain: crunch ? 0.5 + 0.5 * clamp01((l.bump - k.crunch) / 8) : 0.3 + 0.7 * clamp01((l.bump - k.bump) / (k.crunch - k.bump)) },
      { rattle: crunch ? 0.8 : 0.35 },
    );
    l.sinceHit = 0;
    l.bump = 0;
  }
  if (l.sinceHit >= k.hitGap) l.bump = 0;

  const side = Math.abs(truck.vz * fx - truck.vx * fz);
  const speed = Math.hypot(truck.vx, truck.vz);
  const [from, full] = k.squeal;
  l.slip = truck.grounded ? clamp01((side - from) / (full - from)) * clamp01(speed / 5) : 0;
  l.speed = speed;
  l.reverse = forward < -0.3;
}

// One frame. frame: { run, events: what stepRun and press returned since the last frame, landings: what the
// curbside saw land this frame ([{ kind }] into the box, [{ station: i }] at the transfer station), controls,
// muted, dt }.
export function listen(l, { run, events, landings = [], controls, dt }, k = HEARING) {
  const cues = [];
  if (run !== l.run) {
    Object.assign(l, { run, braked: null, target: run.target, count: 0, lead: 0, engine: createEngine(), pending: [] });
    l.intensity.level = 0;
  }
  const units = run.box.reduce((n, p) => n + p.units, 0);
  const full = clamp01(units / run.capacity);
  const driving = run.phase === "driving";

  for (const e of events) {
    cues.push(...(ON_EVENT[e.type]?.(e) ?? []));
    if (e.type === "dumped") l.dumped = e.piles.flatMap((p) => p.items);
    if ((e.type === "loaded" || e.type === "dumped") && e.delta != null) l.lead = -e.delta;
  }
  for (const p of driving ? l.pending : []) {
    if (p.rattle) cues.push({ sound: "rattle", gain: p.rattle * (0.25 + 0.75 * full), rate: 0.9 + 0.2 * l.rand() });
    else cues.push(p);
  }
  l.pending = [];
  for (const land of landings) {
    if (land.station === undefined) {
      cues.push({ sound: thunk(land.kind), gain: 1, rate: 0.95 + 0.1 * l.rand() });
      // The pile's last piece in: the stop's ding.
      if (land.last) cues.push({ sound: "ding", gain: 1 });
    } else {
      const kind = land.kind ?? l.dumped[land.station];
      cues.push({ sound: "crash", gain: 0.6, rate: 0.85 + 0.3 * l.rand() });
      if (kind) cues.push({ sound: thunk(kind), gain: 0.7, rate: 0.8 + 0.1 * l.rand() });
    }
  }

  // The countdown says 3, 2, 1 on the second each shows, then the go event says go.
  if (run.phase === "countdown") {
    const n = Math.ceil(run.countdown);
    if (n !== l.count && n > 0) cues.push({ sound: "count", gain: 1 });
    l.count = n;
  } else l.count = 0;

  if (run.target !== l.target) {
    if (run.target.kind === "transfer" && l.target?.kind !== "transfer") cues.push({ sound: "full", gain: 1 });
    l.target = run.target;
  }
  if (driving && run.progress > 0 && l.braked !== run.target) {
    l.braked = run.target;
    cues.push({ sound: "airbrake", gain: 1 });
  }

  l.beepIn -= dt;
  if (driving && l.reverse && l.beepIn <= 0) {
    cues.push({ sound: "reverse", gain: 1 });
    l.beepIn = k.beep;
  }
  if (!l.reverse) l.beepIn = 0;

  // Loose junk shifting in the box at speed, more of it the fuller the box.
  l.rattleIn -= dt;
  if (driving && units && l.speed > 6 && l.rattleIn <= 0) {
    const [a, b] = k.rattleGap;
    l.rattleIn = a + (b - a) * l.rand();
    cues.push({ sound: "rattle", gain: 0.12 * full * clamp01(l.speed / 25), rate: 0.9 + 0.3 * l.rand() });
  }

  const legs = run.course.jobs.length + 1;
  const level = l.intensity.step(dt, { speed: driving ? l.speed : 0, progress: run.next / legs, lead: l.lead });
  const engine = l.engine;
  return {
    cues,
    mix: {
      // A pause keeps the scene it interrupted, so the music ducks instead of changing.
      scene: SCENES[run.phase === "paused" ? run.resume : run.phase],
      paused: run.phase === "paused",
      level,
      tension: tensionOf(run),
      rpm: engine.rpm,
      load: engine.load,
      boost: engine.boost,
      strain: engine.strain,
      slip: driving ? l.slip : 0,
      speed: l.speed,
      horn: Boolean(controls.horn) && run.phase !== "paused",
      engineOn: run.phase !== "paused",
    },
  };
}
