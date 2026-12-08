// The shift's rules, independent of rendering and networking. The big screen
// owns one Sim, steps it with the driver's steering and feeds it the crew's
// phone actions through act(). Distances are metres, times seconds, loads
// cubic yards.
//
// A shift is an Ally bulk crew's run across three properties: a garden-style
// community, a luxury mid-rise and an urban high-rise. Each is a chain of
// areas (lots, service drives, streets). Each area has a local frame: s runs
// along it from the junction the truck turned in at (s = 0) to the next one
// (s = L); x is across it, positive to the right.
//
// The world is one street grid that stays put: three properties side by
// side, joined by arterial roads with stoplights. Every street keeps what is
// on it, so a missed pickup is still there next time round the block.
//
// The driver steers freely: the wheel turns the truck, the truck goes where
// it points, and any street, turn or U-turn is open. Streets are two-way,
// three lanes each way. The route is a goal (a street, a stop, or the next
// property) and the GPS suggests the next turn towards it from wherever the
// truck is; ignoring it just means a new suggestion.
//
// Pickups and hazards live on streets in a street frame (s along, x across),
// so each step the truck's free position is read back into the frame of the
// street it is on and the rest of the rules work in that frame.

import { CATALOG, COMMUTE_ROADS, COMPLAINTS, FOOTPRINT, IN_PLACE, JOBS, JOB_END, JOB_MISS, ORDER, PROPERTIES, RESIDENTS, ROTATING, SERVICES, SERVICE_OF, SERVICE_PTS, TRAILERS, VALET_CANS, VALET_IN, VALET_PTS, VALET_RUN, VOLUME, valetCan } from "./content.js";

export const ROUND_SECONDS = 180;
// The shift lengths a VS match can be set to; Friendly is always ROUND_SECONDS.
export const VS_LENGTHS = [90, 120, 180];
export const CREW_ROLES = ["dispatch", "arm", "service"];
export const TURNS = [-1, 0, 1];

// The shift starts at 3 AM and the round covers the working day into the
// night. The clock is not even: it runs an hour every ten seconds through
// the small hours and the sunrise (which the music is timed to), hurries
// through the bright middle of the day, and slows right down from late
// afternoon, so that well over half of a shift is dusk, dawn or dark.
// [seconds into the shift, hour]
const CLOCK = [[0, 3], [35, 6.5], [85, 17.5], [ROUND_SECONDS, 21]];
export function clockAt(t) {
  const at = Math.min(Math.max(t, 0), ROUND_SECONDS);
  let i = 1;
  while (i < CLOCK.length - 1 && CLOCK[i][0] < at) i++;
  const [t0, h0] = CLOCK[i - 1];
  const [t1, h1] = CLOCK[i];
  return h0 + ((h1 - h0) * (at - t0)) / (t1 - t0);
}

export const ROAD = {
  half: 10.5, // kerb to centre line: three 3.5 m lanes each way
  maxX: 9.3, // furthest the truck centre can get from the centre line
  binX: 10.9, // pickups stand just past the kerb
  reach: 5.75, // the loader reaches a kerb from the outer half of that side
  sideX: 9.4, // parked cars and vans
};

// A crew-cab pickup; the trailer hangs behind it on a short hitch.
export const TRUCK = { halfW: 1.05, front: 2.7, back: 2.7, hitch: 0.7 };
const YAW_RATE = 0.95; // radians a second at full lock
const DRIVE_X = 5.25; // the middle of the driver's own side
const CROSS_GAP = 55; // metres between a pickup and the next one when it is on the other kerb
const ASSIST_FROM = 40; // metres before a junction from which turning the wheel books the turn
export const TRAILER_LENGTH = { 14: 4.5, 20: 6, 30: 7.5 };
const SPEED = [14, 21]; // the truck speeds up through the shift

export const APPROACH = 45; // both ends of a street are kept clear of pickups

export const BLOCK = 200; // metres between junctions
export const ROWS = 4; // junctions south to north
// Streets west to east: two per property, with an arterial between
// properties, so the next property is never more than a block and two short
// links away.
export const COLS = [
  { x: 0, d: "garden" }, { x: 200, d: "garden" },
  { x: 280, d: "road" },
  { x: 360, d: "luxury" }, { x: 560, d: "luxury" },
  { x: 640, d: "road" },
  { x: 720, d: "urban" }, { x: 920, d: "urban" },
];
const LEAVE_AT = [34, 95]; // when the crew should head for the next property
const MIN_STAY = 30; // but never sooner than this after arriving
const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]]; // north, east, south, west as [column, row] steps
export const LANE_X = [1.75, 5.25, 8.75]; // lane centres on the driver's side
const STOP_LINE = 22; // where the truck waits at a red light, before the junction centre
const GRAB_SECONDS = 0.45;
const GRAB_COOLDOWN = 0.6;
// The loader's timing meter. A grab is judged by how far the pickup is from
// the loader's hands at that moment: dead on is green, near is yellow, and
// anywhere else it can still be caught is red. Green pays extra, red pays
// half and breaks the chain. The meter is sized to the pickup: a small item
// has a short meter, so the grab has to be sharp; a big one can be caught
// from further off, but its green is a thinner slice of a longer meter.
const GRAB_AT = 1.25;
const GRAB_PAY = { green: 1.5, yellow: 1, red: 0.5 };
export function grabMeter(b) {
  const k = clamp(((FOOTPRINT[b.look] ?? 1.2) - 0.5) / 3.7, 0, 1);
  const r = (n) => Math.round(n * 100) / 100;
  return { at: GRAB_AT, size: FOOTPRINT[b.look] ?? 1.2, green: r(1.3 - 0.4 * k), yellow: r(1.7 + 1.9 * k), red: r(2.7 + 2.55 * k) };
}
export function grabZone(b, dz) {
  const m = grabMeter(b);
  const off = Math.abs(dz - m.at);
  return off <= m.green ? "green" : off <= m.yellow ? "yellow" : "red";
}
// The radio: what the dispatcher and customer service can do for the truck,
// and how long each takes to come back.
const RADIO = { light: 22, clear: 18, reach: 90 };
// The dispatcher's plan: how many stops the route can hold, how long a rush
// order lasts, and what a well-run route earns. A route locked in pays per
// stop by its stars (how close to par it is).
export const PLAN_MAX = 10; // every street at a property, the dump and the yard
const RUSH_SECONDS = 24; // for a rush order one street away; further ones get longer
const ROUTE_PTS = { rush: 75, sweep: 60, dead: -20, fullLoad: 120, stars: [0, 15, 30, 50] };

// When dispatch and service share one phone, customer service eases off.
const SERVICE = {
  split: { max: 4, seconds: 22, ambient: [11, 19], missedOdds: 0.5 },
  merged: { max: 2, seconds: 30, ambient: [17, 25], missedOdds: 0.3 },
};

// The ring on the road around a kerb pickup: the truck is in reach exactly
// when its side touches it.
export const RING = ROAD.binX - ROAD.reach - TRUCK.halfW;

