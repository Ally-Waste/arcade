// The closed course: an official Ally time trial on streets cleared and roped off for it (docs/concept.md). It is
// written as streets and resolved against the district at load:
//
//   route     the streets in order, each followed to the named crossing, from the start gantry to the station
//   stops     the five bulk stops on the route, as places (dispatch.js resolvePlace), visited in order
//   station   the transfer station, where the dump stops the watch
//   shortcut  the streets of the one optional shortcut, open beside the route
//
// From that it derives everything the game needs about the course: the route as a polyline, the street links that
// make the corridor, the barrier lines (water-filled barriers along every curb of the corridor, a barricade across
// every side street, a cap past the station), the start gantry, the checkpoint arches and the finish arch, and two
// lookups, inside(x, z) for anything that must not stand on the course and onShortcut(x, z) for the call-out.
// A pure function of the district, so node tests read the same course the browser drives.

import { createWalls } from "./collision.js";
import { STATION, pileLook, pileOf, resolvePlace, ringArea, stationSite } from "./dispatch.js";
import { createBlockLookup } from "./streets.js";

export const COURSE = {
  // The start gantry, m along the first street past the crossing it starts from.
  start: { from: "SUTTER ST", metres: 20 },
  route: [
    ["POWELL ST", "PINE ST"], // the climb past Union Square: Bush is a crest at speed
    ["PINE ST", "KEARNY ST"], // over the summit and down: Stockton and Grant are ski jumps
    ["KEARNY ST", "MARKET ST"], // the long flat run back down
    ["MARKET ST", "04TH ST"], // the fast kink onto Market
    ["04TH ST", "FOLSOM ST"], // across Market into SoMa
    ["FOLSOM ST", "03RD ST"], // round the Filipino alleys' block: the shortcut cuts it
    ["03RD ST", "HARRISON ST"],
    ["HARRISON ST", "04TH ST"], // the finale: down Harrison into the station
  ],
  // [name, place, headline pieces]. pileLook tops each up to a full pile.
  stops: [
    ["Nob Hill", ["PINE ST", "POWELL ST", "STOCKTON ST", 55, "right"], ["couch", "mattress", "boxspring", "tv"]],
    ["Kearny St", ["KEARNY ST", "SUTTER ST", "POST ST", 55, "right"], ["fridge", "dresser", "mattress", "boxspring"]],
    ["Market St", ["MARKET ST", "KEARNY ST", "04TH ST", 200, "right"], ["washer", "dryer", "armchair"]],
    ["4th & Jessie", ["04TH ST", "MARKET ST", "MISSION ST", 115, "right"], ["desk", "bookshelf", "recliner", "tv"]],
    ["4th & Folsom", ["04TH ST", "HOWARD ST", "FOLSOM ST", 110, "right"], ["couch", "dresser", "mattress", "boxspring"]],
  ],
  station: ["Transfer station", ["HARRISON ST", "04TH ST", "03RD ST", 60, "right"]],
  shortcut: ["MABINI ST", "BONIFACIO ST", "LAPU-LAPU ST", "RIZAL ST", "TANDANG SORA"],
};

const BAY = 9; // m of curb either side of a stop left open for its pile
const CAP = 23; // m past the station's middle the barricade crosses the street
const LINE_REACH = 6; // m past a corridor street's half width that a curb still counts as its curb
const OFF_CURB = 0.4; // m from the curb into the street: a barrier's middle
const KERB_REACH = 60;
const GAP = 7; // m: barrier ends closer than this to another barrier are joined to it
const SPAN = 40; // m from a side street's centreline a barricade may reach to find a curb or a wall // m from the course within which a curb is solid
const ISLAND = 400; // m²: smaller curb outlines are islands and medians in the street, not a block's sidewalk

// The node where streets a and b meet.
export function nodeOf(district, a, b) {
  const ia = district.names.indexOf(a);
  const ib = district.names.indexOf(b);
  const seen = new Map();
  for (const l of district.roads.links)
    for (const n of [l.a, l.b]) {
      const mask = (seen.get(n) ?? 0) | (l.name === ia ? 1 : 0) | (l.name === ib ? 2 : 0);
      seen.set(n, mask);
      if (mask === 3) return n;
    }
  throw new Error(`${a} never meets ${b}`);
}

const reversed = (pts) => {
  const r = [];
  for (let k = pts.length - 2; k >= 0; k -= 2) r.push(pts[k], pts[k + 1]);
  return r;
};
// The link's points running away from node n.
const fromNode = (l, n) => (l.a === n ? Array.from(l.pts) : reversed(l.pts));

