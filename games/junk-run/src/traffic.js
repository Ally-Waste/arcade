// Traffic: cars, Muni buses and the cable cars, as a pure step over plain state (node tests drive it; the meshes
// are traffic-view.js). Cars and buses keep to lanes on the district's street centrelines, turn at junctions, stop
// for every red light, follow whatever is ahead in their path (Intelligent Driver Model) and keep a lookout for the
// truck, so whatever happens at a junction is the truck's doing (safety.js judges it). Cable cars run up and down
// the real lines on California and Powell St on the painted tracks, at the cable's speed, and dwell at crossings.
// Vehicles live around the truck: one that falls far behind is moved out of sight ahead of it.
//
// Bumping one is soft: the truck stops short as if against a wall and loses its speed, and the contact is returned
// for the examiner (a collision on the road test); the vehicle only stops, nudged a few centimetres, and its driver
// honks. Drivers who have to brake hard for the truck honk too. Nothing is ever knocked flying.
//
// Frame: x east, z south, metres; heading h points along (sin h, cos h); right of travel is (-cos h, sin h).

import { createBlockLookup } from "./streets.js";

const ALLEY = 32;
const LANE = 3.4; // m, the widest a lane gets
// Signal timing, s. A junction's two groups of approaches share an 18 s cycle, each with AMBER after its green.
// Most junctions split it evenly; a junction on a timed street (timeLights) gives that street MAJOR s of green and
// the cross street what is left, short, so a red is a beat, not a wait.
export const AMBER = 2;
export const SIGNAL_CYCLE = 18;
export const GREEN = SIGNAL_CYCLE / 2 - AMBER;
export const MAJOR = 10;
const CABLE_SPEED = 4.2; // m/s, the cable's 9.5 mph
const CABLE_TRACK = 1.6; // m either side of the centreline, as the painted tracks (furniture.js trackStrips)
const CABLE_LINES = ["POWELL ST", "CALIFORNIA ST"];

// Body sizes from the ported models (sf/vehicle-models.js): half length, half width, mass in tonnes.
export const KINDS = {
  sedan: { half: 2.3, halfWidth: 0.95, mass: 1.6, v0: [11, 15] },
  suv: { half: 2.35, halfWidth: 1.0, mass: 2.2, v0: [10, 14] },
  van: { half: 2.35, halfWidth: 1.0, mass: 2.4, v0: [9.5, 12.5] },
  robotaxi: { half: 2.3, halfWidth: 0.95, mass: 1.8, v0: [10, 12] },
  bus: { half: 5.85, halfWidth: 1.32, mass: 13, v0: [8, 10] },
  cable: { half: 4.3, halfWidth: 1.25, mass: Infinity, v0: [CABLE_SPEED, CABLE_SPEED] },
};
const DRIVER = { a: 2.2, b: 3, T: 1.1, s0: 2.2, maxBrake: 9 };
// The truck's mass in collisions is arcade heft, more than a real box truck's, so it ploughs through cars and keeps
// most of its speed; a bus is still a wall of a thing and a cable car an actual wall.
const TRUCK = { half: 3.7, halfWidth: 1.25, mass: 9, circles: [2.45, 0, -2.45], radius: 1.25 };
const KNOCK_MAX = 16; // m/s: the fastest a struck car is sent sliding
const KNOCK_FRICTION = 2.6; // per second: how fast a knocked car's slide dies
const SPIN_MAX = 5; // rad/s

// m: the KEEP CLEAR box across the street in front of the transfer station's driveway.
export const STATION_KEEP_CLEAR = 15;

export const TRAFFIC = {
  cars: [24, 34], // live cars at the start of a run and after `thicken` seconds: busy, but seldom jammed
  buses: 3,
  thicken: 180,
  near: 60, // m: moved vehicles reappear between near and far from the truck, out of sight
  far: 210, // m: past this and out of view, a vehicle is moved
  restitution: 0.3,
};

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

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// A polyline with its running length, and the point and direction at a distance along it, offset to the right.
function path(pts) {
  const cum = new Float32Array(pts.length / 2);
  for (let k = 1; k < cum.length; k++) cum[k] = cum[k - 1] + Math.hypot(pts[2 * k] - pts[2 * k - 2], pts[2 * k + 1] - pts[2 * k - 1]);
  return { pts, cum, len: cum[cum.length - 1] };
}
export function pointOn(p, s, offset, out) {
  const n = p.cum.length;
  let k = 1;
  while (k < n - 1 && p.cum[k] < s) k++;
  const ax = p.pts[2 * k - 2], az = p.pts[2 * k - 1];
  const ex = p.pts[2 * k] - ax, ez = p.pts[2 * k + 1] - az;
  const L = Math.hypot(ex, ez) || 1e-6;
  const t = (s - p.cum[k - 1]) / L;
  const ux = ex / L, uz = ez / L;
  out.x = ax + ex * t - uz * offset;
  out.z = az + ez * t + ux * offset;
  out.heading = Math.atan2(ux, uz);
  return out;
}

