// Presenter mode's script: the two walkthroughs (Friendly and VS) as fixed
// shifts, every seat played by the CPU, and the moments each step stops on.
// Pure: no page, so it runs the same in the browser and in the tests.
//
// A Director owns the shift and steps it one tick (1/60 s) at a time. Before
// each tick the script may nudge the shift (start a mini-game, tap a stop on
// the dispatcher's map, steer a truck); after it, the next step's moment is
// looked for. The same seed and the same nudges at the same ticks give the
// same shift, so a dry run (plan()) says at which tick every step freezes, and
// the shown run, or a run rebuilt to step back, lands on the same ticks.

import { autoDrive } from "../game/autodrive.js";
import { Match } from "../game/match.js";
import { Sim } from "../game/sim.js";

export const STEP = 1 / 60;
const SEC = 60; // ticks a second

// The opening song's turn cues (public/music/tracks.json, the first song with
// cues). Kept here so the opening is the same whether or not the music loads.
export const OPENING = { start: 0, countdown: 3, lead: 0.5, cues: [{ at: 13.64, turn: -1 }, { at: 24.05, turn: 1 }] };

// What the screen and phones show: names in the seats (the CPU plays them all).
export const NAMES = { driver: "Maya", dispatch: "Theo", arm: "Priya", service: "Jonah" };

export class Director {
  constructor(spec) {
    this.spec = spec;
    this.tick = 0;
    this.found = []; // the tick each play step's moment came, in order
    this.log = []; // every event, with its tick: { tick, team, e }
    this.mem = {};
    this.seen = [];
    const made = spec.make();
    this.sim = made.sim ?? null;
    this.match = made.match ?? null;
    this.crews = this.match ? this.match.crews : [this.sim];
  }

  get done() {
    return this.match ? this.match.done : this.sim.done;
  }

  // One tick of the shift: the script's nudges, the rules, then the moment.
  step() {
    if (this.done) return;
    this.spec.nudge?.(this);
    if (this.match) Match.prototype.step.call(this.match, STEP, this.spec.steers?.(this) ?? []);
    else Sim.prototype.step.call(this.sim, STEP, autoDrive(this.sim));
    this.tick++;
    this.crews.forEach((c, i) => {
      for (let n = this.seen[i] ?? 0; n < c.events.length; n++) this.log.push({ tick: this.tick, team: i, e: c.events[n] });
      this.seen[i] = c.events.length;
    });
    const moment = this.spec.moments[this.found.length];
    if (moment && moment.at(this)) this.found.push(this.tick);
  }

  // The first event since a tick that matches, or undefined.
  since(tick, test) {
    return this.log.find((x) => x.tick > tick && test(x.e, x.team));
  }

  // Whether an event that matches came on the tick just stepped.
  now(test) {
    for (let i = this.log.length - 1; i >= 0 && this.log[i].tick === this.tick; i--) if (test(this.log[i].e, this.log[i].team)) return true;
    return false;
  }

  // The tick the previous step's moment came (0 before the first).
  get prev() {
    return this.found.at(-1) ?? 0;
  }
}

// A dry run: the tick each play step freezes on, and the tick its playing
// starts from (the ticks before that are skipped over).
export function plan(spec) {
  const d = new Director(spec);
  const limit = 200 * SEC;
  while (d.found.length < spec.moments.length && !d.done && d.tick < limit) d.step();
  if (d.found.length < spec.moments.length) throw new Error(`${spec.name}: step ${d.found.length + 1} never came`);
  const freeze = d.found;
  const from = freeze.map((at, k) => Math.max(k ? freeze[k - 1] : 0, at - Math.round(spec.moments[k].lead * SEC)));
  return { freeze, from };
}

// ---- Friendly ----

const FRIENDLY_SERVICES = ["bulk", "leveling", "valet", "trash_out"];

// The dispatcher's route for the next property: two or three of its busiest
// streets, in the order that best matches the GPS's par without overfilling
// the trailer.
function routeStops(sim) {
  const streets = [...sim.edges.values()].filter((e) => e.kind === "area" && e.stage === sim.want && e.hazard !== "closed");
  const left = (e) => e.bins.filter((b) => b.state === "out" && b.kind !== "excluded").length;
  const keys = streets.sort((a, b) => left(b) - left(a) || (a.key < b.key ? -1 : 1)).slice(0, 5).map((e) => e.key);
  let best = null;
  const tryOrder = (order) => {
    sim.plan = order.map((edge) => ({ edge }));
    const score = sim.planScore();
    const rank = score.stars * 1000 + score.n * 100 - score.blocks;
    if (!best || rank > best.rank) best = { order, rank };
  };
  for (const a of keys) for (const b of keys) if (a !== b) {
    tryOrder([a, b]);
    for (const c of keys) if (c !== a && c !== b) tryOrder([a, b, c]);
  }
  sim.plan = [];
  sim.parMemo = null;
  return best.order.map((key) => ({ a: "goal", key }));
}

