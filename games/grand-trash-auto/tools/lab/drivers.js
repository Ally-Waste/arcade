// Stand-in drivers for the driving lab: people at the wheel, with people's
// habits. Each follows the road and the pickups much as the attract-loop
// driver does, but reacts late, wobbles, and makes its turns the way a person
// with an invisible wheel does: turn the wheel one way near the junction and
// hold it until the truck is round.

import { autoDrive } from "../../src/game/autodrive.js";

const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export const HABITS = {
  // turnAt: metres before the junction the wheel goes over. mag: how far.
  // hold: seconds the wheel stays over after the truck is round.
  // gain: how hard lane corrections are. noise: hand wobble. delay: reaction time.
  // defy: how often the driver picks their own way at a junction.
  steady: { turnAt: 22, mag: 0.8, hold: 0, gain: 1, noise: 0.03, delay: 0.1 },
  early: { turnAt: 34, mag: 0.8, hold: 0, gain: 1, noise: 0.03, delay: 0.1 },
  "against the GPS": { turnAt: 22, mag: 0.8, hold: 0, gain: 1, noise: 0.03, delay: 0.1, defy: 0.5 },
  late: { turnAt: 11, mag: 0.9, hold: 0, gain: 1, noise: 0.03, delay: 0.1 },
  "very late": { turnAt: 4, mag: 1, hold: 0, gain: 1, noise: 0.03, delay: 0.1 },
  gentle: { turnAt: 24, mag: 0.4, hold: 0, gain: 0.8, noise: 0.03, delay: 0.1 },
  "holds on": { turnAt: 22, mag: 0.8, hold: 1.5, gain: 1, noise: 0.03, delay: 0.1 },
  twitchy: { turnAt: 22, mag: 1, hold: 0.3, gain: 1.7, noise: 0.14, delay: 0.05 },
  sluggish: { turnAt: 20, mag: 0.7, hold: 0.6, gain: 0.65, noise: 0.03, delay: 0.4 },
};

export function makeDriver(habit, seed = 1) {
  const h = typeof habit === "string" ? HABITS[habit] : habit;
  const r = rng(seed * 7919 + 13);
  const queue = []; // steering decided but not yet in the hands
  let wobble = 0;
  let turning = null; // { turn, from: segment id, until: sim time or null }
  let jitter = (r() - 0.5) * 6; // each junction is judged a little differently
  let lastSeg = null;
  let mind = { seg: null, turn: null }; // this driver's own choice at the coming junction, if any

  const driver = (sim, dt) => {
    const tr = sim.truck;
    const seg = sim.seg;
    if (seg.id !== lastSeg) {
      lastSeg = seg.id;
      jitter = (r() - 0.5) * 6;
    }
    wobble += ((r() * 2 - 1) * h.noise - wobble) * Math.min(1, dt * 4);
    let want = autoDrive(sim, { follow: false }) * h.gain;

    // Mostly the driver goes where the GPS says; some go their own way.
    if (seg.id !== mind.seg) {
      const ways = sim.opts.filter(Boolean).map((o) => o.turn);
      mind = { seg: seg.id, turn: h.defy && r() < h.defy ? ways[Math.floor(r() * ways.length)] : null };
    }
    const turn = mind.turn ?? sim.opts[sim.choice].turn;
    const d = seg.L - tr.s;
    if (!turning && turn && d <= h.turnAt + jitter && Math.cos(tr.h - seg.heading) > 0.7) turning = { turn, from: seg.id, until: null };
    if (turning) {
      const round = seg.id !== turning.from && Math.cos(tr.h - seg.heading) > 0.96;
      if (round && turning.until === null) turning.until = sim.t + h.hold;
      if (turning.until !== null && sim.t >= turning.until) turning = null;
      // Given up on: still not round after a long while.
      else if (turning.until === null && seg.id === turning.from && d > h.turnAt + 30) turning = null;
      else want = turning.turn * h.mag;
    }
    queue.push(Math.max(-1, Math.min(1, want + wobble)));
    const lag = Math.round(h.delay / dt);
    return queue.length > lag ? queue.shift() : 0;
  };
  // Which way this driver means to go at the junction ahead.
  driver.intent = (sim) => mind.turn ?? sim.opts[sim.choice].turn;
  return driver;
}