// The lane graph. Every street link becomes one directed edge per way it runs, each with its lanes as offsets to
// the right of the centreline. A two-way street keeps its lanes right of the double yellow; a one-way street
// centres them, because Market St's two carriageways each carry the whole street's width.
// keepOut(x, z): ground no lane may cross (the transfer station's yard), dropped as a building's is.
export function buildLanes(district, { signalNodes = new Set(), keepOut = null } = {}) {
  const { nodes, links } = district.roads;
  // Some links in the data run through buildings (private ways, passages): a lane that does is dropped, and an
  // edge left without lanes carries no traffic.
  const building = createBlockLookup(district.buildings);
  const o = { x: 0, z: 0 };
  const clear = (p, offset) => {
    for (let s = 0; s <= p.len; s += 6) if (building(pointOn(p, Math.min(s, p.len), offset, o).x, o.z)) return false;
    if (keepOut) for (let s = 0; s <= p.len; s += 2) if (keepOut(pointOn(p, Math.min(s, p.len), offset, o).x, o.z)) return false;
    return true;
  };
  const names = district.names;
  const out = Array.from({ length: nodes.length / 2 }, () => []);
  const into = Array.from({ length: nodes.length / 2 }, () => []);
  const edges = [];
  links.forEach((l, li) => {
    const alley = (l.flags & ALLEY) !== 0;
    for (const way of [1, -1]) {
      if (l.oneway === -way) continue;
      const pts = way === 1 ? l.pts : reversed(l.pts);
      const p = path(pts);
      if (p.len < 3) continue;
      const two = l.oneway === 0;
      const room = two ? l.width / 2 : l.width;
      const n = alley ? 1 : Math.max(1, Math.min(two ? 2 : 3, Math.floor(room / 3.1)));
      const w = Math.min(LANE, room / n);
      const lanes = Array.from({ length: n }, (_, i) => (two ? (alley ? Math.min(1.3, l.width / 4) : (i + 0.5) * w) : (i - (n - 1) / 2) * w)).filter((off) => clear(p, off));
      if (!lanes.length) continue;
      const e = { id: edges.length, link: li, from: way === 1 ? l.a : l.b, to: way === 1 ? l.b : l.a, ...p, lanes, alley, width: l.width, name: names[l.name] };
      edges.push(e);
      out[e.from].push(e);
      into[e.to].push(e);
    }
  });
  for (const e of edges) {
    const end = e.cum.length - 1;
    e.arrive = Math.atan2(e.pts[2 * end] - e.pts[2 * end - 2], e.pts[2 * end + 1] - e.pts[2 * end - 1]);
    e.leave = Math.atan2(e.pts[2] - e.pts[0], e.pts[3] - e.pts[1]);
  }
  for (const e of edges) {
    const crossing = out[e.to].filter((o) => o.link !== e.link);
    // The district is cut from the city at its box, so some streets just end; traffic keeps off them.
    e.deadEnd = crossing.length === 0;
    // The stop line: back from the junction by half the widest street crossing it.
    e.setback = crossing.length > 1 ? Math.min(e.len * 0.4, Math.max(...crossing.map((o) => o.width)) / 2 + 1.5) : 0;
    e.signal = signalNodes.has(e.to) && crossing.length > 1;
    // Which of the junction's two groups of approaches this one belongs to, by its direction against the first.
    const ref = into[e.to][0].arrive;
    e.group = Math.round(Math.abs(wrap(e.arrive - ref)) / (Math.PI / 2)) % 2;
    // Its light's timing: where in the cycle its green starts, for how long, and the junction's offset.
    e.start = e.group * (GREEN + AMBER);
    e.green = GREEN;
    e.offset = (e.to * 7.31) % SIGNAL_CYCLE;
  }
  return { edges, out, into, nodes };
}

function reversed(pts) {
  const r = new Float32Array(pts.length);
  for (let k = 0; k < pts.length; k += 2) {
    r[k] = pts[pts.length - 2 - k];
    r[k + 1] = pts[pts.length - 1 - k];
  }
  return r;
}