export const FRIENDLY = {
  name: "friendly",
  seed: 342,
  services: FRIENDLY_SERVICES,
  make() {
    const sim = new Sim({ seed: this.seed, services: FRIENDLY_SERVICES, must: { luxury: ["valet"] }, script: OPENING.cues.map((c) => c.turn), jobsBy: "cpu" });
    // The turns on the beat, as the music would time them.
    sim.cue(OPENING.cues.map((c) => c.at - OPENING.lead - OPENING.start - OPENING.countdown));
    sim.jobsDone.add("trashout"); // Trash Out is started by the script, once
    return { sim };
  },
  nudge(d) {
    const sim = d.sim;
    const m = d.mem;
    const step = d.found.length; // the play step under way (0 is the opening)
    // Draw the route: on the way to the next property the dispatcher taps
    // its streets, about one a second; Go comes as the next step starts.
    if (step === 2) {
      if (m.tapAt === undefined && sim.gps && sim.plannedFor !== sim.want) {
        sim.bots.dispatch = false;
        m.stops = routeStops(sim);
        m.tapAt = d.tick + SEC;
      }
      if (m.tapAt !== undefined && m.stops.length && d.tick >= m.tapAt) {
        sim.act("dispatch", m.stops.shift());
        m.tapAt = d.tick + Math.round(1.1 * SEC);
        m.tapped = d.tick;
      }
    }
    if (step === 3 && sim.bots.dispatch === false) {
      sim.act("dispatch", { a: "lock" });
      sim.bots.dispatch = true;
    }
    // Trash Out: just after the valet run.
    if (step === 4 && m.trashAt === undefined) {
      const done = d.since(d.prev, (e) => e.k === "valetDone");
      if (done) m.trashAt = done.tick + Math.round(1.5 * SEC);
    }
    if (m.trashAt === d.tick) sim.startJob("trashout", 7031);
    // A resident complaint answered: customer service holds off until the
    // step has frozen on it, then gives the best answer.
    if (step === 5 && sim.bots.service && m.answer === undefined) {
      sim.bots.service = false;
      // And the dispatcher sends the truck to the transfer station next.
      sim.act("dispatch", { a: "goal", kind: "transfer" });
    }
    if (step === 6 && m.answer === undefined) {
      const c = sim.complaints.find((x) => x.id === m.ticket);
      if (c) sim.act("service", { a: "reply", id: c.id, i: c.opts.findIndex((o) => o.q === "best") });
      sim.bots.service = true;
      m.answer = true;
    }
  },
  moments: [
    // 4. The countdown and the first turn on the beat: just after it is made.
    { lead: 99, at: (d) => { const turn = d.since(0, (e) => e.k === "area" && e.t > 4); return !!turn && d.tick >= turn.tick + 0.9 * SEC; } },
    // 5. A kerbside pickup: the loader's grab, the item on its way up.
    {
      lead: 13,
      at: (d) => {
        const g = d.since(d.prev + 2 * SEC, (e) => e.k === "got" && e.pts > 0 && (e.kind === "waste" || e.kind === "recyclable"));
        return !!g && d.tick >= g.tick + 15;
      },
    },
    // 6. The dispatcher has drawn the route (frozen before Go).
    { lead: 13, at: (d) => d.mem.stops && !d.mem.stops.length && d.tick >= d.mem.tapped + 0.9 * SEC },
    // 7. The valet run: in the hallway, cans going in the cart.
    { lead: 14, at: (d) => { const v = d.since(d.prev, (e) => e.k === "valetStart"); return !!v && d.tick >= v.tick + 3.6 * SEC; } },
    // 8. Trash Out under way.
    { lead: 13, at: (d) => { const j = d.since(d.prev, (e) => e.k === "jobStart" && e.kind === "trashout"); return !!j && d.tick >= j.tick + 6.5 * SEC; } },
    // 9. A resident complaint, read and about to be answered.
    {
      lead: 12,
      at: (d) => {
        if (d.tick < d.prev + 8 * SEC) return false;
        const c = d.sim.complaints.find((x) => x.max - x.ttl >= 3.5);
        if (c) d.mem.ticket = c.id;
        return !!c;
      },
    },
    // 10. Dumping at the transfer station.
    { lead: 14, at: (d) => { const x = d.since(d.prev, (e) => e.k === "dumped"); return !!x && d.tick >= x.tick + 1.2 * SEC; } },
    // 11. Night falls: lights on, wet streets.
    { lead: 14, at: (d) => d.sim.t >= 168 && d.tick >= d.prev + 6 * SEC && !d.since(d.tick - 2 * SEC, (e) => e.k === "crash") },
  ],
};