// Whether something of half-width hw and half-length hl at (s, x) is inside
// a pickup's ring, with a little air. x null means it spans the street.
function inRing(b, s, x, hw, hl) {
  return Math.abs(b.s - s) < RING + hl + 0.8 && (x === null || Math.abs(b.side * ROAD.binX - x) < RING + hw + 0.8);
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function forward(heading) {
  return { x: Math.sin(heading), z: -Math.cos(heading) };
}

// A crew's truck and trailer as a box on the ground, in world metres: its
// centre, the way it faces, and its half length and half width.
export function rigBox(sim) {
  const tr = sim.truck;
  const rig = sim.rig;
  const f = forward(tr.h);
  const mid = (rig.front - rig.back) / 2;
  return { x: tr.wx + f.x * mid, z: tr.wz + f.z * mid, f, hl: (rig.front + rig.back) / 2, hw: rig.halfW };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const bits = (x) => { let n = 0; for (; x; x &= x - 1) n++; return n; };

// A shift's service lines: the basics and a few of the rest, shuffled by a
// seed. The host deals them from a deck instead, so shifts in a row differ.
export function pickServices(seed) {
  const r = mulberry32(seed ^ 0x5e7c1ce5);
  const rest = SERVICES.filter((sv) => !sv.basic).map((sv) => sv.key);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  const n = ROTATING[0] + Math.floor(r() * (ROTATING[1] - ROTATING[0] + 1));
  return [...SERVICES.filter((sv) => sv.basic).map((sv) => sv.key), ...rest.slice(0, n)];
}

// Dice helpers shared by the town (laying out streets) and the crews.
function pickWith(r, list) {
  return list[Math.floor(r() * list.length)];
}

function weightedWith(r, weights) {
  let roll = r() * Object.values(weights).reduce((a, b) => a + b, 0);
  for (const [k, w] of Object.entries(weights)) if ((roll -= w) <= 0) return k;
  return Object.keys(weights)[0];
}

function catalogWith(r, category) {
  const list = CATALOG[category];
  const item = weightedWith(r, Object.fromEntries(list.map((c, i) => [i, c.w])));
  const c = list[Number(item)];
  return { item: c.type, yards: c.yards ?? 0, look: pickWith(r, c.looks) };
}

// The town a shift is played in: the street grid and everything on it, the
// roadworks that come and go, and the dice that laid it out. One per shift.
// Every crew (Sim) in it reads and changes the same streets.
//
// A town of its own (shared false) is Friendly: one crew, which borrows the
// town's dice for everything it rolls, so a shift plays exactly as it always
// has. A shared town (a Match's VS) keeps each street's contents in one fixed
// frame (northbound or eastbound) and each crew sees them through a lens in
// the frame it is driving (see Sim.lens).
export class Town {
  constructor({ seed = Date.now(), services = null, must = null, shared = true } = {}) {
    this.seed = seed;
    this.shared = shared;
    this.r = mulberry32(seed);
    // Which service lines this shift runs, and so which pickups turn up.
    // Without a list (the tests, the lab) every one of them does.
    this.services = services ?? SERVICES.filter((sv) => !sv.with).map((sv) => sv.key);
    this.kinds = new Set(SERVICES.filter((sv) => this.services.includes(sv.key)).flatMap((sv) => sv.kinds));
    // The demo route: { property: [stop kinds] }, valet and mini-games sure
    // to come up on every street there until each has been played.
    this.must = must;
    this.ids = 1;
    this.works = []; // roadworks that come and go: { key, until }
    this.nextWork = 26;
    // The road layer has its own dice, so it never changes what the streets hold.
    this.r2 = mulberry32(seed ^ 0x51ab7e);
    this.crews = []; // the Sims playing in it, by team
    this.t = 0; // the shift clock, for a shared town (a crew keeps its own too)
    this.tick = 0; // steps a Match has taken
    this.edges = new Map();
    this.buildMap();
  }

  pick(list) {
    return pickWith(this.r, list);
  }

  weighted(weights) {
    return weightedWith(this.r, weights);
  }

  catalogItem(category) {
    return catalogWith(this.r, category);
  }

  buildMap() {
    for (let c = 0; c < COLS.length; c++) {
      for (let r = 0; r < ROWS; r++) {
        if (r + 1 < ROWS) this.makeEdge("v", c, r);
        if (c + 1 < COLS.length) this.makeEdge("h", c, r);
      }
    }
  }

  // One street between two junctions. Its contents are stored in the frame
  // of whichever way it was last driven (canon true is northbound or eastbound).
  makeEdge(o, c, r) {
    const key = `${o}${c}.${r}`;
    const a = COLS[c];
    const b = o === "h" ? COLS[c + 1] : a;
    const road = a.d === "road" ? c : b.d === "road" ? c + 1 : -1;
    const e = { key, o, c, r, canon: true, L: o === "h" ? b.x - a.x : BLOCK, hazard: null, note: null, bins: [], obstacles: [] };
    if (road >= 0) {
      // Arterials and the short links onto them: public road, a light at each end.
      Object.assign(e, { kind: "commute", stage: COLS[road + 1].d, name: COMMUTE_ROADS[o === "v" ? (road === 2 ? 0 : 1) : 2 + r] });
    } else {
      const first = COLS.findIndex((col) => col.d === a.d);
      const stop = o === "h" && r === 1 ? "transfer" : o === "h" && r === 2 ? "yard" : null;
      const names = PROPERTIES[a.d].areas;
      Object.assign(e, {
        kind: stop ?? "area",
        stage: a.d,
        name: stop === "transfer" ? "Transfer Station" : stop === "yard" ? "Equipment Yard" : names[o === "v" ? c - first : 2 + r],
      });
      if (!stop) this.fill(e, key === "v1.0");
    }
    this.edges.set(key, e);
    return e;
  }

  // The demo route's stops still to be played on a street at this property:
  // its own, and at the last property whatever was missed before it.
  mustFor(stage, crew = null) {
    if (!this.must) return [];
    const done = (k) => (k === "valet" ? crew?.valetDone : crew?.jobsDone?.has(k));
    const order = Object.keys(this.must);
    const here = order.indexOf(stage);
    const kinds = here === order.length - 1 ? order.flatMap((d) => this.must[d]) : (this.must[stage] ?? []);
    return kinds.filter((k) => this.kinds.has(k) && PROPERTIES[stage].items[k] && !done(k));
  }

  // Put pickups, parked vehicles, lane hazards and residents on a street.
  fill(a, calm, crew = null) {
    const info = PROPERTIES[a.stage];
    const L = a.L;
    const roll = this.r();
    a.hazard = calm ? null : roll < 0.06 ? "closed" : roll < 0.2 ? "traffic" : null;
    a.note = a.hazard ? this.pick(info[a.hazard]) : null;
    if (a.hazard === "closed") return;

    // Pickups mostly keep to the kerb the last one was on. When the next is
    // across the street, it stands far enough on that the truck can get over
    // without a swerve.
    let side = this.r() < 0.6 ? 1 : -1;
    const due = this.mustFor(a.stage, crew);
    for (let s = APPROACH + this.r() * 4; s < L - APPROACH; s += 17 + this.r() * 11) {
      if (a.bins.length && this.r() < 0.3) {
        side = -side;
        s += CROSS_GAP - 17;
        if (s >= L - APPROACH) break;
      }
      const weights = Object.fromEntries(Object.entries(info.items).filter(([k]) => this.kinds.has(k)));
      let kind = Object.keys(weights).length ? this.weighted(weights) : "waste";
      // One valet run a shift: once it's done, no more valet stops.
      if (kind === "valet" && (crew?.valetDone || a.bins.some((o) => o.kind === "valet"))) kind = "waste";
      // The demo route: this property's stops still to be played take the
      // street's first free stops, so whichever street the truck takes
      // has them.
      if (due.length) kind = due.shift();
      if (kind === "dumpster") {
        // Leveling is a run of three dumpsters along one kerb: bags come off
        // the overflowing first one onto the trailer, most of them go into
        // the second, and the last one tops up the third. One run a street.
        const gap = 17;
        if (a.bins.some((b) => b.level) || s + gap * 2 >= L - APPROACH) kind = this.kinds.has("valet") && info.items.valet && !crew?.valetDone && !a.bins.some((o) => o.kind === "valet") ? "valet" : "waste";
        else {
          const take = 2 + Math.floor(this.r() * 3);
          const bot = this.r();
          [["take", take], ["drop", take - 1], ["drop", 1]].forEach(([role, bags], i) => {
            a.bins.push({ id: this.ids++, s: Math.round((s + i * gap) * 10) / 10, side, kind, item: null, yards: 0, look: kind, state: "out", bot, level: { role, bags, moved: 0 } });
          });
          s += gap * 2;
          continue;
        }
      }
      a.bins.push({
        id: this.ids++,
        s: Math.round(s * 10) / 10,
        side,
        kind,
        ...(CATALOG[kind] ? this.catalogItem(kind) : { item: null, yards: 0, look: kind }),
        state: "out",
        bot: this.r(),
      });
    }
    const span = L - APPROACH * 2;
    const clear = (s, g) => a.obstacles.every((o) => Math.abs(o.s - s) >= g);
    // Nothing stands inside a pickup's ring: not a car, not a cone, and no
    // resident waits there or crosses through it.
    const ringed = (s, x, hw, hl) => a.bins.some((b) => inRing(b, s, x, hw, hl));
    // A parked car or two, never near a pickup on its side of the street.
    const sides = Math.floor(this.r() * 3);
    for (let n = 0; n < sides; n++) {
      for (let tries = 0; tries < 10; tries++) {
        const s = APPROACH + this.r() * span;
        const side = this.r() < 0.5 ? 1 : -1;
        if (a.bins.some((b) => b.side === side && Math.abs(b.s - s) < 26) || !clear(s, 14) || ringed(s, side * ROAD.sideX, 1, 2.8)) continue;
        const what = this.pick(info.side);
        a.obstacles.push({ id: this.ids++, kind: "side", what, s, x: side * ROAD.sideX, hw: 1, hl: what === "delivery van" ? 2.8 : 2.3, hit: false, look: this.r() });
        break;
      }
    }
    const lanes = calm ? 1 : 1 + Math.floor(this.r() * 2);
    for (let n = 0; n < lanes; n++) {
      for (let tries = 0; tries < 10; tries++) {
        const s = APPROACH + 4 + this.r() * (span - 8);
        const x = (this.r() * 2 - 1) * 8;
        if (!clear(s, 18) || ringed(s, x, 0.9, 0.9)) continue;
        const what = this.pick(info.lane);
        const big = what === "pothole";
        a.obstacles.push({ id: this.ids++, kind: "lane", what, s, x, hw: big ? 0.9 : 0.5, hl: big ? 0.9 : 0.5, hit: false, look: this.r() });
        break;
      }
    }
    // Residents waiting at the kerb who step out to cross as the truck comes.
    const peds = calm ? 1 : info.peds[0] + Math.floor(this.r() * (info.peds[1] - info.peds[0] + 1));
    for (let n = 0; n < peds; n++) {
      for (let tries = 0; tries < 10; tries++) {
        const s = APPROACH + 4 + this.r() * (span - 8);
        // A resident crosses the whole street, so both kerbs count.
        if (!clear(s, 14) || ringed(s, null, 0.45, 0.45)) continue;
        const from = this.r() < 0.5 ? 1 : -1;
        a.obstacles.push({ id: this.ids++, kind: "ped", what: "resident", s, x: from * (ROAD.half + 0.6), from, pace: 1.2 + this.r() * 0.6, state: "wait", hw: 0.45, hl: 0.45, hit: false, look: this.r() });
        break;
      }
    }
  }

  node(n) {
    return { x: COLS[n.c].x, z: -n.r * BLOCK };
  }

  // The streets leaving junction n for a truck arriving in direction dir:
  // [left, straight, right], null where the grid ends.
  exits(n, dir) {
    return TURNS.map((turn) => {
      const d = (dir + turn + 4) % 4;
      const c = n.c + DIRS[d][0];
      const r = n.r + DIRS[d][1];
      if (c < 0 || c >= COLS.length || r < 0 || r >= ROWS) return null;
      const key = d === 0 ? `v${n.c}.${n.r}` : d === 2 ? `v${c}.${r}` : d === 1 ? `h${n.c}.${n.r}` : `h${c}.${r}`;
      return { turn, dir: d, key, canon: d < 2, to: { c, r }, edge: this.edges.get(key) };
    });
  }

  // Roadworks whose time is up reopen, unless a truck is on or about to take
  // the street. Returns the streets in play for any crew.
  reopen(crews, t) {
    const busy = new Set(crews.flatMap((c) => c.segments.map((sg) => sg.key)));
    for (const w of [...this.works]) {
      if (t < w.until || busy.has(w.key)) continue;
      const e = this.edges.get(w.key);
      Object.assign(e, e.saved);
      delete e.saved;
      this.works.splice(this.works.indexOf(w), 1);
      for (const c of crews) c.emit({ k: "reopened", name: e.name });
    }
    return busy;
  }

  // Now and then a street closes for roadworks: one at a property a crew in
  // `working` is on, out of every crew's way. Every crew hears about it.
  roadworks(crews, t, busy, working = crews) {
    if (this.works.length >= 2 || t < this.nextWork) return;
    this.nextWork = t + 30 + this.r2() * 16;
    const draw = (list) => list[Math.floor(this.r2() * list.length)];
    const wants = new Set(working.map((c) => c.want));
    const rushes = new Set(crews.map((c) => c.rush?.key));
    const e = draw([...this.edges.values()].filter((e) => e.kind === "area" && wants.has(e.stage) && e.hazard !== "closed" && !busy.has(e.key) && !rushes.has(e.key) && !e.saved && !e.bins.some((b) => b.kind === "callback")));
    if (!e) return;
    const onRoute = crews.map((c) => c.routePlan().keys.includes(e.key));
    e.saved = { bins: e.bins, obstacles: e.obstacles, hazard: e.hazard ?? null, note: e.note ?? null };
    Object.assign(e, { hazard: "closed", note: draw(PROPERTIES[e.stage].closed), bins: [], obstacles: [] });
    const secs = Math.round(26 + this.r2() * 14);
    this.works.push({ key: e.key, until: t + secs });
    crews.forEach((c, i) => c.emit({ k: "roadwork", name: e.name, key: e.key, note: e.note, secs, onRoute: onRoute[i], stop: c.stops.some((g) => g.edge === e.key) }));
  }
}

// Where each team's truck starts on the opening street, side by side: the
// lane across the road for each team (team 0 has Friendly's spot). Green
// (team 0) has the left half of the split screen, so it starts on the left
// and Pink (team 1) in the lane to its right.
const START_X = [DRIVE_X, LANE_X[2], LANE_X[0], -LANE_X[0]];

// The crew's own dice in a shared town. Every crew gets the same ones, so
// both teams start the shift with the same luck.
const CREW_DICE = 0x6c8e9cf5;

// A crew: one truck and everything that belongs to it. `new Sim({ seed })`
// lays out a town of its own and is Friendly, exactly as it always played.
// Given a shared `town` (see Match) it is one of several crews in it, as
// team `team`.
export class Sim {
  constructor({ seed = Date.now(), bots = {}, merged = false, assist = true, script = null, services = null, dev = false, must = null, town = null, team = null, driver = "human", jobsBy = null, length = ROUND_SECONDS } = {}) {
    // How long the shift is, in seconds. A shorter one runs through the same
    // day (3 AM to 9 PM), only faster; dayT is where in that day it is.
    this.length = length;
    // Dev mode (the big screen's ?dev): no end to the shift, every service,
    // mini-games as often as they come up or are asked for (startJob), and
    // no auto loader playing them.
    this.dev = dev;
    this.town = town ?? new Town({ seed, services, must, shared: false });
    const shared = this.town.shared;
    this.team = team ?? this.town.crews.length;
    this.town.crews[this.team] = this;
    // Who steers: "human" (the caller passes the wheel to step) or "cpu"
    // (a Match steers it with the stand-in driver in autodrive.js).
    this.driver = driver;
    // Who plays the mini-games and the valet hallway: "arm" (a person on the
    // loader's phone), "driver" (the driver, with no person loading) or
    // "cpu" (the rules play them). Unset, it follows the loader's seat.
    this.jobsOwner = jobsBy;
    // The demo route: { property: [stop kinds] }, valet and mini-games sure
    // to come up on every street there until each has been played.
    this.must = this.town.must;
    this.assistOn = assist; // off only in the driving lab, to compare against free steering
    this.seed = shared ? this.town.seed : seed;
    // A crew of its own town rolls the town's dice; in a shared town each
    // crew has its own, so one crew's luck never moves another's.
    this.r = shared ? mulberry32(this.town.seed ^ CREW_DICE) : this.town.r;
    // Everything a shift was given, so it can be played back exactly: the
    // steering at each step, and what the crew did and when.
    this.rec = { steer: [], acts: [], flags: [] };
    this.bots = { dispatch: true, arm: true, service: true, ...bots };
    this.merged = merged;
    // Which service lines this shift runs, and so which pickups turn up.
    this.services = this.town.services;
    this.kinds = this.town.kinds;
    this.t = 0;
    this.done = false;
    this.score = 0;
    this.sat = 75;
    this.chain = 0;
    this.stats = {
      waste: 0, recycled: 0, trashouts: 0, cardboard: 0, leveled: 0, pulled: 0, yards: 0, missed: 0, leads: 0,
      excludedLogged: 0, excludedTaken: 0, sweeps: 0, deadMiles: 0, rushes: 0, crashes: 0, solved: 0, lost: 0, callbacks: 0, dumps: 0, offRoute: 0, items: {}, grabs: { green: 0, yellow: 0, red: 0 }, services: {},
    };
    this.goal = null; // where the route is heading: { edge } | { kind } | { district }
    this.visit = 0; // which property the crew is working, as an index into ORDER
    this.arrivedAt = 0;
    this.truck = { wx: 0, wz: 0, h: 0, yaw: 0, s: 8, x: DRIVE_X, speed: 6, steer: 0, fill: 0, bags: 0, load: [], trailer: 20, crash: 0, cool: 0, grab: null };
    this.events = [];
    this.complaints = [];
    this.queued = []; // complaints waiting to ring: { at, kind, area }
    this.valetRun = 0; // seconds left of a valet run, while the truck waits
    this.valet = null; // the hallway on this run: { cans: [{ side, got }] }, got null until settled
    // A service mini-game under way (see JOBS): { kind, t, seed, got, aim, end }.
    // got is a bit for each thing cleared; aim where the loader is working.
    this.job = null;
    this.jobsDone = new Set(); // each mini-game runs once a shift, for each crew
    this.radio = { light: 0, clear: 0 }; // seconds until each call can be made again
    this.plan = []; // stops queued after the goal, in order
    this.plannedFor = null; // the property whose route has been locked in and scored
    this.parMemo = null; // the last route measured against par: { sig, score }
    // How well the route is run: seconds on streets with work against seconds
    // on streets with none, and rush orders let go.
    this.prod = { work: 0, dead: 0, lapsed: 0 };
    this.want = ORDER[0]; // the property the crew should be working
    this.rush = null; // a rush order: { key, until, made }
    this.nextRush = 20;
    // The crew's road dice: rush orders, mini-game layouts, valet hallways.
    this.r2 = shared ? mulberry32(this.town.seed ^ 0x51ab7e ^ CREW_DICE) : this.town.r2;
    this.callbacks = 0; // promised return pickups not yet on a chosen area
    this.nextAmbient = 9;
    this.segments = [];
    // In a shared town: what this crew alone knows about each pickup and
    // obstacle (see lens), and its lenses on the streets.
    this.mine = new WeakMap();
    this.peers = new WeakMap();
    this.lenses = new Map();
    this.assist = null; // an assisted turn: booked ({ turn, i }) and then under way ({ ..., path, u })
    this.steerLock = 0;
    this.lockT = 0;
    this.held = { turn: 0, t: 0 }; // which way the wheel is held over, and for how long
    this.locked = false; // kept for the views: nothing locks a free driver in
    this.taken = null;
    this.script = null; // a scripted opening: the turns still to make, each with its moment
    this.enter(this.traverse({ turn: 0, dir: 0, key: "v1.0", canon: true, to: { c: 1, r: 1 } }, { c: 1, r: 0 }));
    this.place(8, START_X[this.team] ?? DRIVE_X);
    if (script?.length && !shared) {
      // The opening turns are made for the driver, on cue, so the way is
      // kept clear: nothing to hit on the streets leading to them.
      this.script = script.map((turn) => ({ turn, at: null }));
      let at = this.seg;
      for (const st of this.script) {
        at.edge.obstacles.length = 0;
        // No valet runs either: the truck can't stop and keep the beat.
        for (const b of at.edge.bins) if (b.kind === "valet" || JOBS[b.kind]) Object.assign(b, this.catalogItem("waste"), { kind: "waste" });
        at = this.exits(at.to, at.dir)[st.turn + 1];
        if (!at) break;
      }
      this.route();
    }
  }

  // A scripted opening: turns the truck makes by itself, in order, each begun
  // at its own moment of the shift. The host sets the moments from the music
  // (`times`, in shift seconds) and the truck paces itself to arrive on the
  // beat. Steering onto any other street drops the script.
  cue(times) {
    if (!this.script) return;
    if (!times) {
      // Nothing to time them to: an ordinary start.
      this.script = null;
      return this.route();
    }
    this.script.forEach((st, i) => (st.at = times[i] ?? null));
    this.rec.script = { turns: this.script.map((st) => st.turn), at: times };
  }

  get timeLeft() {
    if (this.dev) return this.length;
    return Math.max(0, this.length - this.t);
  }

  // Seconds into a standard 3-minute day, for the clock, the sky and the
  // pace: a shorter shift moves through the same day at a faster rate.
  get dayT() {
    return (this.t * ROUND_SECONDS) / this.length;
  }

  get finalScore() {
    // Happy residents and a well-run route both pay out at the end.
    return this.score + Math.round(this.sat) * 10 + (this.productivity ?? 0) * 10;
  }

  get stage() {
    return this.seg.stage;
  }

  get capacity() {
    return this.truck.trailer;
  }

  // The truck and trailer's footprint around the truck's centre.
  get rig() {
    return { halfW: TRUCK.halfW, front: TRUCK.front, back: TRUCK.back + TRUCK.hitch + TRAILER_LENGTH[this.truck.trailer] };
  }

  // At the yard the crew drops this trailer, full or not, and hooks up the
  // next size up (the biggest swaps back down to the smallest).
  get swapSize() {
    return TRAILERS[(TRAILERS.indexOf(this.truck.trailer) + 1) % TRAILERS.length];
  }

  // On the way to another property the GPS sets the route, not the dispatcher.
  get gps() {
    return !!this.goal?.district;
  }

  get service() {
    return SERVICE[this.merged ? "merged" : "split"];
  }

  emit(e) {
    this.events.push(this.town.shared ? { ...e, t: this.t, team: this.team } : { ...e, t: this.t });
  }

  // Who plays this crew's mini-games and valet hallway (see the constructor).
  get jobsBy() {
    return this.jobsOwner ?? (this.bots.arm ? "cpu" : "arm");
  }

  set jobsBy(v) {
    this.jobsOwner = v;
  }

  // Whether job and valet input from this role is taken. With the rules
  // playing them, the loader's phone still counts, as it always has.
  playsJobs(role) {
    return role === this.jobsBy || (role === "arm" && this.jobsBy === "cpu");
  }

  pick(list) {
    return pickWith(this.r, list);
  }

  weighted(weights) {
    return weightedWith(this.r, weights);
  }

  points(n) {
    this.score = Math.max(0, this.score + n);
  }

  mood(n) {
    this.sat = clamp(this.sat + n, 0, 100);
  }

  // Excluded items take no room because they never belong on the trailer.
  volume(b) {
    if (b.kind === "excluded") return 0;
    return b.kind === "waste" || b.kind === "recyclable" ? b.yards : VOLUME[b.kind];
  }

  catalogItem(category) {
    return catalogWith(this.r, category);
  }

  // ---- the street grid (the town's; see Town) ----

  get edges() {
    return this.town.edges;
  }

  get works() {
    return this.town.works;
  }

  node(n) {
    return this.town.node(n);
  }

  exits(n, dir) {
    return this.town.exits(n, dir);
  }

  mustFor(stage) {
    return this.town.mustFor(stage, this);
  }

  // Lay out a street as this crew would find it (no valet stop once its run is done).
  fill(a, calm) {
    return this.town.fill(a, calm, this);
  }

  // A closed street is a slow crawl through the works with nothing to collect.
  close(e) {
    if (e.hazard !== "closed") e.note = this.pick(PROPERTIES[e.stage].closed);
    return Object.assign(e, { hazard: "closed", bins: [], obstacles: [] });
  }

  // The way to a goal from a junction's exits: which exit to take and every
  // street on the way, by distance with closed streets counted long. Null
  // when there is no way there.
  pathTo(goal, starts = this.opts) {
    const match = (e) => (goal.edge ? e.key === goal.edge : goal.kind ? e.kind === goal.kind : e.kind !== "commute" && e.stage === goal.district);
    const cost = (e) => e.L * (e.hazard === "closed" ? 3 : e.kind === "commute" ? 1.5 : 1);
    const seen = new Set();
    const queue = [];
    starts.forEach((o, first) => o && queue.push({ c: cost(o.edge), o, first, via: [o] }));
    while (queue.length) {
      queue.sort((x, y) => x.c - y.c);
      const { c, o, first, via } = queue.shift();
      const id = `${o.key}>${o.dir}`;
      if (seen.has(id)) continue;
      seen.add(id);
      if (match(o.edge)) return { first, via };
      for (const n of this.exits(o.to, o.dir)) if (n) queue.push({ c: c + cost(n.edge), o: n, first, via: [...via, n] });
    }
    return null;
  }

  nav(goal) {
    return this.pathTo(goal)?.first ?? null;
  }

  // The whole planned route: every street from here through each stop in
  // turn, and what the trailer will be holding when the truck gets to each.
  routePlan(goals = [this.goal, ...this.plan], legs = null) {
    const tr = this.truck;
    const left = (e, from = -Infinity) => e.bins.reduce((n, b) => n + (b.state !== "got" && b.kind !== "excluded" && b.s > from ? this.volume(b) : 0), 0);
    let cap = this.capacity;
    let fill = Math.min(cap, tr.fill + (this.seg.kind === "area" ? left(this.town.shared ? this.seg : this.seg.edge, tr.s) : 0));
    let starts = this.opts;
    const keys = [];
    const stops = [];
    const counted = new Set([this.seg.key]);
    const mine = this.stops;
    let from = "here";
    for (const goal of goals) {
      if (!goal) continue;
      // Measuring many orders of the same stops asks for the same legs again and again.
      const leg = `${from}|${goal.edge ?? goal.kind ?? goal.district}`;
      const p = legs?.get(leg) ?? this.pathTo(goal, starts);
      legs?.set(leg, p);
      if (!p) continue;
      let over = 0;
      let dumped = null;
      for (const o of p.via) {
        keys.push(o.key);
        const e = o.edge;
        if (e.kind === "transfer" || e.kind === "yard") {
          dumped = fill;
          fill = 0;
          if (e.kind === "yard") cap = TRAILERS[(TRAILERS.indexOf(cap) + 1) % TRAILERS.length];
        } else if (!counted.has(o.key)) {
          const y = left(e);
          const fits = Math.min(y, cap - fill);
          over += y - fits;
          fill += fits;
        }
        counted.add(o.key);
      }
      const end = p.via.at(-1);
      const e = end.edge;
      stops.push({
        i: mine.indexOf(goal), // its place in the dispatcher's list, -1 for the GPS's own
        later: this.later(goal),
        at: this.later(goal) && goal.edge ? PROPERTIES[this.edges.get(goal.edge).stage].title : null,
        key: end.key,
        kind: goal.district ? "district" : e.kind,
        name: goal.district ? PROPERTIES[goal.district].title : e.kind === "transfer" ? "Transfer Station" : e.kind === "yard" ? `Equipment Yard · ${cap} yd` : e.name,
        fill: Math.round(fill * 10) / 10,
        cap,
        over: Math.round(over * 10) / 10,
        dumped: dumped === null ? null : Math.round(dumped * 10) / 10,
        closed: e.hazard === "closed",
        left: e.bins.filter((b) => b.kind !== "excluded" && b.state !== "got").length,
      });
      starts = this.exits(end.to, end.dir);
      from = `${end.key}>${end.dir}`;
    }
    return { keys, stops };
  }

  // A stop belongs on the route while it is at the property the crew is
  // working or one still to come; the dump and the yard always do.
  fits(goal) {
    if (!goal.edge) return true;
    const e = this.edges.get(goal.edge);
    return e.kind !== "commute" && (e.kind !== "area" || ORDER.indexOf(e.stage) >= ORDER.indexOf(this.want));
  }

  // How many properties off a stop is: 0 for here (and the dump and yard),
  // 1 for the next, 2 for the one after. Later ones wait their turn.
  later(goal) {
    const e = goal.edge && this.edges.get(goal.edge);
    return e && e.kind === "area" ? Math.max(0, ORDER.indexOf(e.stage) - ORDER.indexOf(this.want)) : 0;
  }

  // Stops in the order they will be made: by property, then as planned.
  inTurn(list) {
    return [0, 1, 2].flatMap((n) => list.filter((g) => this.later(g) === n));
  }

  // The dispatcher's stops as one list, in order. While the opening turns or
  // the GPS have the wheel the goal is theirs, and every stop is in the queue.
  get stops() {
    const held = this.gps || !!this.script;
    return held || !this.goal ? [...this.plan] : [this.goal, ...this.plan];
  }

  set stops(list) {
    const held = this.gps || !!this.script;
    list = this.inTurn(list);
    if (held) this.plan = list;
    else {
      this.goal = list[0] && !this.later(list[0]) ? list.shift() : null;
      this.plan = list;
      this.route();
    }
  }

  // A planning round: the opening run and each drive to the next property
  // are a person's time to put that property's stops in order. It ends when
  // they lock the route in, or when the truck gets there.
  get planning() {
    return !this.bots.dispatch && (!!this.script || this.gps) && this.plannedFor !== this.want;
  }

  // The route against par. Blocks are the streets the truck drives to make
  // every stop in the order given. Par is the best route the GPS can find
  // for the same stops: nearest first, then each stop moved to wherever makes
  // it shorter. Matching it is three stars, two blocks over is two.
  // A route that overfills the trailer is worth one star however short it is,
  // and the GPS will not overfill it if it can help it.
  planScore() {
    const mine = this.stops;
    const lead = this.gps ? [this.goal] : [];
    const todo = (g) => (g.edge ? this.edges.get(g.edge).bins.filter((b) => b.state !== "got").length : "");
    const sig = [this.seg.id, this.truck.trailer, Math.round(this.truck.fill), ...this.works.map((w) => w.key), "|", ...mine.map((g) => `${g.edge ?? g.kind}:${todo(g)}`)].join();
    if (this.parMemo?.sig === sig) return this.parMemo.score;
    const legs = new Map();
    const base = lead.length ? this.routePlan(lead, legs).keys.length : 0;
    const measure = (order) => {
      const p = this.routePlan([...lead, ...order], legs);
      return { order, blocks: p.keys.length - base, over: p.stops.reduce((n, st) => n + st.over, 0), stops: p.stops };
    };
    const better = (a, b) => (a.over !== b.over ? a.over < b.over : a.blocks < b.blocks);
    const own = measure(mine);
    let gps = own;
    if (mine.length > 1 && mine.length <= 8) {
      let order = [];
      while (order.length < mine.length) {
        order = mine
          .filter((g) => !order.includes(g))
          .map((g) => measure([...order, g]))
          .reduce((a, b) => (better(b, a) ? b : a)).order;
      }
      // Then move one stop at a time to wherever in the order shortens the
      // route. The dispatcher's own order is tidied the same way, so par is
      // never longer than a route they could have had by moving one stop.
      const tidy = (from) => {
        let best = from;
        for (let pass = 0, moved = true; pass < 4 && moved; pass++) {
          moved = false;
          for (let i = 0; i < mine.length; i++) {
            for (let j = 0; j < mine.length; j++) {
              if (i === j) continue;
              const o = [...best.order];
              o.splice(j, 0, ...o.splice(i, 1));
              const m = measure(o);
              if (better(m, best)) [best, moved] = [m, true];
            }
          }
        }
        return best;
      };
      gps = [tidy(measure(order)), tidy(own)].reduce((a, b) => (better(b, a) ? b : a));
    }
    // Only streets with something to collect count as stops made.
    const n = own.stops.filter((st) => st.kind === "area" && st.left > 0).length;
    const over = Math.round(own.over * 10) / 10;
    const par = gps.blocks;
    const stars = n < 2 ? 0 : over > 0 ? 1 : own.blocks <= par ? 3 : own.blocks <= par + 2 ? 2 : 1;
    const score = { blocks: own.blocks, par, over, stars, n, pts: ROUTE_PTS.stars[stars] * Math.min(n, 8) };
    this.parMemo = { sig, score };
    return score;
  }

  // Lock the route in for the property being planned: scored once, as it stands.
  lockPlan() {
    if (this.plannedFor === this.want) return;
    this.plannedFor = this.want;
    if (this.bots.dispatch) return;
    const score = this.planScore();
    this.points(score.pts);
    this.emit({ k: "planned", ...score });
  }

  // Seconds until the GPS has the truck at the property it is heading for.
  get eta() {
    const p = this.gps && this.pathTo(this.goal);
    const metres = this.seg.L - this.truck.s + (p ? p.via.slice(0, -1).reduce((n, o) => n + o.edge.L, 0) : 0);
    return metres / Math.max(8, this.truck.speed);
  }

  // 0 to 100: how much of the driving was on streets with work on them, less
  // what was left behind for want of room and rush orders let go, plus the
  // ones made. Null until there is enough driving to judge.
  get productivity() {
    const { work, dead, lapsed } = this.prod;
    if (work + dead < 4) return null;
    // A few seconds of benefit of the doubt, so one empty street straight
    // after the opening does not read as a route gone wrong.
    return clamp(Math.round((100 * (work + 8)) / (work + dead + 8)) - 4 * this.stats.leads - 3 * lapsed + 4 * this.stats.rushes, 0, 100);
  }

  // Drive a street: turn its contents to face the way the truck is going and
  // reset what a new pass should find (missed pickups are still out there).
  traverse(o, from) {
    if (this.town.shared) return this.traverseShared(o, from);
    const e = this.edges.get(o.key);
    if (e.canon !== o.canon) {
      e.canon = o.canon;
      for (const b of e.bins) Object.assign(b, { s: Math.round((e.L - b.s) * 10) / 10, side: -b.side });
      e.bins.sort((x, y) => x.s - y.s);
      for (const ob of e.obstacles) Object.assign(ob, { s: e.L - ob.s, x: -ob.x, from: ob.from && -ob.from });
    }
    for (const b of e.bins) {
      if (b.state === "missed" || b.state === "lead") b.state = "out";
      b.botDone = false;
    }
    // A leveling run nobody has started reads in the order it is driven:
    // the overflowing dumpster always comes first.
    const run = e.bins.filter((b) => b.level);
    if (run.length > 1 && run.every((b) => b.state === "out")) {
      const take = Math.max(...run.map((b) => b.level.bags));
      run.forEach((b, i) => (b.level = { role: i ? "drop" : "take", bags: i === 0 ? take : i === run.length - 1 ? 1 : take - 1, moved: 0 }));
    }
    for (const ob of e.obstacles) if (ob.kind === "ped") Object.assign(ob, { state: "wait", x: ob.from * (ROAD.half + 0.6), hit: false });
    if (e.kind === "commute") {
      e.light = { state: "far", t: 0 };
      e.obstacles = [];
      // Usually a slower car to pass on the way to the light.
      if (this.r() < 0.75) e.obstacles.push({ id: this.town.ids++, kind: "traffic", what: "parked car", s: 16 + this.r() * 6, x: this.pick(LANE_X), v: 5, hw: 1, hl: 2.3, hit: false, look: this.r() });
    }
    if (e.kind === "yard") e.swap = this.swapSize;
    return {
      ...e,
      edge: e,
      id: this.town.ids++,
      turn: o.turn,
      dir: o.dir,
      to: o.to,
      origin: this.node(from),
      heading: (o.dir * Math.PI) / 2,
      roads: this.exits(o.to, o.dir).map(Boolean),
      done: false,
    };
  }

  // The same in a shared town, where the street itself is not turned round:
  // another truck may be on it the other way. This crew sees it through its
  // lens instead, and keeps its own light and traffic on a commute leg.
  traverseShared(o, from) {
    const e = this.edges.get(o.key);
    const flip = !o.canon;
    const bins = this.lens(e, "bins", flip);
    for (const b of bins) {
      if (b.state === "missed" || b.state === "lead") b.state = "out";
      b.botDone = false;
    }
    const run = bins.filter((b) => b.level);
    if (run.length > 1 && run.every((b) => b.state === "out")) {
      const take = Math.max(...run.map((b) => b.level.bags));
      run.forEach((b, i) => (b.level = { role: i ? "drop" : "take", bags: i === 0 ? take : i === run.length - 1 ? 1 : take - 1, moved: 0 }));
    }
    // Residents go back to the kerb, unless another truck is on the street with them.
    const watched = this.town.crews.some((c) => c !== this && c.seg?.edge === e);
    for (const ob of this.lens(e, "obstacles", flip)) {
      if (ob.kind !== "ped") continue;
      ob.hit = false;
      if (!watched) Object.assign(ob, { state: "wait", x: ob.from * (ROAD.half + 0.6) });
    }
    let light = null;
    const traffic = [];
    if (e.kind === "commute") {
      // The light at the end this crew is driving to is the town's, so two
      // trucks at the same junction see the same colour. It starts afresh
      // when no truck has that leg in front of it any more.
      const lights = (this.town.lights ??= new Map());
      const at = `${e.key}>${o.to.c},${o.to.r}`;
      light = lights.get(at);
      const waiting = light && this.town.crews.some((c) => c.segments?.some((sg) => sg.light === light));
      if (!waiting) lights.set(at, (light = { state: "far", t: 0, at: -1 }));
      if (this.r() < 0.75) traffic.push({ id: this.town.ids++, kind: "traffic", what: "parked car", s: 16 + this.r() * 6, x: this.pick(LANE_X), v: 5, hw: 1, hl: 2.3, hit: false, look: this.r() });
    }
    const seg = {
      ...e,
      canon: o.canon,
      edge: e,
      id: this.town.ids++,
      turn: o.turn,
      dir: o.dir,
      to: o.to,
      origin: this.node(from),
      heading: (o.dir * Math.PI) / 2,
      roads: this.exits(o.to, o.dir).map(Boolean),
      done: false,
    };
    const lensed = (what) => Object.defineProperty(seg, what, { get: () => this.lens(e, what, flip), enumerable: true, configurable: true });
    lensed("bins");
    if (light) Object.assign(seg, { light, obstacles: traffic });
    else lensed("obstacles");
    if (e.kind === "yard") seg.swap = this.swapSize;
    return seg;
  }

  // ---- a crew's lens on a shared street ----

  // What is on a shared street (its pickups or obstacles) as this crew sees
  // it: in the frame it is driving (flip is against the town's northbound or
  // eastbound frame), nearest first, each through this crew's peer of it.
  lens(e, what, flip) {
    const raw = e[what];
    const key = `${e.key}${what}${flip ? "<" : ">"}`;
    const was = this.lenses.get(key);
    if (was?.raw === raw && was.n === raw.length) return was.list;
    const list = raw.map((it) => this.peer(it, what === "bins", flip, e.L));
    if (flip) list.reverse();
    this.lenses.set(key, { raw, n: raw.length, list });
    return list;
  }

  // One pickup or obstacle as this crew sees it. Where it is and whether it
  // has been taken are the town's; whether this crew missed it, logged it as
  // a lead or left it (state), its bot's dice and whether the bot has decided
  // on it (bot, botDone), and whether this crew has hit it (hit) are the
  // crew's own.
  peer(it, bin, flip, L) {
    let pair = this.peers.get(it);
    if (!pair) this.peers.set(it, (pair = []));
    if (pair[+flip]) return pair[+flip];
    const own = (t) => {
      let m = this.mine.get(t);
      if (!m) this.mine.set(t, (m = {}));
      return m;
    };
    const along = (v) => (flip ? L - v : v);
    const across = (v) => (flip && v ? -v : v);
    const local = (k) => k === "botDone" || k === "bot" || (!bin && k === "hit");
    return (pair[+flip] = new Proxy(it, {
      get: (t, k) => {
        if (k === "s") return along(t.s);
        if (k === "side" || k === "x" || k === "from") return across(t[k]);
        if (bin && k === "state") return t.state === "got" ? "got" : (this.mine.get(t)?.state ?? t.state);
        if (bin && k === "bot") return (own(t).bot ??= this.botDice(t));
        if (local(k)) return this.mine.get(t)?.[k] ?? (k === "hit" ? false : undefined);
        return t[k];
      },
      set: (t, k, v) => {
        if (k === "s") t.s = along(v);
        else if (k === "side" || k === "x" || k === "from") t[k] = across(v);
        else if (bin && k === "state") {
          if (v === "got") t.state = v;
          else if (v === "out") delete own(t).state;
          else own(t).state = v;
        } else if (local(k)) own(t)[k] = v;
        else t[k] = v;
        return true;
      },
    }));
  }

  // A crew's auto loader's dice for a pickup: the same for every crew, so
  // nobody's loader is luckier, and fixed by the pickup, not the order met.
  botDice(b) {
    return mulberry32((this.town.seed ^ CREW_DICE ^ Math.imul(b.id, 0x9e3779b1)) >>> 0)();
  }

  // Whether another crew has this street in play (on it or about to be).
  contested(key) {
    return this.town.crews.some((c) => c !== this && c.segments.some((sg) => sg.key === key));
  }

  // The street the route suggests next.
  get next() {
    return this.nexts[this.choice];
  }

  // Set the suggested turn: towards the goal if there is one, otherwise
  // straight on where the road allows.
  route() {
    const sc = this.script?.[0];
    if (sc && this.opts[sc.turn + 1]) return void (this.choice = sc.turn + 1);
    let i = this.goal ? this.nav(this.goal) : null;
    if (i === null) {
      // No goal: keep working this property, straight on where that is a street.
      const worth = (o) => (!o ? -1 : o.edge.kind === "commute" ? 0 : o.edge.kind !== "area" ? 1 : o.edge.hazard === "closed" ? 1.5 : o.turn === 0 ? 3 : 2);
      i = [1, 0, 2].reduce((best, k) => (worth(this.opts[k]) > worth(this.opts[best]) ? k : best), 1);
    }
    this.choice = i;
  }

  enter(seg) {
    const prev = this.seg;
    const exitsWere = this.opts;
    const led = this.goal; // what the truck was heading for as it turned in
    seg.t0 = this.t;
    this.seg = seg;

    const g = this.goal;
    const arrived = g && (g.edge ? g.edge === seg.key : g.kind ? g.kind === seg.kind : seg.kind !== "commute" && seg.stage === g.district);
    const there = arrived && !!g.district;
    if (arrived) {
      if (g.district) {
        this.visit = ORDER.indexOf(seg.stage);
        this.arrivedAt = this.t;
        this.emit({ k: "stage", stage: seg.stage });
      }
      this.goal = null;
    }
    // When it is time for the next property (or the truck has strayed off this
    // one), the GPS points the way there.
    const due = this.visit < LEAVE_AT.length && this.t + 8 >= Math.max(LEAVE_AT[this.visit], this.arrivedAt + MIN_STAY);
    const want = ORDER[this.visit + (due ? 1 : 0)];
    const strayed = seg.kind === "commute" ? !this.goal : seg.stage !== want;
    if ((due || strayed) && this.goal?.district !== want) {
      if (!this.gps) this.emit({ k: "commute", to: want });
      this.goal = { district: want };
    }
    // Stops planned for a property the crew has left come off the route, and
    // with nowhere to head for the next planned stop becomes the goal.
    this.want = want;
    this.plan = this.plan.filter((g) => this.fits(g));
    this.plan = this.inTurn(this.plan);
    // (Not during the opening run: its turns are set, and the plan waits whole.)
    if (!this.goal && !this.script && this.plan.length && !this.later(this.plan[0])) this.goal = this.plan.shift();
    // Whether this street is worth the drive counts towards productivity.
    // An empty street only counts against the route if it was chosen: a stop,
    // or where the truck went with no plan. One the GPS merely passes
    // through on the way to a stop counts neither way.
    const work = seg.kind === "area" && seg.edge.bins.some((b) => b.kind !== "excluded" && b.state !== "got");
    seg.worth = work ? true : seg.kind === "area" && (!led || led.edge === seg.key) ? false : null;
    if (prev && prev.key !== seg.key && !this.script) this.routeScore(prev, seg, exitsWere, led);

    this.opts = this.exits(seg.to, seg.dir);
    if (this.callbacks > 0) {
      // A promised return pickup lands on a street the truck can turn onto now.
      const open = this.opts.filter((o) => o && o.edge.kind === "area" && o.edge.hazard !== "closed");
      if (open.length) {
        const e = this.pick(open).edge;
        const s = Math.round(e.L * 0.5);
        e.bins = e.bins.filter((b) => Math.abs(b.s - s) > (b.side < 0 ? CROSS_GAP : 8));
        e.bins.push({ id: this.town.ids++, s, side: 1, kind: "callback", item: null, yards: 0, look: "callback", state: "out", bot: this.r() });
        e.bins.sort((x, y) => x.s - y.s);
        // Its ring is kept clear like any other pickup's.
        const added = e.bins.find((b) => b.kind === "callback" && b.s === s);
        e.obstacles = e.obstacles.filter((o) => !inRing(added, o.s, o.kind === "ped" ? null : o.x, o.hw, o.hl));
        this.callbacks--;
      }
    }
    // Every street off the junction ahead is in play, since the driver may
    // take any of them; the one behind stays until it is out of sight.
    this.nexts = this.opts.map((o) => o && this.traverse(o, seg.to));
    const behind = prev && prev.key !== seg.key && !this.opts.some((o) => o?.key === prev.key);
    this.segments = [...(behind ? [prev] : []), seg, ...this.nexts.filter(Boolean)];
    this.taken = null;
    this.closureRolled = false;
    this.botPickAt = this.t + 2.5 + this.r() * 2;
    this.route();
    this.emit({ k: "area", name: seg.name, kind: seg.kind, hazard: seg.hazard, note: seg.note, stage: seg.stage });
    // Planning time for this property is up: the route is scored as it stands.
    if (there) this.lockPlan();
  }

  // What the route itself earns or costs as the truck turns onto a new street.
  routeScore(prev, seg, exits, led) {
    const todo = (e) => e.bins.filter((b) => b.kind !== "excluded" && b.state !== "got").length;
    // A street left with nothing on it is a clean sweep.
    if (prev.kind === "area") {
      const all = prev.edge.bins.filter((b) => b.kind !== "excluded");
      if (all.length >= 2 && !todo(prev.edge)) {
        this.points(ROUTE_PTS.sweep);
        this.stats.sweeps++;
        this.emit({ k: "sweep", name: prev.name, pts: ROUTE_PTS.sweep });
      }
    }
    // Making a rush order in time pays, and keeps it open long enough to work it.
    if (this.rush && seg.key === this.rush.key && !this.rush.made) {
      this.rush.made = true;
      this.rush.until = Math.max(this.rush.until, this.t + 14);
      this.points(ROUTE_PTS.rush);
      this.stats.rushes++;
      this.emit({ k: "rushmade", name: seg.name, pts: ROUTE_PTS.rush });
    }
    // A dead mile: an empty street chosen (or drifted onto) when another one
    // at that junction had work. Streets the GPS only passes through are free.
    const chosen = !led || led.edge === seg.key;
    if (seg.kind === "area" && chosen && !todo(seg.edge) && exits?.some((o) => o && o.key !== seg.key && o.edge.kind === "area" && todo(o.edge))) {
      this.points(ROUTE_PTS.dead);
      this.stats.deadMiles++;
      this.emit({ k: "deadmile", name: seg.name, pts: ROUTE_PTS.dead });
    }
  }

  // ---- free driving ----

  // Put the truck on a street at distance s and lane position x, facing along it.
  place(s, x, seg = this.seg) {
    const tr = this.truck;
    const f = forward(seg.heading);
    Object.assign(tr, { wx: seg.origin.x + f.x * s - f.z * x, wz: seg.origin.z + f.z * s + f.x * x, h: seg.heading, yaw: 0, s, x });
  }

  // Turn and move the truck, then keep it on the tarmac.
  // Assisted turns. Turn the wheel the right way on the approach to a
  // junction and the truck makes the turn itself: it holds its line to the
  // turn-in point, sweeps one clean curve into the driving lane of the new
  // street, and hands the wheel back. Too early, too late, or no street that
  // way, and nothing is taken over: the driver is steering free.
  assistArm(want, dt) {
    const a = this.assist;
    if (a?.path || !this.assistOn) return;
    const tr = this.truck;
    const seg = this.seg;
    const facing = Math.cos(tr.h - seg.heading) > 0.85;
    // A scripted turn books itself: the wheel is not needed.
    const sc = this.script?.[0];
    if (sc && facing && seg.L - tr.s <= ASSIST_FROM && this.nexts[sc.turn + 1]) {
      this.assist = { turn: sc.turn, i: sc.turn + 1 };
      return;
    }
    const turn = Math.sign(want);
    // How long the wheel has been held over the same way. A turn is a wheel
    // held over; a lane change or a wobble is over in a moment.
    const held = this.held;
    if (Math.abs(want) >= 0.3 && turn === held.turn) held.t += dt;
    else Object.assign(held, { turn: Math.abs(want) >= 0.3 ? turn : 0, t: 0 });
    // Changing your mind before the turn-in point lets go again.
    if (a && (!facing || turn !== a.turn || Math.abs(want) < 0.15)) this.assist = null;
    if (this.assist || !facing || !held.turn) return;
    const d = seg.L - tr.s;
    if (d > ASSIST_FROM || d < (turn > 0 ? 4.5 : -3) || !this.nexts[turn + 1]) return;
    // The way the GPS is pointing, a short hold of the wheel is enough. Any
    // other way is the driver's call, but it has to be clearly meant: a
    // longer, firmer hold, and not just steering back to their own side of
    // the road or out from the kerb.
    const onRoute = this.opts[this.choice]?.turn === turn;
    const meant = onRoute ? held.t >= 0.3 : held.t >= 0.75 && Math.abs(want) >= 0.5 && (turn > 0 ? tr.x > 1.5 : tr.x < 7.5);
    if (meant) this.assist = { turn, i: turn + 1 };
  }

  // Returns true while the assist is moving the truck through the curve.
  assistTick(dt) {
    const a = this.assist;
    if (!a) return false;
    const tr = this.truck;
    if (!a.path) {
      if (this.seg.L - tr.s > (a.turn > 0 ? 16 : 13)) return false;
      const next = this.nexts[a.i];
      const f1 = forward(next.heading);
      const s1 = ROAD.half + 8;
      // A right turn started late cannot reach the usual lane; it takes the
      // one nearer the centre line instead of an impossible hook.
      const lane = a.turn > 0 ? clamp(this.seg.L - tr.s - 0.5, 2, DRIVE_X) : DRIVE_X;
      const p3 = { x: next.origin.x + f1.x * s1 - f1.z * lane, z: next.origin.z + f1.z * s1 + f1.x * lane };
      const p0 = { x: tr.wx, z: tr.wz };
      const f0 = forward(tr.h);
      const k = Math.hypot(p3.x - p0.x, p3.z - p0.z) * 0.42;
      a.path = [p0, { x: p0.x + f0.x * k, z: p0.z + f0.z * k }, { x: p3.x - f1.x * k, z: p3.z - f1.z * k }, p3];
      a.u = 0;
    }
    const [p0, p1, p2, p3] = a.path;
    const at = (u, k) => (1 - u) ** 3 * p0[k] + 3 * (1 - u) ** 2 * u * p1[k] + 3 * (1 - u) * u * u * p2[k] + u ** 3 * p3[k];
    const slope = (u, k) => 3 * (1 - u) ** 2 * (p1[k] - p0[k]) + 6 * (1 - u) * u * (p2[k] - p1[k]) + 3 * u * u * (p3[k] - p2[k]);
    // Move along the curve by distance, not by parameter, so speed is even.
    for (let n = 0; n < 4; n++) a.u += (Math.max(4, tr.speed) * dt) / 4 / Math.max(0.5, Math.hypot(slope(a.u, "x"), slope(a.u, "z")));
    const u = Math.min(1, a.u);
    const h = Math.atan2(slope(u, "x"), -slope(u, "z"));
    const dh = Math.atan2(Math.sin(h - tr.h), Math.cos(h - tr.h));
    tr.yaw = clamp(dh / dt, -1.2, 1.2);
    tr.h += dh;
    tr.wx = at(u, "x");
    tr.wz = at(u, "z");
    tr.kerb = false;
    if (a.u >= 1) {
      this.assist = null;
      this.steerLock = a.turn;
      this.lockT = 1.2;
    }
    return true;
  }

  drive(dt) {
    const tr = this.truck;
    tr.yaw += (tr.steer * YAW_RATE - tr.yaw) * Math.min(1, dt * 7);
    tr.h += tr.yaw * dt * Math.min(1, tr.speed / 5); // no spinning on the spot
    // Hands level: the truck settles onto the line of the street it is on,
    // so driving straight does not need constant correction.
    // The pull fades as the wheel is turned further rather than cutting out,
    // so a small turn held for a while settles into a steady drift across
    // the road instead of winding up into a spin; a real turn of the wheel
    // overrides it completely.
    const hold = (1 - Math.abs(tr.steer)) ** 2;
    const axis = Math.round(tr.h / (Math.PI / 2)) * (Math.PI / 2);
    tr.h += (axis - tr.h) * Math.min(1, dt * 1.8 * hold);
    const f = forward(tr.h);
    tr.wx += f.x * tr.speed * dt;
    tr.wz += f.z * tr.speed * dt;

    // The drivable ground is every street's strip. Outside it, slide back to
    // the nearest kerb, lose speed, and get nudged along the street.
    const reach = ROAD.half - TRUCK.halfW;
    const xmax = COLS.at(-1).x;
    const ymax = (ROWS - 1) * BLOCK;
    const X = tr.wx;
    const Y = -tr.wz;
    let best = null;
    const consider = (x, y) => {
      const d = (x - X) ** 2 + (y - Y) ** 2;
      if (!best || d < best.d) best = { x, y, d };
    };
    for (const col of COLS) consider(clamp(X, col.x - reach, col.x + reach), clamp(Y, -reach, ymax + reach));
    for (let r = 0; r < ROWS; r++) consider(clamp(X, -reach, xmax + reach), clamp(Y, r * BLOCK - reach, r * BLOCK + reach));
    if (best.d > 1e-6) {
      tr.wx = best.x;
      tr.wz = -best.y;
      // Scraping the kerb scrubs speed but never strands the truck, and a
      // driver who is still turning keeps turning (a tight U-turn works).
      tr.speed = Math.max(4, tr.speed * Math.max(0, 1 - 2.5 * dt));
      if (Math.abs(tr.steer) < 0.3) {
        const axis = Math.round(tr.h / (Math.PI / 2)) * (Math.PI / 2);
        tr.h += (axis - tr.h) * Math.min(1, dt * 3);
      }
      tr.kerb = true;
    } else tr.kerb = false;
  }

  // Work out which street the truck is on and which way it is going, switch
  // to it if that has changed, and read the truck's position in its frame.
  locate() {
    const tr = this.truck;
    const seg = this.seg;
    const X = tr.wx;
    const Y = -tr.wz;
    const c = COLS.reduce((b, col, i) => (Math.abs(col.x - X) < Math.abs(COLS[b].x - X) ? i : b), 0);
    const r = clamp(Math.round(Y / BLOCK), 0, ROWS - 1);
    const onV = Math.abs(X - COLS[c].x) <= ROAD.half;
    const onH = Math.abs(Y - r * BLOCK) <= ROAD.half;
    let hit = null;
    if (onV && !onH) {
      const r0 = clamp(Math.floor(Y / BLOCK), 0, ROWS - 2);
      const dir = Math.cos(tr.h) >= 0 ? 0 : 2;
      hit = { key: `v${c}.${r0}`, dir, from: { c, r: dir === 0 ? r0 : r0 + 1 }, to: { c, r: dir === 0 ? r0 + 1 : r0 } };
    } else if (onH && !onV) {
      let c0 = 0;
      while (c0 < COLS.length - 2 && COLS[c0 + 1].x <= X) c0++;
      const dir = Math.sin(tr.h) >= 0 ? 1 : 3;
      hit = { key: `h${c0}.${r}`, dir, from: { c: dir === 1 ? c0 : c0 + 1, r }, to: { c: dir === 1 ? c0 + 1 : c0, r } };
    }
    // In a junction (or mid U-turn, until the truck is clearly facing back)
    // the truck still counts as on the street it came from.
    if (hit && hit.key === seg.key && hit.dir !== seg.dir && Math.cos(tr.h - seg.heading) > -0.5) hit = null;
    if (hit && (hit.key !== seg.key || hit.dir !== seg.dir)) {
      const i = this.opts.findIndex((o) => o?.key === hit.key);
      const ready = i >= 0 && this.nexts[i].dir === hit.dir ? this.nexts[i] : null;
      if (i >= 0 && i !== this.choice) {
        // Not the turn the route suggested. The street it wanted is still the
        // goal, so the GPS brings the truck back round to it.
        this.goal ??= { edge: this.opts[this.choice].key };
        this.stats.offRoute++;
        this.emit({ k: "offroute", name: this.opts[i].edge.name });
      }
      let opened = false;
      if (this.script) {
        if (i === this.script[0].turn + 1) this.script.shift();
        else this.script.length = 0;
        if (!this.script.length) {
          this.script = this.goal = null;
          opened = true;
        }
      }
      this.enter(ready ?? this.traverse({ turn: 0, dir: hit.dir, key: hit.key, canon: hit.dir < 2, to: hit.to }, hit.from));
      this.taken = i;
      // The opening was a person's time to plan: the route is scored as it stands.
      if (opened) this.lockPlan();
    }
    const at = this.seg;
    const f = forward(at.heading);
    const dx = tr.wx - at.origin.x;
    const dz = tr.wz - at.origin.z;
    tr.s = dx * f.x + dz * f.z;
    tr.x = dx * -f.z + dz * f.x;
  }

  // ---- crew actions ----

  // Something a person did (a phone, a key). Recorded, then acted on.
  input(role, m) {
    this.rec.acts.push([this.rec.steer.length, role, m]);
    this.act(role, m);
  }

  act(role, m) {
    if (this.done || !m) return;
    const tr = this.truck;
    if (role === "dispatch" && m.a === "pick") {
      // Send the truck down one of the streets at the junction ahead.
      if (this.gps || this.script || !this.opts[m.i]) return;
      this.goal = { edge: this.opts[m.i].key };
      this.choice = m.i;
      this.emit({ k: "pick", i: m.i, name: this.opts[m.i].edge.name });
    } else if (role === "dispatch" && m.a === "goal") {
      // Add a stop to the route: a street on the map, the dump or the yard.
      // The GPS finds the way to each in turn. Asking for a stop that is
      // already on the route takes it off again; asking for a place in the
      // order (`at`) puts it there, new or not. While the opening turns or
      // the GPS have the wheel, stops wait in the queue until they are done.
      const goal = m.kind === "transfer" || m.kind === "yard" ? { kind: m.kind } : this.edges.has(m.key) ? { edge: m.key } : null;
      if (!goal) return;
      const same = (g) => (goal.kind ? g.kind === goal.kind : g.edge === goal.edge);
      const name = goal.kind ? (goal.kind === "transfer" ? "Transfer Station" : "Equipment Yard") : this.edges.get(goal.edge).name;
      const list = this.stops;
      const was = list.findIndex(same);
      const placed = Number.isInteger(m.at);
      if (was >= 0) list.splice(was, 1);
      if (was >= 0 && !placed) {
        this.stops = list;
        return this.emit({ k: "unstop", name });
      }
      if (was < 0) {
        if (goal.edge === this.seg.key) return;
        // One property at a time: the one being worked, or the one the GPS is heading for.
        if (!this.fits(goal) || this.later(goal)) return this.emit({ k: "nostop", why: "property" });
        if (list.length >= PLAN_MAX) return this.emit({ k: "nostop", why: "full" });
      }
      list.splice(placed ? clamp(m.at, 0, list.length) : list.length, 0, goal);
      this.stops = list;
      this.emit({ k: "goal", name, n: this.stops.findIndex(same) + 1 });
    } else if (role === "dispatch" && m.a === "undo") {
      // Take the last stop back off the route.
      const list = this.stops;
      if (!list.length) return;
      list.pop();
      this.stops = list;
      this.emit({ k: "undo", n: list.length });
    } else if (role === "dispatch" && m.a === "lock") {
      // Go: lock the route in before the planning time is up.
      if (this.planning) this.lockPlan();
    } else if (role === "dispatch" && m.a === "unplan") {
      // Scrap the route and start again.
      this.stops = [];
      this.emit({ k: "unplan" });
    } else if (m.a === "grab" && this.valet && this.playsJobs(role)) {
      // In the hallway a grab takes the bag from the can the loader is at,
      // if it is the grab for that can's side. One try per can.
      const at = valetCan(VALET_RUN - this.valetRun);
      const can = at && this.valet.cans[at.i];
      if (!can || can.got !== null) return;
      can.got = (m.side > 0 ? 1 : -1) === can.side;
      if (can.got) this.points(VALET_PTS.can);
      this.emit({ k: "valetCan", i: at.i, got: can.got, pts: can.got ? VALET_PTS.can : 0, wrong: !can.got });
    } else if (m.a === "job" && this.job && this.playsJobs(role)) {
      this.jobInput(m);
    } else if (role === "arm" && m.a === "grab") {
      if (this.job) return; // inside on a job: nobody at the kerb to grab
      if (tr.grab || tr.cool > 0) return;
      const side = m.side > 0 ? 1 : -1;
      // The phone says how far off it saw the pickup, so a slow network does
      // not turn a clean grab into a sloppy one. It is only trusted so far.
      const b = this.seg.bins.find((b) => b.state === "out" && b.side === side && b.s - tr.s >= GRAB_AT - grabMeter(b).red);
      const off = b && Number.isFinite(m.dz) ? clamp(m.dz - (b.s - tr.s), -2.5, 2.5) : 0;
      tr.grab = { side, t: GRAB_SECONDS, got: false, warned: false, off, held: false };
      tr.cool = GRAB_COOLDOWN;
      this.emit({ k: "grab", side });
    } else if (role === "service" && m.a === "reply") {
      this.reply(m.id, m.i);
    } else if (role === "dispatch" && m.a === "light") {
      // Call ahead and the light at the end of this street goes green.
      const light = this.seg.light;
      if (this.radio.light > 0 || !light || light.state === "green") return;
      const red = light.state === "red";
      light.state = "green";
      this.radio.light = RADIO.light;
      const pts = red ? 60 : 25;
      this.points(pts);
      this.emit({ k: "light", state: "green", called: true, red, pts });
    } else if (role === "service" && m.a === "clear") {
      // Text the street that the truck is coming: residents ahead stay on
      // the kerb or hurry off the road, and a slow car ahead gets going.
      if (this.radio.clear > 0) return;
      let n = 0;
      for (const o of this.seg.obstacles) {
        const ahead = o.s - tr.s;
        if (o.hit || ahead < 4 || ahead > RADIO.reach) continue;
        if (o.kind === "ped" && o.state !== "over") {
          if (o.state === "wait") o.state = "over";
          else {
            if (o.x) o.from = -Math.sign(o.x);
            o.pace = 4.5;
            o.warned = true;
          }
          n++;
        } else if (o.kind === "traffic" && o.v < 18) {
          o.v = 18;
          o.warned = true;
          n++;
        }
      }
      this.radio.clear = n ? RADIO.clear : 4;
      const pts = n * 30;
      if (pts) this.points(pts);
      this.emit({ k: "cleared", n, pts });
    }
  }

  inReach(side) {
    return side * this.truck.x >= ROAD.reach;
  }

  // ---- other trucks ----

  // The other crews' trucks near this street, as things in the road in this
  // crew's frame (s along, x across, half width and length), for the
  // stand-in driver to steer round. None in a town of its own.
  rivals() {
    if (!this.town.shared) return [];
    const seg = this.seg;
    const f = forward(seg.heading);
    const frame = (x, z) => [(x - seg.origin.x) * f.x + (z - seg.origin.z) * f.z, (x - seg.origin.x) * -f.z + (z - seg.origin.z) * f.x];
    const out = [];
    for (const c of this.town.crews) {
      if (c === this || !c.seg) continue;
      const b = rigBox(c);
      const [s0, x0] = frame(b.x + b.f.x * b.hl, b.z + b.f.z * b.hl);
      const [s1, x1] = frame(b.x - b.f.x * b.hl, b.z - b.f.z * b.hl);
      const s = (s0 + s1) / 2;
      const x = (x0 + x1) / 2;
      if (Math.abs(x) > ROAD.half + 4 || s < -40 || s > seg.L + 40) continue;
      out.push({ id: -1 - c.team, kind: "truck", what: "truck", team: c.team, s, x, hw: b.hw + Math.abs(x1 - x0) / 2, hl: Math.abs(s1 - s0) / 2, speed: c.truck.speed, hit: false });
    }
    return out;
  }

  // Bumped by another crew's truck (the Match finds the bumps and shoves the
  // trucks apart). At fault (it ran into the other) is the usual small
  // knock; the truck that was run into just gets the jolt.
  bump(by, fault = true) {
    this.truck.crash = Math.max(this.truck.crash, fault ? 0.8 : 0.4);
    if (!fault) return void this.emit({ k: "crash", what: "truck", truck: by, pts: 0, hitBy: true });
    this.chain = 0;
    this.stats.crashes++;
    this.points(-75);
    this.emit({ k: "crash", what: "truck", truck: by, pts: -75 });
  }

  // ---- stepping ----

  step(dt, steer = 0) {
    if (this.done) return;
    steer = Math.round(clamp(steer, -1, 1) * 1e4) / 1e4;
    this.rec.steer.push(steer);
    this.t += dt;
    const tr = this.truck;
    const seg = this.seg;
    // A bigger trailer is slower and swings wider.
    const haul = { 14: 1.06, 20: 1, 30: 0.9 }[tr.trailer];

    let target = (SPEED[0] + (SPEED[1] - SPEED[0]) * Math.min(1, this.t / this.length)) * haul;
    if (seg.stage === "urban" && seg.kind !== "commute") target *= 0.95;
    // Ease off the harder the wheel is turned, so corners can be made.
    let want = clamp(steer, -1, 1);
    // Straight after an assisted turn the wheel is still turned; it counts
    // for nothing until the driver brings it back to the middle.
    if (this.steerLock) {
      this.lockT -= dt;
      if (Math.sign(want) !== this.steerLock || Math.abs(want) < 0.2 || this.lockT <= 0) this.steerLock = 0;
      else want = 0;
    }
    this.assistArm(want, dt);
    tr.steer = this.assist ? 0 : want;
    target *= 1 - 0.25 * Math.abs(tr.steer);
    if (this.assist) target = Math.min(target, this.assist.turn > 0 ? 10 : 13);
    // On a scripted opening the truck paces itself to reach the turn on time.
    const sc = this.script?.[0];
    if (sc && sc.at !== null && !this.assist?.path && Math.cos(tr.h - seg.heading) > 0.85) {
      const d = seg.L - (sc.turn > 0 ? 16 : 13) - tr.s;
      const left = sc.at - this.t;
      if (d > 0) target = left > 0.15 ? clamp(d / left, 8, 24) : 24;
    }
    // Whatever else holds the truck back is named, so the driver can be told.
    tr.slow = null;
    if (seg.hazard === "traffic" || seg.hazard === "closed") {
      target *= 0.8;
      tr.slow = seg.hazard === "traffic" ? "Traffic" : "Road works";
    }
    if ((seg.kind === "transfer" || seg.kind === "yard") && !seg.done && !this.script && tr.s > seg.L * 0.5 - 16) {
      target = 3.5;
      tr.slow = seg.kind === "transfer" ? "Dumping" : "Swapping trailers";
    }
    if (tr.crash > 0) {
      tr.crash -= dt;
      target *= 0.5;
      tr.slow = "Recovering from a hit";
    }
    const free = target;
    target = this.lightTick(dt, target);
    if (target < free) tr.slow = "Red light";
    // The driver has no brake pedal, so the truck keeps its own distance
    // from a vehicle ahead in its path: it slows to that vehicle's speed and
    // stops behind it when it stops. Steering round it is still allowed.
    for (const o of seg.obstacles) {
      if (o.kind !== "traffic" || o.hit) continue;
      const gap = o.s - o.hl - (tr.s + TRUCK.front);
      if (gap < -1 || gap > 34 || Math.abs(o.x - tr.x) > o.hw + TRUCK.halfW + 0.7) continue;
      const held = seg.light && (seg.light.state === "red" || seg.light.state === "far") && o.s >= seg.L - 17.5;
      const follow = (held ? 0 : o.v) + Math.max(0, gap - 3) * 1.1;
      if (follow < target) {
        target = follow;
        tr.slow = "Traffic ahead";
      }
    }
    if (tr.kerb) tr.slow = "Scraping the kerb";
    // On a valet run the truck waits at the kerb for the loader to come back.
    if (this.valetRun > 0) {
      this.valetRun = Math.max(0, this.valetRun - dt);
      target = 0;
      tr.slow = "Valet run";
      tr.cool = Math.max(tr.cool, this.valetRun);
      this.valetTick();
      if (!this.valetRun) {
        const got = this.valet.cans.filter((c) => c.got).length;
        const clean = got === VALET_CANS;
        if (clean) this.points(VALET_PTS.clean);
        this.emit({ k: "valetDone", got, clean, pts: clean ? VALET_PTS.clean : 0 });
        this.valet = null;
        // Valet + Trash Area Cleanup: round the back to the enclosure next.
        if (this.services.includes("valet_cleanup") && (this.dev || !this.jobsDone.has("cleanup"))) {
          this.jobsDone.add("cleanup");
          this.startJob("cleanup");
        }
      }
    }
    // On a service job the truck waits too, until it's done or time is up.
    if (this.job) {
      target = 0;
      tr.slow = JOBS[this.job.kind].title;
      tr.cool = Math.max(tr.cool, 0.5);
      this.jobTick(dt);
    }
    tr.speed += (target - tr.speed) * Math.min(1, dt * (target < tr.speed ? 5 : 2.2));
    if (!this.assistTick(dt)) this.drive(dt);
    this.locate();
    if (!this.script && this.seg.worth != null) this.prod[this.seg.worth ? "work" : "dead"] += dt;

    tr.cool = Math.max(0, tr.cool - dt);
    this.radio.light = Math.max(0, this.radio.light - dt);
    this.radio.clear = Math.max(0, this.radio.clear - dt);
    if (tr.grab) {
      if (!tr.grab.got) this.grabTick();
      tr.grab.t -= dt;
      if (tr.grab.t <= 0) tr.grab = null;
    }

    if (this.bots.arm) this.botArm();
    this.passBins();
    this.moveObstacles(dt);
    this.hitObstacles();
    this.stopTick();
    this.routeTick();
    this.roadTick();
    this.complaintsTick(dt);

    if (this.t >= this.length && !this.dev) {
      this.done = true;
      this.emit({ k: "end", score: this.finalScore });
    }
  }

  grabTick() {
    const tr = this.truck;
    const g = tr.grab;
    for (const b of this.seg.bins) {
      if (b.state !== "out" || b.side !== g.side) continue;
      const dz = b.s - tr.s;
      if (Math.abs(dz - GRAB_AT) > grabMeter(b).red) continue;
      if (!this.inReach(g.side)) {
        if (!g.warned) this.emit({ k: "noreach", side: g.side });
        g.warned = true;
        return;
      }
      if (tr.fill + this.volume(b) > this.capacity) {
        if (!g.warned) this.emit({ k: "full", need: this.volume(b) });
        g.warned = true;
        return;
      }
      // Grabbed early and held out until the pickup arrived is never clean.
      this.collect(b, g.held ? "red" : grabZone(b, dz + g.off));
      g.got = true;
      return;
    }
    g.held = true;
  }

  collect(b, zone = "yellow") {
    b.state = "got";
    const tr = this.truck;
    const yards = this.volume(b);
    tr.fill += yards;
    this.stats.yards += yards;
    // What is on the trailer, by look, for the cut scenes (shared/cargo.js).
    if (!IN_PLACE.has(b.kind)) tr.load.push(b.look);
    const chainPts = 10 * Math.min(this.chain, 10);
    const base = { id: b.id, kind: b.kind, item: b.item, look: b.look, yards };
    if (b.kind === "excluded") {
      this.points(-150);
      this.mood(-6);
      this.chain = 0;
      this.stats.excludedTaken++;
      this.emit({ k: "excluded", pts: -150, ...base });
      return;
    }
    if (b.kind === "callback") {
      this.mood(6);
      this.stats.callbacks++;
      const pts = Math.round(300 * GRAB_PAY[zone]);
      this.points(pts);
      this.emit({ k: "got", pts, callback: true, zone, ...base });
      return;
    }
    const pts =
      b.kind === "waste"
        ? 40 + Math.round(b.yards * 12)
        : b.kind === "recyclable"
          ? 55 + Math.round(b.yards * 12)
          : { trashout: 60, cardboard: 50, dumpster: 80, compactor: 80, ...SERVICE_PTS }[b.kind];
    if (b.level) {
      // Bags off an overflowing dumpster ride on the trailer (they take no
      // real room) until they are dropped into one with space.
      const lv = b.level;
      lv.moved = lv.role === "take" ? lv.bags : Math.min(lv.bags, tr.bags);
      tr.bags += lv.role === "take" ? lv.moved : -lv.moved;
      base.level = { role: lv.role, bags: lv.moved };
      if (lv.role === "drop" && !lv.moved) {
        // Nothing on the trailer to top it up with: no harm, no credit.
        this.emit({ k: "got", pts: 0, chain: this.chain, ...base });
        return;
      }
    }
    // One valet run a shift for each crew. In a shared town a crew that has
    // had its run takes another valet stop as plain pay, no hallway.
    if (b.kind === "valet" && !(this.town.shared && this.valetDone)) {
      this.valetRun = VALET_RUN;
      this.valetDone = !this.dev;
      // Once every crew has had its run, any other valet stops become plain
      // bags. (At most one valet stop stands on a street, so this is never this one.)
      const crews = this.town.crews;
      for (const c of crews) c.restocked ??= new Set();
      if (!this.town.shared || crews.every((c) => c.valetDone)) {
        for (const [key, e] of this.edges) {
          for (const o of e.bins) {
            if (o.id === b.id || o.kind !== "valet") continue;
            Object.assign(o, this.catalogItem("waste"), { kind: "waste" });
            for (const c of crews) c.restocked.add(key);
          }
        }
      }
      tr.cool = VALET_RUN;
      // Cans on both walls, never all on one.
      const cans = Array.from({ length: VALET_CANS }, () => ({ side: this.r2() < 0.5 ? -1 : 1, got: null }));
      if (cans.every((c) => c.side === cans[0].side)) cans[2].side = -cans[0].side;
      this.valet = { cans };
    }
    if (JOBS[b.kind] && (this.dev || !this.jobsDone.has(b.kind))) {
      this.jobsDone.add(b.kind);
      this.startJob(b.kind);
    }
    if (zone === "red") this.chain = 0;
    else this.chain++;
    const rush = this.rush?.key === this.seg.key;
    const paid = Math.round((pts + (zone === "red" ? 0 : chainPts)) * GRAB_PAY[zone]) * (rush ? 2 : 1);
    this.points(paid);
    this.stats.grabs[zone]++;
    const stat = { waste: "waste", recyclable: "recycled", trashout: "trashouts", cardboard: "cardboard", dumpster: "leveled", compactor: "pulled" }[b.kind];
    if (stat) this.stats[stat]++;
    const svc = (b.kind === "valet" && this.services.includes("valet_cleanup") ? "valet_cleanup" : null) ?? SERVICE_OF[b.kind]?.key;
    if (svc) this.stats.services[svc] = (this.stats.services[svc] ?? 0) + 1;
    if (b.item) this.stats.items[b.item] = (this.stats.items[b.item] ?? 0) + 1;
    this.emit({ k: "got", pts: paid, chain: this.chain, zone, rush, ...base });
  }

  // The CPU loader. With nobody on the loader's phone, picking up is the
  // driver's job: put the truck in a pickup's ring and the loader is out and
  // has it, there and then, whatever it is. A red-flagged item is taken too,
  // and costs what taking one costs, so the driver has to steer clear of
  // those. Nothing is skipped on a whim and nothing waits for the hands.
  botArm() {
    const tr = this.truck;
    if (this.job || this.valetRun > 0) return; // inside on a job: nobody at the kerb
    for (const b of this.seg.bins) {
      if (b.state !== "out" || !this.inBotRing(b)) continue;
      // No room: it stays out, and becomes a lead as the truck passes it.
      if (b.kind !== "excluded" && this.volume(b) > 0 && tr.fill + this.volume(b) > this.capacity) continue;
      tr.grab = { side: b.side, t: GRAB_SECONDS, got: true, warned: false, off: 0, held: false };
      tr.cool = GRAB_COOLDOWN;
      this.emit({ k: "grab", side: b.side });
      this.collect(b, "yellow");
      if (this.job || this.valetRun > 0) return; // that one started a job: the rest wait
    }
  }

  // Whether the truck is in a pickup's ring: its side over the ring's line
  // (in reach on that side) and some of its length alongside the circle.
  inBotRing(b) {
    const dz = b.s - this.truck.s;
    return this.inReach(b.side) && dz <= RING + TRUCK.front && dz >= -(RING + TRUCK.back);
  }

  passBins() {
    const tr = this.truck;
    for (const b of this.seg.bins) {
      if (b.state !== "out" || b.s > tr.s + GRAB_AT - grabMeter(b).red) continue;
      if (b.kind === "excluded") {
        b.state = "skipped";
        this.points(25);
        this.stats.excludedLogged++;
        this.emit({ k: "skipped", pts: 25, id: b.id, item: b.item });
        continue;
      }
      // No room on the trailer: the crew logs a bulk lead and a return trip
      // goes on the route, the way the field app's "Trailer Full" lead does.
      if (b.kind !== "callback" && this.volume(b) > 0 && tr.fill + this.volume(b) > this.capacity) {
        b.state = "lead";
        this.stats.leads++;
        this.points(10);
        if (!this.bots.service && this.callbacks < 3) this.callbacks++; // a return trip needs someone to promise it
        this.emit({ k: "lead", pts: 10, id: b.id, item: b.item ?? b.kind });
        continue;
      }
      b.state = "missed";
      this.chain = 0;
      this.stats.missed++;
      if (b.kind === "callback") {
        this.mood(-8);
        this.emit({ k: "missed", callback: true, id: b.id });
      } else {
        this.emit({ k: "missed", id: b.id });
        if (this.r() < this.service.missedOdds) this.queued.push({ at: this.t + 2 + this.r() * 2, kind: "missed", area: this.seg.name });
      }
    }
  }

  // A stoplight ends every commute leg. Its colour is a roll made as the truck
  // comes up to it; on red the truck brakes to the line and waits.
  lightTick(dt, target) {
    const seg = this.seg;
    const tr = this.truck;
    const light = seg.light;
    if (!light) return target;
    if (light.state === "far" && tr.s >= seg.L - STOP_LINE - 42) {
      const roll = this.r();
      light.state = roll < 0.4 ? "green" : roll < 0.62 ? "yellow" : "red";
      light.t = 3 + this.r() * 2.5;
      this.emit({ k: "light", state: light.state });
    } else if (light.state === "red" && light.at !== this.t) {
      light.at = this.t; // a light two crews share counts down once a step
      light.t -= dt;
      if (light.t <= 0) {
        light.state = "green";
        this.emit({ k: "light", state: "green", waited: true });
      }
    }
    if (light.state === "red" && tr.s < seg.L - ROAD.half - 3) {
      const d = seg.L - STOP_LINE - tr.s;
      return Math.min(target, d <= 0.3 ? 0 : Math.sqrt(18 * d));
    }
    return target;
  }

  moveObstacles(dt) {
    const tr = this.truck;
    for (const seg of this.segments) {
      const here = seg === this.seg;
      for (const o of seg.obstacles) {
        if (o.kind === "traffic") {
          // Traffic clears off once the light lets it, as long as it is ahead.
          const light = seg.light.state;
          if ((light === "green" || light === "yellow") && (!here || o.s > tr.s + 7)) o.v = 18;
          let s = o.s + o.v * dt;
          if (light === "red" || light === "far") s = Math.min(s, Math.max(o.s, seg.L - 17));
          // Never run into the back of the trailer.
          const sameLane = Math.abs(o.x - tr.x) < o.hw + TRUCK.halfW + 0.3;
          if (here && sameLane && o.s < tr.s) s = Math.min(s, tr.s - this.rig.back - o.hl - 1);
          o.s = Math.max(o.s, s);
        } else if (o.kind === "ped" && here && !o.hit) {
          // On a shared street, the first truck along this step moves them.
          if (this.town.shared) {
            if (o.stepped === this.t) continue;
            o.stepped = this.t;
          }
          const ahead = o.s - tr.s;
          if (o.state === "wait" && ahead < 52 && ahead > 8) o.state = "cross";
          if (o.state === "cross") {
            // Residents look before they step: nobody walks into the path of
            // a truck that is nearly on them, they wait for it to pass. Only
            // steering at someone already in the lane hits them.
            const nx = o.x - o.from * o.pace * dt;
            const gap = o.hw + TRUCK.halfW + 0.9;
            const close = ahead < 34 && ahead > -(this.rig.back + 2);
            if (o.warned || !(close && Math.abs(nx - tr.x) < gap && Math.abs(o.x - tr.x) >= gap)) o.x = nx;
            if (o.x * -o.from >= ROAD.half + 0.6) o.state = "over";
          }
        }
      }
    }
  }

  hitObstacles() {
    const tr = this.truck;
    const rig = this.rig;
    for (const o of this.seg.obstacles) {
      if (o.hit) continue;
      const ds = o.s - tr.s;
      if (ds < rig.front + o.hl && ds > -(rig.back + o.hl) && Math.abs(o.x - tr.x) < o.hw + rig.halfW) {
        o.hit = true;
        // Clipping something with the trailer still counts, and the driver
        // has to swing wide to keep the trailer clear.
        const trailer = ds < -TRUCK.back;
        const ped = o.kind === "ped";
        const big = ped || o.kind === "side" || o.kind === "traffic";
        tr.crash = ped ? 1.8 : big ? 1.4 : 0.8;
        this.chain = 0;
        this.stats.crashes++;
        const pts = ped ? -300 : big ? -150 : -75;
        this.points(pts);
        if (ped) this.mood(-12);
        this.emit({ k: "crash", what: o.what, trailer, ped, pts, id: o.id });
        if (this.r() < (ped ? 1 : big ? 0.7 : 0.35)) this.queued.push({ at: this.t + 1.5, kind: ped ? "ped" : "damage", area: this.seg.name });
      }
    }
  }

  stopTick() {
    const seg = this.seg;
    const tr = this.truck;
    if ((seg.kind !== "transfer" && seg.kind !== "yard") || seg.done || this.script || tr.s < seg.L * 0.5) return;
    seg.done = true;
    const yards = tr.fill;
    tr.fill = 0;
    tr.bags = 0;
    tr.load = [];
    this.stats.dumps++;
    if (seg.kind === "transfer") {
      // Arriving at the dump with the trailer nearly full is a route well planned.
      const full = yards >= this.capacity * 0.8;
      const pts = 100 + Math.round(15 * yards) + (full ? ROUTE_PTS.fullLoad : 0);
      this.points(pts);
      this.emit({ k: "dumped", pts, yards, full });
    } else {
      const pts = 40 + Math.round(10 * yards);
      this.points(pts);
      tr.trailer = seg.swap;
      this.emit({ k: "swap", pts, yards, trailer: seg.swap });
    }
  }

  routeTick() {
    const tr = this.truck;
    if (this.gps || this.script) return;
    const o = this.opts[this.choice].edge;
    if (!this.closureRolled && this.t - this.seg.t0 > 4) {
      this.closureRolled = true;
      if (this.r() < 0.2 && o.kind === "area" && o.hazard !== "closed" && !o.bins.some((b) => b.kind === "callback") && !this.contested(o.key)) {
        this.close(o);
        if (this.goal?.edge === o.key) this.goal = null; // nothing left there to go for
        // Rebuild that street as the driver will now find it.
        const was = this.nexts[this.choice];
        this.nexts[this.choice] = this.traverse(this.opts[this.choice], this.seg.to);
        this.segments[this.segments.indexOf(was)] = this.nexts[this.choice];
        this.emit({ k: "closure", i: this.choice, name: o.name, note: o.note });
        if (this.bots.dispatch) this.botPickAt = this.t + 1.5;
        else if (!this.goal && this.plan.length && !this.later(this.plan[0])) {
          this.goal = this.plan.shift();
          this.route();
        }
      }
    }
    if (this.bots.dispatch && this.t >= this.botPickAt) {
      this.botPickAt = Infinity;
      const fill = tr.fill / this.capacity;
      if (fill >= 0.65) return this.act("dispatch", { a: "goal", kind: "transfer" });
      if (this.goal) return; // already heading somewhere
      const left = (e) => e.bins.filter((b) => b.state === "out" && b.kind !== "excluded").length;
      const value = (e) =>
        e.kind === "transfer" ? fill * 14 : e.kind === "yard" ? fill * 6 : e.kind === "commute" || e.hazard === "closed" ? -10 : left(e) + (e.hazard === "traffic" ? -3 : 0) + (e.bins.some((b) => b.kind === "callback") ? 5 : 0) + this.r() * 3;
      let best = this.choice;
      this.opts.forEach((opt, i) => {
        if (opt && value(opt.edge) > value(this.opts[best].edge)) best = i;
      });
      this.act("dispatch", { a: "pick", i: best });
    }
  }

  // The hallway on a valet run: a can the loader has walked past without a
  // grab is left behind, and an auto loader takes each one as it gets there.
  valetTick() {
    // The moment the loader is in at the door, the hallway is theirs.
    if (!this.valet.started && VALET_RUN - this.valetRun >= VALET_IN) {
      this.valet.started = true;
      this.emit({ k: "valetStart" });
    }
    const at = valetCan(VALET_RUN - this.valetRun);
    const upTo = at ? at.i : VALET_RUN - this.valetRun > VALET_RUN / 2 ? VALET_CANS : 0;
    this.valet.cans.forEach((can, i) => {
      if (can.got !== null) return;
      if (i < upTo) {
        can.got = false;
        this.emit({ k: "valetCan", i, got: false, pts: 0 });
      } else if (this.jobsBy === "cpu" && at?.i === i && at.k > 0.55) {
        can.got = true;
        this.points(VALET_PTS.can);
        this.emit({ k: "valetCan", i, got: true, pts: VALET_PTS.can });
      }
    });
  }

  // A service job: the loader works it on their phone (jobInput), or the
  // auto loader does, one thing after another. It ends when everything is
  // cleared (after a moment to see it) or when time runs out.
  // Start a mini-game now (a stop for one, or dev mode asking for it).
  startJob(kind, seed = Math.floor(this.r2() * 1e9)) {
    if (!JOBS[kind]) return;
    this.job = { kind, t: 0, seed, got: 0, aim: null, end: null, miss: 0 };
    this.emit({ k: "jobStart", kind });
  }

  // Dev mode: a valet run now, without a stop for one.
  startValet() {
    this.valetRun = VALET_RUN;
    this.truck.cool = VALET_RUN;
    const cans = Array.from({ length: VALET_CANS }, () => ({ side: this.r2() < 0.5 ? -1 : 1, got: null }));
    if (cans.every((c) => c.side === cans[0].side)) cans[2].side = -cans[0].side;
    this.valet = { cans };
  }

  // Finish the job in hand as it stands.
  endJob() {
    const j = this.job;
    if (!j) return;
    const spec = JOBS[j.kind];
    const got = bits(j.got);
    this.emit({ k: "jobDone", kind: j.kind, got, of: spec.n, clean: got === spec.n });
    this.job = null;
  }

  jobTick(dt) {
    const j = this.job;
    const spec = JOBS[j.kind];
    j.t += dt;
    if (this.jobsBy === "cpu" && !this.dev && j.end === null && j.t > spec.intro) {
      const every = (spec.run - spec.intro - 2) / spec.n;
      const want = Math.min(spec.n, Math.floor((j.t - spec.intro) / every));
      for (let i = 0; i < want; i++) if (!(j.got & (1 << i))) this.jobInput({ got: j.got | (1 << i) });
    }
    // The clock is a hard stop, dev mode included.
    if ((j.end !== null && j.t >= j.end + JOB_END) || j.t >= spec.run) this.endJob();
  }

  // From the loader's phone: what they have cleared (bits), and where they
  // are working (aim, in the job's own floor coordinates).
  jobInput(m) {
    const j = this.job;
    const spec = JOBS[j.kind];
    if (j.end !== null || j.t < spec.intro - 0.2) return;
    // A wrong move (the game decides what that is) costs a little.
    if (m.miss === 1 && j.t >= spec.intro) {
      j.miss++;
      this.points(-JOB_MISS);
      this.emit({ k: "jobMiss", kind: j.kind, pts: -JOB_MISS });
    }
    // aim: [x, z] or [x, z, turn], in the game's own floor coordinates.
    if (Array.isArray(m.aim) && m.aim.length >= 2 && m.aim.length <= 3 && m.aim.every(Number.isFinite)) j.aim = m.aim.map((v) => Math.round(clamp(v, -20, 20) * 100) / 100);
    else if (m.aim === null) j.aim = null;
    const all = (1 << spec.n) - 1;
    const fresh = (Number(m.got) | 0) & all & ~j.got;
    if (!fresh) return;
    j.got |= fresh;
    const n = bits(fresh);
    this.points(n * spec.pts);
    this.emit({ k: "jobGot", kind: j.kind, n, pts: n * spec.pts, left: spec.n - bits(j.got) });
    if (j.got === all) {
      j.end = j.t;
      this.points(spec.clean);
      this.emit({ k: "jobClean", kind: j.kind, pts: spec.clean });
    }
  }

  // The road layer the dispatcher plans around: rush orders that pay double
  // for a short while, and roadworks that close a street and reopen it later.
  roadTick() {
    if (this.script) return;
    // A rush order at a property the crew has left is out of reach: it lapses.
    if (this.rush && !this.rush.made && this.edges.get(this.rush.key).stage !== this.want) this.rush.until = this.t;
    if (this.rush && this.t >= this.rush.until) {
      if (!this.rush.made) {
        this.prod.lapsed++;
        this.emit({ k: "rushover", name: this.edges.get(this.rush.key).name });
      }
      this.rush = null;
    }
    // Roadworks are the town's; in a shared town the Match runs them.
    const solo = !this.town.shared;
    const busy = solo ? this.town.reopen([this], this.t) : new Set(this.segments.map((sg) => sg.key));
    if (this.gps || this.timeLeft < 30) return;
    const todo = (e) => e.bins.filter((b) => b.kind !== "excluded" && b.state !== "got").length;
    const pool = (ok) => [...this.edges.values()].filter((e) => e.kind === "area" && e.stage === this.want && e.hazard !== "closed" && !busy.has(e.key) && ok(e));
    const draw = (list) => list[Math.floor(this.r2() * list.length)];
    if (!this.rush && this.t >= this.nextRush) {
      this.nextRush = this.t + 34 + this.r2() * 14;
      // Somewhere the truck can still make: up to three streets away, with
      // time on the clock for each of them and for the rest of this one.
      const far = (e) => this.pathTo({ edge: e.key })?.via.length ?? 99;
      const e = draw(pool((e) => todo(e) >= 2 && far(e) <= 3));
      if (e) {
        const secs = Math.round(RUSH_SECONDS + 13 * (far(e) - 1));
        this.rush = { key: e.key, until: this.t + secs, made: false };
        this.emit({ k: "rush", name: e.name, key: e.key, secs });
      }
    }
    if (solo) this.town.roadworks([this], this.t, busy);
  }

  // ---- customer service ----

  complain(kind, area = this.seg.name) {
    const svc = this.service;
    if (this.complaints.length >= svc.max) return;
    const tpl = this.pick(COMPLAINTS[kind].filter((c) => !c.svc || this.services.includes(c.svc) || (c.svc === "valet" && this.services.includes("valet_cleanup"))));
    // One phone doing two jobs gets two clear choices instead of three.
    const opts = tpl.replies.filter((o) => !this.merged || o.q !== "ok");
    for (let i = opts.length - 1; i > 0; i--) {
      const j = Math.floor(this.r() * (i + 1));
      [opts[i], opts[j]] = [opts[j], opts[i]];
    }
    const c = {
      id: this.town.ids++,
      kind,
      who: this.pick(RESIDENTS),
      text: tpl.text.replace("{area}", area),
      opts,
      ttl: svc.seconds,
      max: svc.seconds,
      botAt: this.t + 6 + this.r() * 4,
    };
    this.complaints.push(c);
    this.emit({ k: "complaint", id: c.id, kind });
  }

  reply(id, i) {
    const idx = this.complaints.findIndex((c) => c.id === id);
    if (idx < 0) return;
    const c = this.complaints[idx];
    const o = c.opts[i];
    if (!o) return;
    this.complaints.splice(idx, 1);
    const [pts, mood] = { best: [150, 8], ok: [50, 2], bad: [-50, -8] }[o.q];
    this.points(pts);
    this.mood(mood);
    if (o.q === "bad") this.stats.lost++;
    else this.stats.solved++;
    // A return pickup is a promise a person made to a resident. With an auto
    // crewmate on customer service nobody made one, so none is added.
    const promised = !!o.callback && !this.bots.service;
    if (promised) this.callbacks++;
    this.emit({ k: "reply", id, q: o.q, pts, callback: promised });
  }

  complaintsTick(dt) {
    for (const c of [...this.complaints]) {
      c.ttl -= dt;
      if (c.ttl <= 0) {
        this.complaints.splice(this.complaints.indexOf(c), 1);
        this.points(-100);
        this.mood(-10);
        this.stats.lost++;
        this.emit({ k: "expired", id: c.id, pts: -100 });
      } else if (this.bots.service && this.t >= c.botAt) {
        const want = this.r() < 0.35 || this.merged ? "best" : "ok";
        this.reply(c.id, c.opts.findIndex((o) => o.q === want));
      }
    }
    for (const q of [...this.queued]) {
      if (this.t < q.at) continue;
      this.queued.splice(this.queued.indexOf(q), 1);
      this.complain(q.kind, q.area);
    }
    if (this.t >= this.nextAmbient) {
      const [lo, hi] = this.service.ambient;
      this.nextAmbient = this.t + lo + this.r() * (hi - lo);
      this.complain("ambient");
    }
  }

  // ---- what the phones see ----

  // The truck on the map: grid position in metres (east, north) and heading.
  where() {
    const seg = this.seg;
    const f = forward(seg.heading);
    return { x: Math.round(this.truck.wx), y: Math.round(-this.truck.wz), dir: seg.dir, h: Math.round(this.truck.h * 100) / 100 || 0 }; // (|| 0: never -0, which JSON cannot carry)
  }

  // Every street for the map: [key, kind, pickups left, closed, has a return
  // pickup]. Kinds: g/l/u for the properties, c commute, t transfer, y yard.
  mapView() {
    const plan = this.routePlan();
    const closing = new Map(this.works.map((w) => [w.key, Math.max(1, Math.ceil(w.until - this.t))]));
    return {
      cols: COLS.map((c) => c.x),
      rows: ROWS,
      block: BLOCK,
      goal: this.goal?.edge ?? null,
      goalKind: this.goal?.kind ?? null,
      want: this.want[0], // the property being planned, as its streets are marked in edges
      // The planned route: every street on it in order, then each stop.
      path: [this.seg.key, ...plan.keys],
      stops: plan.stops.filter((st) => st.kind !== "district").map((st) => st.key),
      rush: this.rush && [this.rush.key, Math.ceil(this.rush.until - this.t)],
      // The light at the junction ahead, where there is one.
      light: this.seg.light ? [this.seg.to.c, this.seg.to.r, this.seg.light.state] : null,
      // [key, kind, pickups left, closed, has a return pickup, traffic,
      // seconds until it reopens (0 when it is closed for good)]
      edges: [...this.edges.values()].map((e) => [
        e.key,
        e.kind === "area" ? e.stage[0] : e.kind[0],
        e.bins.filter((b) => b.kind !== "excluded" && b.state !== "got").length,
        e.hazard === "closed" ? 1 : 0,
        e.bins.some((b) => b.kind === "callback" && b.state !== "got") ? 1 : 0,
        e.hazard === "traffic" ? 1 : 0,
        closing.get(e.key) ?? 0,
      ]),
    };
  }

  view() {
    const tr = this.truck;
    const plan = this.routePlan();
    const ahead = this.seg.bins
      .filter((b) => b.state === "out" && b.s - tr.s > -5 && b.s - tr.s < 60)
      .map((b) => [b.id, b.side, Math.round((b.s - tr.s) * 10) / 10, b.kind, this.volume(b), b.look, b.level ? (b.level.role === "take" ? b.level.bags : -b.level.bags) : 0, Object.values(grabMeter(b)).slice(1)]);
    return {
      time: Math.ceil(this.timeLeft),
      score: this.score,
      sat: Math.round(this.sat),
      fill: Math.round(tr.fill * 10) / 10,
      cap: this.capacity,
      stage: this.stage,
      area: this.seg.name,
      commute: this.seg.kind === "commute",
      light: this.seg.light?.state ?? null,
      clock: Math.round(clockAt(this.dayT) * 60),
      merged: this.merged,
      team: this.team,
      // Who plays the mini-games and valet hallway: "arm", "driver" or "cpu".
      jobsBy: this.jobsBy,
      // In a shared town, how the other teams are doing.
      ...(this.town.shared && { rivals: this.town.crews.filter((c) => c !== this).map((c) => ({ team: c.team, score: c.score })) }),
      dispatch: {
        opts: this.opts.map(
          (o) =>
            o && {
              name: o.edge.name,
              turn: o.turn,
              kind: o.edge.kind,
              stage: o.edge.stage,
              swap: o.edge.kind === "yard" ? this.swapSize : null,
              hazard: o.edge.hazard,
              note: o.edge.note,
              bins: o.edge.bins.filter((b) => b.kind !== "excluded" && b.state !== "got").length,
              recyclables: o.edge.bins.filter((b) => b.kind === "recyclable" && b.state !== "got").length,
              yards: o.edge.bins.reduce((n, b) => n + (b.state === "got" ? 0 : this.volume(b)), 0),
              callback: o.edge.bins.some((b) => b.kind === "callback" && b.state !== "got"),
            },
        ),
        goal: this.goal && (this.goal.edge ? this.edges.get(this.goal.edge).name : this.goal.kind === "transfer" ? "Transfer Station" : this.goal.kind === "yard" ? "Equipment Yard" : null),
        choice: this.choice,
        gps: this.gps,
        locked: this.locked,
        taken: this.taken,
        toLock: Math.max(0, Math.round(this.seg.L - tr.s)),
        toTurn: Math.max(0, Math.round(this.seg.L - tr.s)),
        callbacks: this.callbacks,
        plan: plan.stops,
        // A person dispatching plans on the opening run and on the way to each
        // property: the seconds left of it, and the route against par so far.
        planning: this.planning ? Math.max(1, Math.ceil(this.script ? (this.script.at(-1).at ?? this.t + 20) + 3 - this.t : this.eta)) : 0,
        par: this.bots.dispatch ? null : this.planScore(),
        want: this.want,
        productivity: this.productivity,
        planMax: PLAN_MAX,
        rush: this.rush && { name: this.edges.get(this.rush.key).name, secs: Math.ceil(this.rush.until - this.t), made: this.rush.made },
        works: this.works.map((w) => ({ name: this.edges.get(w.key).name, secs: Math.ceil(w.until - this.t) })),
        radio: Math.ceil(this.radio.light),
        canLight: !!this.seg.light && this.seg.light.state !== "green",
      },
      at: this.where(),
      arm: {
        bins: ahead,
        speed: Math.round(tr.speed * 10) / 10,
        reach: [this.inReach(-1), this.inReach(1)],
        x: Math.round((tr.x / ROAD.maxX) * 100) / 100,
        grab: tr.grab ? tr.grab.side : 0,
        cool: tr.cool > 0,
        full: tr.fill >= this.capacity - 0.5,
        valet: Math.round(this.valetRun * 10) / 10, // seconds left of a valet run
        // The hallway's cans: which wall each is on, and 1 taken, -1 left behind, 0 still to come.
        cans: this.valet ? this.valet.cans.map((c) => [c.side, c.got === null ? 0 : c.got ? 1 : -1]) : null,
        // A service job under way: its kind, layout seed, seconds in, what's cleared, where the loader is working.
        // While a cut scene shows the truck: its trailer and what's in it
        // (the leveling bags riding on it last).
        cargo: this.valetRun > 0 || this.job ? [...tr.load, ...Array(Math.max(0, tr.bags)).fill("bag")] : null,
        trailer: tr.trailer,
        job: this.job ? { k: this.job.kind, s: this.job.seed, t: Math.round(this.job.t * 100) / 100, got: this.job.got, aim: this.job.aim, end: this.job.end, miss: this.job.miss } : null,
      },
      service: {
        radio: Math.ceil(this.radio.clear),
        ahead: this.seg.obstacles.filter((o) => !o.hit && o.s - tr.s > 4 && o.s - tr.s < RADIO.reach && ((o.kind === "ped" && o.state !== "over") || (o.kind === "traffic" && o.v < 18))).length,
        complaints: this.complaints.map((c) => ({
          id: c.id,
          who: c.who,
          text: c.text,
          ttl: Math.round(c.ttl * 10) / 10,
          max: c.max,
          opts: c.opts.map((o) => o.text),
        })),
      },
    };
  }
}