// Along one street from node `from` to node `to`: the nodes passed, every link between them (a street drawn as two
// one-way links on one centreline has both), and the polyline.
function streetPath(district, street, from, to) {
  const id = district.names.indexOf(street);
  const links = district.roads.links.map((l, i) => [l, i]).filter(([l]) => l.name === id);
  const prev = new Map([[from, null]]);
  const queue = [from];
  while (queue.length && !prev.has(to)) {
    const n = queue.shift();
    for (const [l] of links) {
      const m = l.a === n ? l.b : l.b === n ? l.a : null;
      if (m !== null && !prev.has(m)) {
        prev.set(m, n);
        queue.push(m);
      }
    }
  }
  if (!prev.has(to)) throw new Error(`${street} does not run from node ${from} to node ${to}`);
  const nodes = [];
  for (let n = to; n !== null; n = prev.get(n)) nodes.unshift(n);
  const used = [];
  const pts = [];
  for (let k = 1; k < nodes.length; k++) {
    const between = links.filter(([l]) => (l.a === nodes[k - 1] && l.b === nodes[k]) || (l.b === nodes[k - 1] && l.a === nodes[k]));
    used.push(...between.map(([, i]) => i));
    const p = fromNode(between[0][0], nodes[k - 1]);
    pts.push(...(pts.length ? p.slice(2) : p));
  }
  return { nodes, links: used, pts };
}

// Cumulative length along a flat polyline, and the point and direction at s metres.
function measure(pts) {
  const cum = [0];
  for (let k = 2; k < pts.length; k += 2) cum.push(cum.at(-1) + Math.hypot(pts[k] - pts[k - 2], pts[k + 1] - pts[k - 1]));
  return cum;
}
function pointAt(pts, cum, s) {
  let i = 1;
  while (i < cum.length - 1 && cum[i] < s) i++;
  const ax = pts[2 * i - 2], az = pts[2 * i - 1], bx = pts[2 * i], bz = pts[2 * i + 1];
  const len = cum[i] - cum[i - 1] || 1e-6;
  const f = (s - cum[i - 1]) / len;
  const ux = (bx - ax) / len, uz = (bz - az) / len;
  return { x: ax + (bx - ax) * f, z: az + (bz - az) * f, ux, uz, heading: Math.atan2(ux, uz) };
}
// s of the polyline's nearest point to (x, z).
function project(pts, cum, x, z) {
  let best = { d: Infinity, s: 0 };
  for (let k = 2; k < pts.length; k += 2) {
    const ax = pts[k - 2], az = pts[k - 1], ex = pts[k] - ax, ez = pts[k + 1] - az;
    const len2 = ex * ex + ez * ez || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2));
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (d < best.d) best = { d, s: cum[k / 2 - 1] + t * Math.sqrt(len2) };
  }
  return best.s;
}

function distanceTo(pts, cum, x, z) {
  const p = pointAt(pts, cum, project(pts, cum, x, z));
  return Math.hypot(p.x - x, p.z - z);
}

// Distance from (x, z) to the nearest of a set of links' centrelines, with that link.
function nearestLink(segs, x, z) {
  let best = { d: Infinity, link: null };
  for (const [ax, az, ex, ez, link] of segs) {
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1e-9)));
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (d < best.d) best = { d, link };
  }
  return best;
}
const segmentsOf = (links) =>
  links.flatMap((l) => {
    const out = [];
    for (let k = 2; k < l.pts.length; k += 2) out.push([l.pts[k - 2], l.pts[k - 1], l.pts[k] - l.pts[k - 2], l.pts[k + 1] - l.pts[k - 1], l]);
    return out;
  });