// ---- VS ----

export const VS_NAMES = [{ driver: "Maya", arm: "Theo" }, { driver: "Sam" }];
// Valet + Trash Area Cleanup, Bulk Plus, Pressure Washing and Dumpster Staging.
const VS_SERVICES = ["valet_cleanup", "bulk_plus", "pressure_washing", "dumpster_staging"];

export const VS = {
  name: "vs",
  services: VS_SERVICES,
  seed: 168,
  solo: 1, // the team with nobody on the loader's phone: its driver plays the mini-game
  make() {
    const match = new Match({ seed: this.seed, mode: "vs", services: VS_SERVICES, crews: [{ driver: "cpu" }, { driver: "cpu" }] });
    // The walkthrough starts each of its mini-games itself, so none comes up
    // early on its own: pressure washing (Pink's solo driver), and Green's
    // valet run with the trash area cleanup after it, then dumpster staging.
    for (const c of match.crews) for (const kind of ["wash", "cleanup", "compactor"]) c.jobsDone.add(kind);
    return { match };
  },
  nudge(d) {
    const m = d.mem;
    const step = d.found.length;
    const green = d.crews[1 - VS.solo];
    const idle = (c) => !c.job && !(c.valetRun > 0);
    // Valet + Trash Area Cleanup: Green's valet run, and the cleanup after it.
    if (step === 4 && m.valetAt === undefined && idle(green) && d.tick > d.prev + 4 * SEC) {
      green.jobsDone.delete("cleanup");
      green.startValet();
      m.valetAt = d.tick;
    }
    // Dumpster staging, once the cleanup is done.
    if (step === 5 && m.stageAt === undefined && idle(green)) {
      green.startJob("compactor", 5153);
      m.stageAt = d.tick;
    }
    // Horns as they pass: the solo team's truck stops for a mini-game ahead
    // of the other, which comes past honking.
    if (step === 6 && m.jobAt === undefined) {
      const solo = d.crews[VS.solo];
      const other = d.crews[1 - VS.solo];
      const gap = solo.seg.key === other.seg.key && solo.seg.dir === other.seg.dir ? solo.truck.s - other.truck.s : null;
      if (gap !== null && gap > 12 && gap < 26 && other.truck.speed > 8 && !solo.job && !other.job && !solo.valetRun && d.tick > d.prev + 9 * SEC) {
        solo.startJob("wash", 4127);
        m.jobAt = d.tick;
      }
    }
  },
  moments: [
    // 3. GO, and both trucks away.
    { lead: 99, at: (d) => d.tick >= 7 * SEC },
    // 4. Both go for the same pickup: the first one taken with the trucks close.
    {
      lead: 20,
      at: (d) => {
        const [a, b] = d.crews.map((c) => c.truck);
        if (d.mem.contest === undefined && d.tick > d.prev + 8 * SEC && d.now((e) => e.k === "got" && e.pts > 0) && Math.hypot(a.wx - b.wx, a.wz - b.wz) < 16) d.mem.contest = d.tick;
        return d.mem.contest !== undefined && d.tick >= d.mem.contest + 18;
      },
    },
    // 5. A bump.
    { lead: 20, at: (d) => { const x = d.since(d.prev, (e) => e.k === "crash" && e.what === "truck"); return !!x && d.tick >= x.tick + 20; } },
    // 6. Bulk Plus: a big subscription pile onto a trailer.
    { lead: 20, at: (d) => { const x = d.since(d.prev, (e) => e.k === "got" && e.kind === "bulkplus"); return !!x && d.tick >= x.tick + 30; } },
    // 7. Valet + Trash Area Cleanup: Green in the enclosure after its valet run.
    { lead: 20, at: (d) => { const j = d.crews[1 - VS.solo].job; return d.mem.valetAt !== undefined && j?.kind === "cleanup" && j.t > 8; } },
    // 8. Dumpster staging.
    { lead: 20, at: (d) => { const j = d.crews[1 - VS.solo].job; return d.mem.stageAt !== undefined && j?.kind === "compactor" && j.t > 6; } },
    // 9. Horns as they pass: the other truck alongside the parked one.
    {
      lead: 20,
      at: (d) => {
        if (d.mem.jobAt === undefined) return false;
        const solo = d.crews[VS.solo].truck;
        const other = d.crews[1 - VS.solo].truck;
        return Math.hypot(solo.wx - other.wx, solo.wz - other.wz) < 4.5;
      },
    },
    // 10. Pressure washing: the solo driver's mini-game, on their phone.
    { lead: 20, at: (d) => d.tick >= Math.max(d.mem.jobAt + 11 * SEC, d.prev + 5 * SEC) },
  ],
};
