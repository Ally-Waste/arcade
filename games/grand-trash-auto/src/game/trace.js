// A shift as data. The rules are deterministic, so a seed plus the steering
// at every step and the crew's inputs is enough to play a shift back exactly:
// in a test, in the driving lab, or on screen.

import { Match } from "./match.js";
import { Sim } from "./sim.js";

export const STEP = 1 / 60;

export function toTrace(sim, extra = {}) {
  return {
    v: 1,
    seed: sim.seed,
    bots: sim.bots,
    merged: sim.merged,
    services: sim.services,
    must: sim.must,
    jobsBy: sim.jobsBy,
    dt: STEP,
    steer: sim.rec.steer.slice(),
    acts: sim.rec.acts.slice(),
    flags: sim.rec.flags.slice(), // steps where the driver pressed "save that"
    script: sim.rec.script ?? null, // a scripted opening: { turns, at }
    ...extra,
  };
}

// Run a trace through fresh rules. `each(sim, step)` is called after every
// step; `until` stops early.
export function replay(trace, { until = Infinity, each } = {}) {
  const sim = new Sim({ seed: trace.seed, bots: trace.bots, merged: trace.merged, services: trace.services, must: trace.must, jobsBy: trace.jobsBy, script: trace.script?.turns });
  if (trace.script) sim.cue(trace.script.at);
  const stepper = stepperFor(trace, sim);
  for (let i = 0; i < trace.steer.length && i < until && !sim.done; i++) {
    stepper();
    each?.(sim, i);
  }
  return sim;
}

// One step of a trace at a time, for playing it back on screen.
export function stepperFor(trace, sim) {
  let i = 0;
  let a = 0;
  return () => {
    if (i >= trace.steer.length || sim.done) return false;
    while (a < trace.acts.length && trace.acts[a][0] <= i) sim.act(trace.acts[a][1], trace.acts[a++][2]);
    sim.step(trace.dt, trace.steer[i++]);
    return true;
  };
}

// A whole match as data: the seed, the mode, and for each crew its seats and
// what it was given (steering and inputs). A CPU driver's steering is kept
// for the record but worked out again on playback.
export function toMatchTrace(match, extra = {}) {
  return {
    v: 1,
    match: match.mode,
    seed: match.seed,
    length: match.crews[0].length,
    services: match.town.services,
    dt: STEP,
    crews: match.crews.map((c) => ({ bots: c.bots, driver: c.driver, jobsBy: c.jobsBy, merged: c.merged, steer: c.rec.steer.slice(), acts: c.rec.acts.slice() })),
    ...extra,
  };
}

export function replayMatch(trace, { until = Infinity, each } = {}) {
  const match = new Match({ seed: trace.seed, mode: trace.match, services: trace.services, crews: trace.crews.map(({ bots, driver, jobsBy, merged }) => ({ bots, driver, jobsBy, merged })), length: trace.length });
  const next = trace.crews.map(() => 0);
  const steps = Math.max(...trace.crews.map((c) => c.steer.length));
  for (let i = 0; i < steps && i < until && !match.done; i++) {
    match.crews.forEach((sim, k) => {
      const acts = trace.crews[k].acts;
      while (next[k] < acts.length && acts[next[k]][0] <= i) sim.input(acts[next[k]][1], acts[next[k]++][2]);
    });
    match.step(trace.dt, trace.crews.map((c) => c.steer[i]));
    each?.(match, i);
  }
  return match;
}