export function createCourse(district, spec = COURSE) {
  const { links: allLinks } = district.roads;
  const node = (n) => ({ x: district.roads.nodes[2 * n], z: district.roads.nodes[2 * n + 1] });

  // The route, street by street.
  let at = nodeOf(district, spec.route[0][0], spec.start.from);
  const routeNodes = [at];
  const routeLinks = [];
  let line = [];
  for (const [street, cross] of spec.route) {
    const path = streetPath(district, street, at, nodeOf(district, street, cross));
    // A street drawn as two one-way links that part for a block (Market St) runs along the route twice: both count.
    const id = district.names.indexOf(street);
    const along = measure(path.pts);
    const beside = allLinks
      .map((l, i) => [l, i])
      .filter(([l, i]) => l.name === id && !path.links.includes(i) && Array.from({ length: l.pts.length / 2 }, (_, k) => k).every((k) => distanceTo(path.pts, along, l.pts[2 * k], l.pts[2 * k + 1]) < 12));
    routeNodes.push(...path.nodes.slice(1), ...beside.flatMap(([l]) => [l.a, l.b]).filter((n) => !path.nodes.includes(n)));
    routeLinks.push(...path.links, ...beside.map(([, i]) => i));
    line.push(...(line.length ? path.pts.slice(2) : path.pts));
    at = path.nodes.at(-1);
  }
  let cum = measure(line);

  const jobs = spec.stops.map(([name, place, items], i) => ({ name, pile: pileOf(pileLook(items, i + 1)), ...resolvePlace(district, place) }));
  const stationPlace = resolvePlace(district, spec.station[1]);
  const station = stationSite(stationPlace);
  const transfer = { name: spec.station[0], ...stationPlace, x: station.target.x, z: station.target.z, station };

  // The route ends at the station: what lies past it along the last street is cut off, behind a barricade.
  const end = project(line, cum, stationPlace.centre.x, stationPlace.centre.z);
  const capAt = pointAt(line, cum, end + CAP);
  const keepNodes = routeNodes.filter((n) => project(line, cum, node(n).x, node(n).z) < end);
  const cut = [];
  for (let k = 0; k < line.length && (k === 0 || cum[k / 2] < end + CAP + 2); k += 2) cut.push(line[k], line[k + 1]);
  const tail = pointAt(line, cum, end + CAP + 2);
  cut.push(tail.x, tail.z);
  line = cut;
  cum = measure(line);
  const keepLinks = new Set(routeLinks.filter((i) => {
    const l = allLinks[i];
    return keepNodes.includes(l.a) || keepNodes.includes(l.b);
  }));

  const near = (p, r) => Math.hypot(p.x - transfer.x, p.z - transfer.z) < r;
  const shortcutIds = new Set(spec.shortcut.map((s) => district.names.indexOf(s)));
  const shortcutLinks = allLinks.map((l, i) => [l, i]).filter(([l]) => shortcutIds.has(l.name) && near({ x: l.pts[0], z: l.pts[1] }, 400)).map(([, i]) => i);
  const corridor = new Set([...keepLinks, ...shortcutLinks]);
  const corridorNodes = new Set([...keepNodes, ...shortcutLinks.flatMap((i) => [allLinks[i].a, allLinks[i].b])]);
  const corridorSegs = segmentsOf([...corridor].map((i) => allLinks[i]));
  const shortcutSegs = segmentsOf(shortcutLinks.map((i) => allLinks[i]));
  const routeSegs = segmentsOf([...keepLinks].map((i) => allLinks[i]));

  // Curbs and walls, for finding where the barriers go.
  const bigBlocks = district.blocks.filter((r) => ringArea(r) >= ISLAND);
  const edges = createWalls(district.bounds);
  for (const r of district.blocks) edges.addRing(r, Infinity);
  for (const b of district.buildings) if (!station.covers(b.ring)) edges.addRing(b.ring, Infinity);
  const ray = (x, z, dx, dz, max) => edges.raycast(x, z, x + dx * max, z + dz * max, -Infinity) * max;
  const curbAt = (p, nx, nz, half) => {
    const r = ray(p.x, p.z, nx, nz, half + 3);
    return r < half + 3 ? r : half;
  };

  const inBay = (x, z) => jobs.some((j) => Math.hypot(x - j.curb.x, z - j.curb.z) < BAY);
  const open = (x, z) => inBay(x, z) || station.inside(x, z);

  const incident = new Map();
  allLinks.forEach((l, i) => {
    for (const n of [l.a, l.b]) incident.set(n, [...(incident.get(n) ?? []), i]);
  });
  const halfAt = (n) => Math.max(...incident.get(n).filter((i) => corridor.has(i)).map((i) => allLinks[i].width / 2), 2);

  const barriers = [];

  // Barricades across every side street, curb to curb. Every curb near the course is solid (below), so that closes
  // it. A barricade straight ahead of a turn carries chevrons pointing the way the course turns.
  const turnAt = new Map();
  for (const n of keepNodes) {
    const p = node(n);
    const s = project(line, cum, p.x, p.z);
    if (s < 1) continue;
    const a = pointAt(line, cum, Math.max(0, s - 12)), b = pointAt(line, cum, s + 12);
    const right = b.ux * -a.uz + b.uz * a.ux;
    turnAt.set(n, { in: a, turn: Math.abs(Math.asin(Math.max(-1, Math.min(1, right)))) > 0.5 || a.ux * b.ux + a.uz * b.uz < 0 ? Math.sign(right) : 0 });
  }
  for (const n of corridorNodes) {
    const arms = [];
    for (const i of incident.get(n) ?? []) {
      if (corridor.has(i)) continue;
      const l = allLinks[i];
      const pts = fromNode(l, n);
      const c = measure(pts);
      // A street drawn as two one-way links leaving the same crossing is one side street.
      const away = pointAt(pts, c, Math.min(10, c.at(-1)));
      if (arms.some((m) => m.name === l.name && m.ux * away.ux + m.uz * away.uz > 0.8)) continue;
      arms.push({ name: l.name, ux: away.ux, uz: away.uz });
      // The first place along it where both sides end at a curb or a wall, without reaching across the course.
      let placed = null;
      for (let s = Math.max(2, halfAt(n)); s <= Math.min(60, c.at(-1) - 1) && !placed; s += 0.5) {
        const p = pointAt(pts, c, s);
        const lx = -p.uz, lz = p.ux;
        const a = ray(p.x, p.z, lx, lz, SPAN);
        const b = ray(p.x, p.z, -lx, -lz, SPAN);
        if (a >= SPAN || b >= SPAN) continue;
        let clear = true;
        for (let t = -b; t <= a && clear; t += 1) {
          const hit = nearestLink(corridorSegs, p.x + lx * t, p.z + lz * t);
          clear = hit.d > hit.link.width / 2 - 0.5;
        }
        if (clear) placed = { p, a: a + 0.3, b: b + 0.3 };
      }
      if (!placed) throw new Error(`no place to close ${district.names[l.name]} off the course`);
      const { p, a, b } = placed;
      const ends = [p.x - p.uz * a, p.z + p.ux * a, p.x + p.uz * b, p.z - p.ux * b];
      // Two one-way links on one centreline need one barricade.
      const mid = (q) => [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2];
      const [mx, mz] = mid(ends);
      if (barriers.some((o) => o.kind === "barricade" && Math.hypot(mid(o.pts)[0] - mx, mid(o.pts)[1] - mz) < 4)) continue;
      const t = turnAt.get(n);
      const ahead = t && t.turn && p.ux * t.in.ux + p.uz * t.in.uz > 0.7;
      barriers.push({
        kind: "barricade",
        pts: ends,
        facing: Math.atan2(-p.ux, -p.uz), // toward the course
        chevron: ahead ? t.turn : 0,
      });
    }
  }
  {
    const half = Math.max(curbAt(capAt, -capAt.uz, capAt.ux, 10), 6);
    const half2 = Math.max(curbAt(capAt, capAt.uz, -capAt.ux, 10), 6);
    barriers.push({ kind: "barricade", pts: [capAt.x - capAt.uz * (half + 0.2), capAt.z + capAt.ux * (half + 0.2), capAt.x + capAt.uz * (half2 + 0.2), capAt.z - capAt.ux * (half2 + 0.2)], facing: Math.atan2(-capAt.ux, -capAt.uz), chevron: 0 });
  }

  // Water-filled barriers along every curb of the corridor, a little out from it, open at the stops' bays and the
  // station's driveway.
  for (const r of district.blocks) {
    const island = ringArea(r) < ISLAND;
    // An island out in the course's own roadway (a median on Market) stays a flat curb the truck drives over.
    let cx = 0, cz = 0;
    for (let k = 0; k < r.length; k += 2) (cx += r[k]), (cz += r[k + 1]);
    const centre = nearestLink(corridorSegs, (2 * cx) / r.length, (2 * cz) / r.length);
    const inRoad = island && centre.d <= centre.link.width / 2 + 1;
    const sign = Math.sign(signedRingArea(r));
    const pieces = [];
    const kerbs = [];
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      const ex = r[j] - r[i], ez = r[j + 1] - r[i + 1];
      const len = Math.hypot(ex, ez);
      if (len < 0.05) continue;
      const nx = (sign * ez) / len, nz = (-sign * ex) / len;
      const steps = Math.ceil(len / 3);
      for (let k = 0; k < steps; k++) {
        const f0 = k / steps, f1 = (k + 1) / steps;
        const mx = r[i] + ex * (f0 + f1) / 2, mz = r[i + 1] + ez * (f0 + f1) / 2;
        const hit = nearestLink(corridorSegs, mx, mz);
        const lined = !island && hit.link && hit.d <= hit.link.width / 2 + LINE_REACH && !open(mx, mz);
        pieces.push(lined ? [r[i] + ex * f0 + nx * OFF_CURB, r[i + 1] + ez * f0 + nz * OFF_CURB, r[i] + ex * f1 + nx * OFF_CURB, r[i + 1] + ez * f1 + nz * OFF_CURB] : null);
        kerbs.push(!inRoad && hit.d < KERB_REACH && !station.inside(mx, mz) ? [r[i] + ex * f0, r[i + 1] + ez * f0, r[i] + ex * f1, r[i + 1] + ez * f1] : null);
      }
    }
    runsOf(pieces, true).forEach((pts) => barriers.push({ kind: "curb", pts }));
    // Every curb near the course is solid, islands' too, so a truck that finds a gap in the barriers bumps the curb
    // instead of climbing onto the sidewalk behind them. Unseen: the kerbs are drawn by the city.
    runsOf(kerbs, true).forEach((pts) => barriers.push({ kind: "kerb", pts }));
  }
  // The station's driveway crosses the sidewalk; it is closed off from the sidewalk either side.
  for (const side of [-1, 1]) {
    const a = side * (STATION.width / 2 + 1);
    const p0 = station.at(a, -station.sidewalk - OFF_CURB - 0.2), p1 = station.at(a, 0.6);
    barriers.push({ kind: "curb", pts: [p0.x, p0.z, p1.x, p1.z] });
  }

  // Where a corridor street has no curb (a gap between curb outlines, a plaza, an open lot), barriers stand at its
  // half width: a short piece for every sample of bare street, joined into runs.
  for (const i of corridor) {
    const l = allLinks[i];
    const half = l.width / 2;
    const pts = Array.from(l.pts);
    const c = measure(pts);
    for (const side of [1, -1]) {
      const pieces = [];
      for (let s = 0; s <= c.at(-1); s += 2) {
        const p = pointAt(pts, c, s);
        const nx = -p.uz * side, nz = p.ux * side;
        const bx = p.x + nx * (half + OFF_CURB), bz = p.z + nz * (half + OFF_CURB);
        const bare = ray(p.x, p.z, nx, nz, half + 3) >= half + 3 && !open(bx, bz) && nearestLink(corridorSegs, bx, bz).d > half - 0.5;
        pieces.push(bare ? [bx - p.ux * 1.2, bz - p.uz * 1.2, bx + p.ux * 1.2, bz + p.uz * 1.2] : null);
      }
      runsOf(pieces, false).forEach((run) => barriers.push({ kind: "curb", pts: run }));
    }
  }

  // Where a barrier line ends just short of another (a bare side meeting a barricade out in a plaza), a short piece
  // joins them, unless the join would stand in the course.
  const onCourse = (x, z) => {
    const hit = nearestLink(corridorSegs, x, z);
    return hit.d <= hit.link.width / 2 - 0.5;
  };
  const joins = [];
  for (const b of barriers) {
    if (b.kind === "kerb") continue;
    for (const [ex, ez] of [[b.pts[0], b.pts[1]], [b.pts.at(-2), b.pts.at(-1)]]) {
      let best = null;
      for (const o of barriers) {
        if (o === b) continue;
        for (let k = 2; k < o.pts.length; k += 2) {
          const ax = o.pts[k - 2], az = o.pts[k - 1], dx = o.pts[k] - ax, dz = o.pts[k + 1] - az;
          const t = Math.max(0, Math.min(1, ((ex - ax) * dx + (ez - az) * dz) / (dx * dx + dz * dz || 1e-9)));
          const qx = ax + dx * t, qz = az + dz * t;
          const d = Math.hypot(qx - ex, qz - ez);
          if (d > 0.6 && d < GAP && (!best || d < best.d)) best = { d, qx, qz };
        }
      }
      if (!best) continue;
      let clear = true;
      for (let f = 0; f <= 1 && clear; f += 0.1) clear = !onCourse(ex + (best.qx - ex) * f, ez + (best.qz - ez) * f);
      if (clear) joins.push({ kind: "curb", pts: [ex, ez, best.qx, best.qz] });
    }
  }
  barriers.push(...joins);

  // The gantry, the arches and where the truck waits for the countdown.
  const s0 = spec.start.metres;
  const g = pointAt(line, cum, s0);
  const spot = pointAt(line, cum, s0 - 5);
  const sideHalf = (p, side) => curbAt(p, -p.uz * side, p.ux * side, 8);
  const gates = [
    { kind: "start", x: g.x, z: g.z, heading: g.heading, right: sideHalf(g, 1), left: sideHalf(g, -1) },
    ...jobs.map((j, i) => {
      const nearSide = Math.hypot(j.curb.x - j.centre.x, j.curb.z - j.centre.z);
      return { kind: "checkpoint", n: i + 1, x: j.centre.x, z: j.centre.z, heading: j.heading, out: j.out, near: nearSide, far: j.across };
    }),
    (() => {
      // At the back of the sidewalk, so its towers stand clear of the shed and of the finale's wide shot.
      const f = station.at(-6, -station.sidewalk + 0.6);
      return { kind: "finish", x: f.x, z: f.z, heading: station.yaw, span: 22 };
    })(),
  ];

  const blockAt = createBlockLookup(bigBlocks.map((ring) => ({ ring })));
  return {
    spec,
    jobs,
    transfer,
    start: { x: spot.x, z: spot.z, heading: spot.heading },
    line: Float32Array.from(line),
    length: end,
    links: corridor,
    shortcutLinks: new Set(shortcutLinks),
    barriers,
    gates,
    // On the course itself: its streets, not the sidewalks behind its barriers.
    inside(x, z) {
      const hit = nearestLink(corridorSegs, x, z);
      return hit.d <= hit.link.width / 2 + 1 && !blockAt(x, z);
    },
    // The unit vector from (x, z) toward the nearest of the course's street centrelines: the way a barrier faces.
    toward(x, z) {
      let best = { d: Infinity, x: 0, z: 0 };
      for (const [ax, az, ex, ez] of corridorSegs) {
        const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1e-9)));
        const px = ax + ex * t, pz = az + ez * t;
        const d = Math.hypot(px - x, pz - z);
        if (d < best.d) best = { d, x: (px - x) / (d || 1), z: (pz - z) / (d || 1) };
      }
      return best;
    },
    // In the shortcut's streets, not passing its mouth on the route.
    onShortcut(x, z) {
      const hit = nearestLink(shortcutSegs, x, z);
      if (!hit.link || hit.d > hit.link.width / 2 + 0.5) return false;
      const main = nearestLink(routeSegs, x, z);
      return main.d > main.link.width / 2;
    },
    // The corridor as a road graph, for route planning: with or without the shortcut.
    graph(withShortcut = false) {
      const ids = [...corridor].filter((i) => withShortcut || !shortcutLinks.includes(i));
      return { nodes: Array.from(district.roads.nodes), links: ids.map((i) => ({ a: allLinks[i].a, b: allLinks[i].b, pts: Array.from(allLinks[i].pts) })) };
    },
  };
}