// The red or green a vehicle on edge e sees at time t; each junction runs its cycle from its own offset.
export function signalAt(e, t) {
  if (!e.signal) return "none";
  const into = (((t + e.offset - e.start) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
  return into < e.green ? "green" : into < e.green + AMBER ? "amber" : "red";
}

// Times the lights along a route as a green wave, the way a city times an arterial: each junction in `along` gives
// the approach the route arrives by a long green that starts `lead` s before a driver keeping pace would get there.
// along: [{ edge, at }], the route's approaches into signalled junctions and the clock (s) at which a driver keeping
// pace arrives. A junction the route passes twice keeps its first timing.
export function timeLights(net, along, lead = 2.5) {
  const done = new Set();
  for (const { edge, at } of along) {
    if (!edge.signal || done.has(edge.to)) continue;
    done.add(edge.to);
    const offset = (((lead - at) % SIGNAL_CYCLE) + SIGNAL_CYCLE) % SIGNAL_CYCLE;
    for (const e of net.into[edge.to]) {
      const major = e.group === edge.group;
      e.start = major ? 0 : MAJOR + AMBER;
      e.green = major ? MAJOR : SIGNAL_CYCLE - MAJOR - 2 * AMBER;
      e.offset = offset;
    }
  }
}

// A cable line: the street's links chained end to end, and a track either side of the centreline.
function cableLines(district) {
  const { links } = district.roads;
  const lines = [];
  for (const name of CABLE_LINES) {
    const id = district.names.indexOf(name);
    const mine = links.filter((l) => l.name === id);
    if (!mine.length) continue;
    const degree = new Map();
    for (const l of mine) for (const n of [l.a, l.b]) degree.set(n, (degree.get(n) ?? 0) + 1);
    let at = [...degree].find(([, d]) => d === 1)?.[0] ?? mine[0].a;
    const left = new Set(mine);
    const pts = [];
    while (left.size) {
      const l = [...left].find((k) => k.a === at || k.b === at);
      if (!l) break;
      left.delete(l);
      const p = l.a === at ? l.pts : reversed(l.pts);
      for (let k = pts.length ? 2 : 0; k < p.length; k++) pts.push(p[k]);
      at = l.a === at ? l.b : l.a;
    }
    const centre = path(Float32Array.from(pts));
    // Each track as its own polyline, offset to the right of the way it runs.
    const track = (dir) => {
      const src = dir === 1 ? centre.pts : reversed(centre.pts);
      const q = path(src);
      const o = { x: 0, z: 0 };
      const off = [];
      for (let s = 0; s <= q.len; s += 4) {
        pointOn(q, s, CABLE_TRACK, o);
        off.push(o.x, o.z);
      }
      pointOn(q, q.len, CABLE_TRACK, o);
      off.push(o.x, o.z);
      return path(Float32Array.from(off));
    };
    lines.push({ name, tracks: [track(1), track(-1)] });
  }
  return lines;
}

// heightAt(x, z) for the vehicles' y; signalNodes: district node indices with signals.
// keepOut: ground no lane crosses (buildLanes). keepClear: [{ x, z, r }], boxes a car may drive through but never
// stop in, like a junction's KEEP CLEAR (the station's driveway): a car whose stop would fall in one waits short of it.
export function createTraffic(district, { heightAt = () => 0, signalNodes, seed = 7, rules = TRAFFIC, keepOut = null, keepClear = [] } = {}) {
  const rng = mulberry32(seed);
  const net = buildLanes(district, { signalNodes, keepOut });
  // Each edge's stretch inside a keep-clear box, as [from, to] metres along it.
  const at = { x: 0, z: 0 };
  for (const e of net.edges) {
    for (const box of keepClear) {
      let from = Infinity, to = -Infinity;
      for (let s = 0; s <= e.len; s += 1) {
        pointOn(e, s, 0, at);
        if (Math.hypot(at.x - box.x, at.z - box.z) < box.r) (from = Math.min(from, s)), (to = Math.max(to, s));
      }
      if (to >= from) (e.keepClear ??= []).push([from, to]);
    }
  }
  const lines = cableLines(district);
  const roadEdges = net.edges.filter((e) => !e.alley);
  const busEdges = roadEdges.filter((e) => e.width >= 11);
  const vehicles = [];
  const scratch = { x: 0, z: 0, heading: 0 };
  let time = 0;
  let nextId = 1;

  const make = (kind, extra = {}) => {
    const k = KINDS[kind];
    const v = {
      id: nextId++, kind, half: k.half, halfWidth: k.halfWidth, mass: k.mass,
      v0: k.v0[0] + rng() * (k.v0[1] - k.v0[0]),
      notice: 22 + rng() * 18, // m: how far ahead this driver sees the truck
      runsReds: false,
      live: false, edge: null, lane: 0, offset: 0, s: 0, v: 0, acc: 0, next: null,
      x: 0, z: 0, y: 0, heading: 0, carryX: 0, carryZ: 0,
      offX: 0, offZ: 0, yaw: 0, recover: 0, kx: 0, kz: 0, spin: 0, honked: -Infinity,
      blocked: 0, ghost: 0, why: null, brake: 0, paint: Math.floor(rng() * 1000),
      ...extra,
    };
    vehicles.push(v);
    return v;
  };
  const carKinds = ["sedan", "sedan", "sedan", "suv", "suv", "van", "robotaxi"];
  for (let i = 0; i < rules.cars[1]; i++) make(carKinds[i % carKinds.length]);
  for (let i = 0; i < rules.buses; i++) make("bus");
  // Cable cars: two a track on each line, spread along it.
  for (const line of lines)
    line.tracks.forEach((track, dir) => {
      for (let k = 0; k < 2; k++) {
        const c = make("cable", { line, dir, track, live: true, dwell: 0, s: track.len * (0.15 + 0.5 * k + 0.1 * dir) });
        c.v = CABLE_SPEED;
        placeCable(c);
      }
    });

  function placeCable(c) {
    pointOn(c.track, c.s, 0, scratch);
    c.x = scratch.x;
    c.z = scratch.z;
    c.heading = scratch.heading;
    c.y = heightAt(c.x, c.z);
  }

  // The lane a vehicle takes onto edge e: right turns to the outer lane, left to the inner, straight keeps its own.
  const laneFor = (v, e, turn) => (turn > 0.5 ? e.lanes.length - 1 : turn < -0.5 ? 0 : Math.min(v.lane, e.lanes.length - 1));
  function chooseNext(v) {
    const e = v.edge;
    let options = net.out[e.to].filter((o) => o.link !== e.link && !o.deadEnd && (v.kind !== "bus" || o.width >= 11) && (!o.alley || rng() < 0.3));
    if (!options.length) options = net.out[e.to].filter((o) => o.link !== e.link);
    if (!options.length) options = net.out[e.to];
    if (!options.length) return null;
    // Straight on is likelier than a turn.
    const weight = options.map((o) => (Math.abs(wrap(o.leave - e.arrive)) < 0.4 ? 3 : 1));
    let r = rng() * weight.reduce((a, b) => a + b, 0);
    for (let i = 0; i < options.length; i++) if ((r -= weight[i]) <= 0) return options[i];
    return options[options.length - 1];
  }

  function place(v, e, lane, s) {
    v.edge = e;
    v.lane = lane;
    v.offset = e.lanes[lane];
    v.s = s;
    v.next = chooseNext(v);
    v.carryX = v.carryZ = 0;
    v.offX = v.offZ = v.yaw = 0;
    v.kx = v.kz = v.spin = 0;
    v.recover = 0;
    v.blocked = v.ghost = 0;
    v.runRed = v.runsReds && rng() < 0.6;
    pointOn(e, s, v.offset, scratch);
    v.x = scratch.x;
    v.z = scratch.z;
    v.heading = scratch.heading;
    v.y = heightAt(v.x, v.z);
    v.v = v.v0 * (0.5 + 0.5 * rng());
    v.live = true;
  }

  // A spot on a lane between near and far from the focus, out of the camera's sight when a view is given, with
  // room around it.
  function spawn(v, focus, near, far, view) {
    const pool = v.kind === "bus" ? busEdges : rng() < 0.92 ? roadEdges : net.edges;
    for (let tries = 0; tries < 60; tries++) {
      const e = pool[Math.floor(rng() * pool.length)];
      const s = rng() * e.len;
      pointOn(e, s, 0, scratch);
      const d = Math.hypot(scratch.x - focus.x, scratch.z - focus.z);
      if (d < near || d > far) continue;
      if (view && view(scratch.x, scratch.z)) continue;
      const lane = Math.floor(rng() * e.lanes.length);
      pointOn(e, s, e.lanes[lane], scratch);
      const x = scratch.x, z = scratch.z;
      if (vehicles.some((o) => o.live && o !== v && Math.hypot(o.x - x, o.z - z) < o.half + v.half + 6)) continue;
      place(v, e, lane, s);
      return true;
    }
    return false;
  }

  // Spatial bins over the vehicles, rebuilt every step.
  const CELL = 24;
  const grid = new Map();
  const key = (gx, gz) => gx * 4096 + gz;
  function bin() {
    grid.clear();
    for (const v of vehicles) {
      if (!v.live) continue;
      const k = key(Math.floor(v.x / CELL), Math.floor(v.z / CELL));
      let list = grid.get(k);
      if (!list) grid.set(k, (list = []));
      list.push(v);
    }
  }
  function near(x, z, r, fn) {
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++)
      for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++) for (const o of grid.get(key(gx, gz)) ?? []) fn(o);
  }

  // What is ahead of v in its path: the nearest gap (m, bumper to bumper) and the speed of whatever is there.
  const ahead = { gap: Infinity, speed: 0, why: null };
  function lookAhead(v, truck) {
    ahead.gap = Infinity;
    ahead.speed = 0;
    ahead.why = null;
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    const reach = 45;
    const consider = (ox, oz, oh, ohw, ospeed, oheading, why, other) => {
      const dx = ox - v.x, dz = oz - v.z;
      const along = dx * fx + dz * fz;
      if (along <= 0 || along > reach + oh) return;
      const cos = Math.cos(oheading - v.heading);
      const sin = Math.abs(Math.sin(oheading - v.heading));
      // The other's extent across this one's path and along it, turned as it is.
      const across = sin * oh + Math.abs(cos) * ohw;
      const lat = Math.abs(dz * fx - dx * fz);
      if (lat > v.halfWidth + across * 0.85 + 0.2) return;
      if (cos < -0.3) return; // oncoming: it keeps to its own lane
      if (other && Math.abs(Math.sin(oheading - v.heading)) > 0.6) {
        // Crossing paths: whoever is farther from the other's path gives way, so two never wait on each other.
        const gx = Math.sin(oheading), gz = Math.cos(oheading);
        const back = -(dx * gx + dz * gz);
        const backLat = Math.abs(dx * gz - dz * gx);
        if (back > 0 && backLat < ohw + v.halfWidth * 0.8 + 0.2 && (along < back || (along === back && v.id < other.id))) return;
        if (v.ghost > 0) return;
      }
      const gap = along - v.half - (Math.abs(cos) * oh + sin * ohw);
      if (gap < ahead.gap) {
        ahead.gap = gap;
        ahead.speed = Math.max(0, ospeed * cos);
        ahead.why = why;
      }
    };
    near(v.x + fx * reach * 0.5, v.z + fz * reach * 0.5, reach * 0.5 + 8, (o) => {
      if (o === v) return;
      consider(o.x + o.offX, o.z + o.offZ, o.half, o.halfWidth, o.v, o.heading + o.yaw, o.kind === "cable" ? "cable" : "vehicle", o);
    });
    if (truck) {
      const d = Math.hypot(truck.x - v.x, truck.z - v.z);
      if (d < v.notice + v.half + TRUCK.half) consider(truck.x, truck.z, TRUCK.half, TRUCK.halfWidth, Math.hypot(truck.vx, truck.vz), Math.atan2(truck.vx, truck.vz) || truck.heading, "truck", null);
    }
    return ahead;
  }

  // The keep-clear stretches on this car's edge and the next, as [from, to, where its edge starts relative to this
  // one].
  const clearAhead = [];
  function keepClearAhead(v) {
    clearAhead.length = 0;
    for (const [from, to] of v.edge.keepClear ?? []) clearAhead.push([from, to, 0]);
    if (v.next) for (const [from, to] of v.next.keepClear ?? []) clearAhead.push([from, to, v.edge.len]);
    return clearAhead;
  }

  function idm(v, gap, leaderSpeed, v0) {
    const d = DRIVER;
    const free = 1 - Math.pow(Math.max(0, v.v) / Math.max(0.1, v0), 4);
    if (!Number.isFinite(gap)) return d.a * free;
    const want = d.s0 + Math.max(0, v.v * d.T + (v.v * (v.v - leaderSpeed)) / (2 * Math.sqrt(d.a * d.b)));
    return Math.max(-d.maxBrake, d.a * (free - Math.pow(want / Math.max(0.1, gap), 2)));
  }

  function stepCar(v, dt, truck) {
    const e = v.edge;
    // The speed this driver wants: cruise, slower into a turn at the end of the edge.
    let v0 = v.v0;
    const toEnd = e.len - v.s;
    if (v.next) {
      const turn = Math.abs(wrap(v.next.leave - e.arrive));
      const vTurn = turn > 2.4 ? 3 : turn > 0.4 ? 6 : v.v0;
      v0 = Math.min(v0, Math.sqrt(vTurn * vTurn + 2 * 2.2 * Math.max(0, toEnd)));
    } else v0 = Math.min(v0, Math.sqrt(2 * 2.2 * Math.max(0, toEnd - 3)));
    lookAhead(v, truck);
    let gap = ahead.gap, speed = ahead.speed;
    v.why = ahead.why;
    // A red light: stop at the line, unless this driver runs it or is too close to stop.
    const light = signalAt(e, time);
    const toLine = e.len - e.setback - v.s - v.half;
    if (!v.runRed && (light === "red" || (light === "amber" && toLine > (v.v * v.v) / (2 * DRIVER.b))) && toLine > -1 && toLine < gap) {
      gap = Math.max(0.1, toLine + DRIVER.s0);
      speed = 0;
      v.why = "light";
    }
    // KEEP CLEAR: if wherever this car must stop would leave any of it in a keep-clear stretch, it stops short of
    // the stretch instead. One already in the stretch carries on through.
    const front = v.s + v.half;
    const stopAt = front + gap;
    for (const [from, to, base] of keepClearAhead(v)) {
      if (front > base + from - 0.5 || !Number.isFinite(stopAt) || stopAt > base + to + 2 * v.half + 2) continue;
      const before = base + from - front - 1;
      if (before < gap) {
        gap = Math.max(0.1, before + DRIVER.s0);
        speed = 0;
        v.why = "keep-clear";
      }
    }
    v.acc = idm(v, gap, speed, v0);
    if (v.why === "truck" && v.acc < -4) honk(v);
    if (v.recover > 0) v.acc = Math.min(v.acc, 0);
    v.v = Math.max(0, v.v + v.acc * dt);
    v.brake = v.acc < -0.8 || v.v < 0.3 ? 1 : 0;

    // Stuck behind something that is not moving: try the next lane over, and lose patience with a crossing car.
    const stuck = v.v < 0.5 && v.why !== "light" && v.why !== "keep-clear";
    v.blocked = stuck ? v.blocked + dt : 0;
    if (v.blocked > 2.5 && e.lanes.length > 1 && (v.why === "truck" || v.why === "vehicle" || v.why === "cable")) {
      v.lane = (v.lane + 1) % e.lanes.length;
      v.blocked = 0;
    }
    v.ghost = Math.max(0, v.ghost - dt);
    if (v.blocked > 6 && v.why === "vehicle") {
      v.ghost = 2;
      v.blocked = 0;
    }
    const target = e.lanes[Math.min(v.lane, e.lanes.length - 1)];
    v.offset += Math.max(-1.3 * dt, Math.min(1.3 * dt, target - v.offset));

    v.s += v.v * dt;
    while (v.s >= v.edge.len) {
      const from = v.edge;
      const nextEdge = v.next ?? net.out[from.to][0];
      if (!nextEdge) {
        v.live = false;
        return;
      }
      pointOn(from, from.len, v.offset, scratch);
      const ox = scratch.x + v.carryX, oz = scratch.z + v.carryZ;
      const turn = wrap(nextEdge.leave - from.arrive);
      v.s -= from.len;
      v.edge = nextEdge;
      v.lane = laneFor(v, nextEdge, -turn);
      v.offset = nextEdge.lanes[v.lane];
      v.next = chooseNext(v);
      v.runRed = v.runsReds && rng() < 0.6;
      pointOn(nextEdge, 0, v.offset, scratch);
      v.carryX = ox - scratch.x;
      v.carryZ = oz - scratch.z;
    }
    // The jump between one edge's lane and the next's fades over the first few metres, which rounds the corner.
    const fade = Math.exp(-(v.v * dt) / 5);
    v.carryX *= fade;
    v.carryZ *= fade;
    pointOn(v.edge, v.s, v.offset, scratch);
    const nx = scratch.x + v.carryX, nz = scratch.z + v.carryZ;
    const mx = nx - v.x, mz = nz - v.z;
    if (mx * mx + mz * mz > 1e-6) v.heading += wrap(Math.atan2(mx, mz) - v.heading) * Math.min(1, dt * 12);
    v.x = nx;
    v.z = nz;
  }

  function stepCable(c, dt, truck) {
    if (c.dwell > 0) {
      c.dwell -= dt;
      c.v = 0;
      c.brake = 1;
      return;
    }
    lookAhead(c, truck);
    c.acc = idm(c, ahead.gap, ahead.speed, CABLE_SPEED);
    c.v = Math.max(0, Math.min(CABLE_SPEED, c.v + c.acc * dt));
    c.brake = c.acc < -0.8 ? 1 : 0;
    const before = c.s;
    c.s += c.v * dt;
    // A stop every 90 m or so, as the cars stop at most crossings.
    if (Math.floor(c.s / 90) > Math.floor(before / 90) && c.s < c.track.len - 20) c.dwell = 4 + rng() * 4;
    if (c.s >= c.track.len) {
      // The end of the line: turn round onto the other track after a wait.
      c.dir = 1 - c.dir;
      c.track = c.line.tracks[c.dir];
      c.s = 0;
      c.dwell = 8;
    }
    placeCable(c);
  }

  // A struck vehicle slides and spins off its line until friction stops it, waits a moment, then eases back into
  // its lane, straightening up as it goes.
  function stepNudge(v, dt) {
    if (v.kx || v.kz || v.spin) {
      v.offX += v.kx * dt;
      v.offZ += v.kz * dt;
      v.yaw += v.spin * dt;
      const f = Math.exp(-KNOCK_FRICTION * dt);
      v.kx *= f;
      v.kz *= f;
      v.spin *= Math.exp(-3 * dt);
      if (Math.hypot(v.kx, v.kz) < 0.3 && Math.abs(v.spin) < 0.2) v.kx = v.kz = v.spin = 0;
      else v.recover = Math.max(v.recover, 0.6);
    }
    if (v.recover > 0) v.recover -= dt;
    else if (v.offX || v.offZ || v.yaw) {
      const f = Math.exp(-1.5 * dt);
      v.offX *= f;
      v.offZ *= f;
      v.yaw *= f;
      if (Math.hypot(v.offX, v.offZ) < 0.01 && Math.abs(v.yaw) < 0.01) v.offX = v.offZ = v.yaw = 0;
    }
  }

  // A honk, at most one every few seconds from any one driver.
  const honks = [];
  function honk(v) {
    if (time - v.honked < 4) return;
    v.honked = time;
    honks.push({ id: v.id, x: v.x, z: v.z, kind: v.kind, heading: v.heading });
  }

  // The truck against each vehicle near it: its three circles against the vehicle's box.
  const hit = { nx: 0, nz: 0, depth: 0 };
  function circleBox(cx, cz, r, v) {
    const h = v.heading + v.yaw;
    const fx = Math.sin(h), fz = Math.cos(h);
    const dx = cx - (v.x + v.offX), dz = cz - (v.z + v.offZ);
    const lz = dx * fx + dz * fz;
    const lx = dz * fx - dx * fz; // along the right, (-fz, fx)
    const qz = Math.max(-v.half, Math.min(v.half, lz));
    const qx = Math.max(-v.halfWidth, Math.min(v.halfWidth, lx));
    let ex = lx - qx, ez = lz - qz;
    let d = Math.hypot(ex, ez);
    if (d >= r) return false;
    if (d < 1e-6) {
      // The centre is inside the box: out through the nearest side.
      const px = v.halfWidth - Math.abs(lx), pz = v.half - Math.abs(lz);
      if (px < pz) [ex, ez, d] = [Math.sign(lx) || 1, 0, -px];
      else [ex, ez, d] = [0, Math.sign(lz) || 1, -pz];
      hit.depth = r - d;
    } else {
      ex /= d;
      ez /= d;
      hit.depth = r - d;
    }
    hit.nx = -ex * fz + ez * fx;
    hit.nz = ex * fx + ez * fz;
    return true;
  }

  function collide(truck) {
    const hits = [];
    const fx = Math.sin(truck.heading), fz = Math.cos(truck.heading);
    near(truck.x, truck.z, 14, (v) => {
      if (truck.y - v.y > 2.6) return; // in the air over it
      for (const off of TRUCK.circles) {
        const cx = truck.x + fx * off, cz = truck.z + fz * off;
        if (!circleBox(cx, cz, TRUCK.radius, v)) continue;
        // Momentum shared by mass: the truck shoves a car aside and keeps most of its speed; a bus barely moves and
        // a cable car not at all. The overlap is split the same way.
        const share = v.mass === Infinity ? 1 : v.mass / (v.mass + TRUCK.mass);
        truck.x += hit.nx * hit.depth * share;
        truck.z += hit.nz * hit.depth * share;
        v.offX -= hit.nx * hit.depth * (1 - share);
        v.offZ -= hit.nz * hit.depth * (1 - share);
        const ox = fx * off, oz = fz * off;
        const px = oz, pz = -ox;
        // Closing speed along the normal: the truck's point of contact against the car's own motion.
        const h = v.heading + v.yaw;
        const cvx = Math.sin(h) * v.v + v.kx, cvz = Math.cos(h) * v.v + v.kz;
        const vn = (truck.vx + truck.yawRate * px - cvx) * hit.nx + (truck.vz + truck.yawRate * pz - cvz) * hit.nz;
        if (vn >= 0) continue;
        const inverse = 1 / TRUCK.mass + (v.mass === Infinity ? 0 : 1 / v.mass);
        const j = (-(1 + rules.restitution) * vn) / inverse; // tonne·m/s
        // The hit, as the jolt and the report see it, is the truck's own speed into the car: a car driving into a
        // parked truck is its doing, not the truck's.
        const own = Math.max(0, -((truck.vx + truck.yawRate * px) * hit.nx + (truck.vz + truck.yawRate * pz) * hit.nz));
        truck.bump = Math.max(truck.bump ?? 0, own);
        if (own > (truck.hit?.speed ?? 0)) truck.hit = { x: cx - hit.nx * TRUCK.radius, z: cz - hit.nz * TRUCK.radius, nx: hit.nx, nz: hit.nz, speed: own };
        truck.vx += (hit.nx * j) / TRUCK.mass;
        truck.vz += (hit.nz * j) / TRUCK.mass;
        truck.yawRate += (j / TRUCK.mass) * (px * hit.nx + pz * hit.nz) / 6;
        if (v.kind !== "cable") {
          // The car loses its own way on and is sent sliding along the push, spinning by where it was struck.
          let kx = v.kx - (hit.nx * j) / v.mass, kz = v.kz - (hit.nz * j) / v.mass;
          const k = Math.hypot(kx, kz);
          if (k > KNOCK_MAX) (kx *= KNOCK_MAX / k), (kz *= KNOCK_MAX / k);
          v.kx = kx + Math.sin(h) * v.v * 0.5;
          v.kz = kz + Math.cos(h) * v.v * 0.5;
          const side = (cx - (v.x + v.offX)) * Math.cos(h) - (cz - (v.z + v.offZ)) * Math.sin(h);
          v.spin = Math.max(-SPIN_MAX, Math.min(SPIN_MAX, v.spin + Math.sign(side || 1) * Math.min(k, KNOCK_MAX) * 0.3));
          v.v = 0;
          v.recover = 1.5;
        }
        honk(v);
        hits.push({ id: v.id, kind: v.kind, speed: own });
      }
    });
    return hits;
  }

  let wanted = rules.cars[0];
  return {
    vehicles,
    lines,
    net,
    get time() {
      return time;
    },
    // Sets the signals' clock: each run starts it from zero, so the lights it times (timeLights) meet it.
    setTime(t) {
      time = t;
    },
    place,
    // Fills the district around the focus: at the start of a shift and after a reset.
    populate(focus, elapsed = 0) {
      wanted = Math.round(rules.cars[0] + (rules.cars[1] - rules.cars[0]) * Math.min(1, elapsed / rules.thicken));
      let cars = 0;
      for (const v of vehicles) {
        if (v.kind === "cable") continue;
        v.live = false;
        if (v.kind === "bus" || cars++ < wanted) spawn(v, focus, 20, rules.far - 30, null);
      }
      bin();
    },
    // One step. focus: the truck; view(x, z): true when the camera could see a point, so moves stay unseen;
    // elapsed: seconds into the shift, which thickens the traffic. Returns the truck's hits this step.
    // The honks since the caller last emptied the list: [{ id, x, z, kind, heading }].
    honks,
    step(dt, truck, { view = null, elapsed = 0 } = {}) {
      time += dt;
      wanted = Math.round(rules.cars[0] + (rules.cars[1] - rules.cars[0]) * Math.min(1, elapsed / rules.thicken));
      bin();
      let cars = vehicles.reduce((n, v) => n + (v.live && v.kind !== "bus" && v.kind !== "cable" ? 1 : 0), 0);
      const seen = (v) => view && view(v.x, v.z);
      for (const v of vehicles) {
        if (v.kind === "cable") {
          stepCable(v, dt, truck);
          stepNudge(v, dt);
          continue;
        }
        const isCar = v.kind !== "bus";
        if (!v.live) {
          if ((!isCar || cars < wanted) && spawn(v, truck, rules.near, rules.far - 20, view) && isCar) cars++;
          continue;
        }
        if (isCar && cars > wanted && !seen(v)) {
          v.live = false;
          cars--;
          continue;
        }
        if (Math.hypot(v.x - truck.x, v.z - truck.z) > rules.far && !seen(v)) {
          if (!spawn(v, truck, rules.near, rules.far - 20, view)) {
            v.live = false;
            if (isCar) cars--;
          }
          continue;
        }
        stepCar(v, dt, truck);
        stepNudge(v, dt);
      }
      for (const v of vehicles) if (v.live) v.y = heightAt(v.x + v.offX, v.z + v.offZ);
      bin();
      return collide(truck);
    },
  };
}

// The district's junctions with traffic signals: the art's signalled nodes (art.streets), each matched to the
// nearest district node within 8 m. Returns { nodes: Set of district nodes, of: Map art node → district node }.
export function matchSignals(district, streets) {
  const nodes = new Set();
  const of = new Map();
  if (!streets) return { nodes, of };
  const n = district.roads.nodes;
  for (let i = 0; i < streets.signals.length; i++) {
    if (streets.signals[i] !== 1) continue;
    const x = streets.nodes[2 * i], z = streets.nodes[2 * i + 1];
    let best = -1, bestD = 8;
    for (let k = 0; k < n.length / 2; k++) {
      const d = Math.hypot(n[2 * k] - x, n[2 * k + 1] - z);
      if (d < bestD) [best, bestD] = [k, d];
    }
    if (best >= 0) {
      nodes.add(best);
      of.set(i, best);
    }
  }
  return { nodes, of };
}
