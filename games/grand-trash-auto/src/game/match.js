// A shift for one or more crews: the town they share, a Sim per team, and
// what happens between them (trucks bumping, roadworks for everyone, the
// result). See docs/game-modes.md.
//
//   const match = new Match({ seed, mode: "vs", services, crews: [{ driver: "cpu" }, { bots: { arm: false } }] });
//   match.step(dt, [null, wheel]);   // steers[i] for each crew; a CPU driver's is ignored
//   match.crews[1].input("arm", m);  // a phone's input goes to its own crew
//   match.done; match.results();
//
// Friendly is one crew in a town of its own, exactly the Sim it always was.

import { autoDrive } from "./autodrive.js";
import { rigBox, Sim, Town } from "./sim.js";

export const MODES = ["friendly", "vs"];
export const MAX_CREWS = 4;

// Two trucks leaning on each other pay once: the knock is charged when they
// touch, and again only after they have been apart this long.
export const BUMP_COOL = 2;
const SHOVE = 0.05; // metres of daylight left between trucks pushed apart

export class Match {
  constructor({ seed = Date.now(), mode = "friendly", services = null, crews = [{}], must = null, script = null, dev = false, length } = {}) {
    if (!MODES.includes(mode)) throw new Error(`no such mode: ${mode}`);
    if (!crews.length || crews.length > MAX_CREWS) throw new Error(`a match has 1 to ${MAX_CREWS} crews`);
    if (mode === "friendly" && crews.length !== 1) throw new Error("Friendly is one crew");
    this.mode = mode;
    this.seed = seed;
    if (mode === "friendly") {
      const c = crews[0];
      const sim = new Sim({ seed, services, must, script, dev, bots: c.bots, merged: c.merged, assist: c.assist, driver: c.driver, jobsBy: c.jobsBy });
      this.town = sim.town;
      this.crews = [sim];
    } else {
      // VS: no scripted opening, and the CPU dispatches and answers the
      // phones for every team.
      this.town = new Town({ seed, services });
      this.crews = crews.map(
        (c, team) => new Sim({ seed, town: this.town, team, dev, bots: { ...c.bots, dispatch: true, service: true }, driver: c.driver, jobsBy: c.jobsBy, ...(length && { length }) }),
      );
    }
    this.touching = new Map(); // "i|j" -> seconds until a bump between them is charged again
  }

  get done() {
    return this.crews.every((c) => c.done);
  }

  get t() {
    return this.crews[0].t;
  }

  // One step for every crew. A CPU crew's wheel comes from the stand-in
  // driver, worked out for all of them before anyone moves.
  step(dt, steers = []) {
    if (this.done) return;
    const wheel = this.crews.map((c, i) => (c.driver === "cpu" ? autoDrive(c) : (steers[i] ?? 0)));
    if (!this.town.shared) return void this.crews[0].step(dt, wheel[0]);
    // Crews take turns going first, so a pickup two trucks reach in the same
    // step is not always the same team's.
    const n = this.crews.length;
    const first = this.town.tick++ % n;
    for (let k = 0; k < n; k++) {
      const i = (first + k) % n;
      this.crews[i].step(dt, wheel[i]);
    }
    this.town.t = this.t;
    this.bumps(dt);
    this.roads();
  }

  // Trucks that overlap are pushed apart; touching for the first time (or
  // again after a while apart) is a knock for both.
  bumps(dt) {
    const live = this.crews.filter((c) => !c.done);
    for (const [key, left] of this.touching) this.touching.set(key, Math.max(0, left - dt));
    for (let i = 0; i < live.length; i++) {
      for (let j = i + 1; j < live.length; j++) {
        const a = live[i];
        const b = live[j];
        const hit = overlap(rigBox(a), rigBox(b));
        if (!hit) continue;
        const key = `${a.team}|${b.team}`;
        if (!this.touching.get(key)) {
          // The one that ran into the other pays. Side by side, or head on,
          // nobody is plainly behind and both do.
          const [ba, bb] = [rigBox(a), rigBox(b)];
          const aBehind = ahead(ba, bb);
          const bBehind = ahead(bb, ba);
          const both = aBehind === bBehind;
          a.bump(b.team, both || aBehind);
          b.bump(a.team, both || bBehind);
        }
        this.touching.set(key, BUMP_COOL);
        const push = hit.depth / 2 + SHOVE;
        for (const [c, sign] of [[a, -1], [b, 1]]) {
          c.truck.wx += hit.nx * push * sign;
          c.truck.wz += hit.nz * push * sign;
          c.truck.speed *= 0.6;
          c.assist = null; // a shove ends an assisted turn: the curve is no longer where the truck is
          c.locate();
        }
      }
    }
  }

  // The town's roadworks, for every crew at once.
  roads() {
    const busy = this.town.reopen(this.crews, this.t);
    if (this.crews[0].timeLeft < 30) return;
    const working = this.crews.filter((c) => !c.gps && !c.done);
    if (working.length) this.town.roadworks(this.crews, this.t, busy, working);
  }

  // Best first. Teams on the same score share a place.
  results() {
    const rows = this.crews.map((c) => ({ team: c.team, score: c.finalScore, stats: c.stats }));
    rows.sort((x, y) => y.score - x.score || x.team - y.team);
    rows.forEach((r, i) => (r.place = i && r.score === rows[i - 1].score ? rows[i - 1].place : i + 1));
    return rows;
  }
}

// Whether box `other` is in front of box `me` (within about 60 degrees of
// straight ahead): `me` is then the one running into it.
function ahead(me, other) {
  const dx = other.x - me.x;
  const dz = other.z - me.z;
  const d = Math.hypot(dx, dz) || 1;
  return (dx * me.f.x + dz * me.f.z) / d > 0.5;
}

// Whether two boxes on the ground overlap, and if so the shortest way to
// push b off a: { nx, nz, depth } (a unit direction from a towards b).
export function overlap(a, b) {
  const axes = [a.f, { x: -a.f.z, z: a.f.x }, b.f, { x: -b.f.z, z: b.f.x }];
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const half = (box, ax) => box.hl * Math.abs(box.f.x * ax.x + box.f.z * ax.z) + box.hw * Math.abs(-box.f.z * ax.x + box.f.x * ax.z);
  let best = null;
  for (const ax of axes) {
    const d = dx * ax.x + dz * ax.z;
    const depth = half(a, ax) + half(b, ax) - Math.abs(d);
    if (depth <= 0) return null;
    if (!best || depth < best.depth) best = { nx: ax.x * (d < 0 ? -1 : 1), nz: ax.z * (d < 0 ? -1 : 1), depth };
  }
  return best;
}