function signedRingArea(r) {
  let a = 0;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    a += r[i] * r[j + 1] - r[j] * r[i + 1];
  }
  return a / 2;
}

// Consecutive pieces ([ax, az, bx, bz] or null) joined into polylines; a closed ring's first and last runs join.
function runsOf(pieces, closed) {
  const runs = [];
  let run = null;
  for (const p of pieces) {
    if (!p) {
      run = null;
      continue;
    }
    if (!run) runs.push((run = [p[0], p[1]]));
    run.push(p[2], p[3]);
  }
  if (closed && runs.length > 1 && pieces[0] && pieces.at(-1)) {
    const first = runs.shift();
    runs[runs.length - 1].push(...first.slice(2));
  }
  return runs;
}

// The walls a barrier line puts in the world: a thin box round each segment.
export function barrierRings(barrier, thick = 0.3) {
  const out = [];
  const p = barrier.pts;
  for (let k = 2; k < p.length; k += 2) {
    const ax = p[k - 2], az = p[k - 1], bx = p[k], bz = p[k + 1];
    const len = Math.hypot(bx - ax, bz - az);
    if (len < 0.05) continue;
    const ux = (bx - ax) / len, uz = (bz - az) / len;
    const nx = -uz * thick, nz = ux * thick;
    out.push(Float32Array.of(ax + nx - ux * 0.05, az + nz - uz * 0.05, bx + nx + ux * 0.05, bz + nz + uz * 0.05, bx - nx + ux * 0.05, bz - nz + uz * 0.05, ax - nx - ux * 0.05, az - nz - uz * 0.05));
  }
  return out;
}
