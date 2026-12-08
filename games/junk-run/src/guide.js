// The way to the next stop by the shortest legal route: one-way streets only their way, alleys a little dearer than
// streets. For each target the distance from every junction to it is worked out once (Dijkstra over the reversed
// lane graph), so each frame only has to pick, from where the truck stands, the cheapest way on and read a point
// some metres down it, and the next turn on it. The arrow over the cab points at that point, or down the street to
// turn into once that turn is near (markers.js); the autopilot follows the route too.

import { createRoadIndex } from "./road-index.js";
import { pointOn } from "./traffic.js";

// The guide is a Crazy Taxi arrow, not a driving instructor: it takes the shortest way, alleys and one-way streets
// the wrong way included, and only leans a little toward the legal one so it does not flip for a metre's gain.
// (The examiner still counts every wrong-way stretch for the damage report.)
const ALLEY_COST = 1.1;
const WRONG_WAY_COST = 1.15;
const TURN_ROUND = 40; // m: what facing the wrong way costs, so a truck pointed away is told to turn round
// A turn: where the route's direction, read SPAN_IN m before a point against SPAN_OUT m after it, swings by more
// than TURN_ANGLE. Reading across a stretch, not edge by edge, sees a junction split into short edges as one turn
// and lets a long gentle curve pass.
const TURN_ANGLE = 0.6; // rad, about 35°
const SAMPLE = 4; // m between the points the route ahead is read at
const SPAN_IN = 12;
const SPAN_OUT = 16;
// A turn nearer than this is the one being made; the bearing already shows it.
const TURN_NEAR = 12;

// How far ahead the next turn is read, and how near it is when the arrow stops pointing down the road and swings
// into the turn: 3.5 s at the truck's speed, never under 45 m, so there is time to brake for it.
export const TURN_PREVIEW = 150; // m
export const turnReach = (speed) => Math.max(45, speed * 3.5);

const cost = (e) => e.len * (e.alley ? ALLEY_COST : 1) * (e.wrongWay ? WRONG_WAY_COST : 1);

// The lane graph with every one-way street also runnable the wrong way: each gets a reversed twin edge (wrongWay),
// keeping to the right of its new direction. Traffic never sees these; only the guide drives them.
export function withWrongWays(net, links) {
  const edges = [...net.edges];
  const out = net.out.map((list) => [...list]);
  const into = net.into.map((list) => [...list]);
  for (const e of net.edges) {
    if (!links[e.link].oneway) continue;
    const pts = new Float32Array(e.pts.length);
    for (let k = 0; k < e.pts.length; k += 2) {
      pts[k] = e.pts[e.pts.length - 2 - k];
      pts[k + 1] = e.pts[e.pts.length - 1 - k];
    }
    const cum = new Float32Array(e.cum.length);
    for (let k = 1; k < cum.length; k++) cum[k] = cum[k - 1] + Math.hypot(pts[2 * k] - pts[2 * k - 2], pts[2 * k + 1] - pts[2 * k - 1]);
    const twin = { ...e, id: edges.length, from: e.to, to: e.from, pts, cum, len: cum[cum.length - 1], lanes: e.lanes.map((o) => -o).reverse(), wrongWay: true, signal: false, setback: 0 };
    edges.push(twin);
    out[twin.from].push(twin);
    into[twin.to].push(twin);
  }
  return { ...net, edges, out, into };
}

// targets: [{ x, z, heading, aim }]: where each target stands on the street and the way it is approached, and
// optionally a point off the street to point at once near (the station: its door on the street, then the shed's
// ring). index: road-index.js. links: the district's road links; given, the guide may route against one-way streets
// (withWrongWays), on its own index of the streets.
export function createGuide(net, index, targets, { links = null } = {}) {
  if (links) {
    net = withWrongWays(net, links);
    index = createRoadIndex(net);
  }
  const n = net.nodes.length / 2;
  const plans = targets.map((t) => {
    // The edge the target stands on, running the way it is approached when one does, else any edge there.
    const hits = index.at(t.x, t.z, 4);
    const fx = Math.sin(t.heading), fz = Math.cos(t.heading);
    const hit = hits.find((h) => h.ux * fx + h.uz * fz > 0.5) ?? hits[0];
    if (!hit) throw new Error(`no street under the target at ${t.x.toFixed(0)}, ${t.z.toFixed(0)}`);
    const dist = new Float64Array(n).fill(Infinity);
    const via = new Array(n).fill(null); // the edge out of each node on its shortest way to the target
    dist[hit.e.from] = hit.s;
    via[hit.e.from] = hit.e;
    const queue = [[hit.s, hit.e.from]];
    while (queue.length) {
      // A small binary heap would be faster; at about 1,400 edges this runs in a few ms, once per target at load.
      let m = 0;
      for (let i = 1; i < queue.length; i++) if (queue[i][0] < queue[m][0]) m = i;
      const [d, node] = queue[m];
      queue[m] = queue[queue.length - 1];
      queue.pop();
      if (d > dist[node]) continue;
      for (const e of net.into[node]) {
        const nd = d + cost(e);
        if (nd < dist[e.from]) {
          dist[e.from] = nd;
          via[e.from] = e;
          queue.push([nd, e.from]);
        }
      }
    }
    return { target: t, edge: hit.e, s: hit.s, dist, via };
  });

  const scratch = { x: 0, z: 0, heading: 0 };
  // Metres to the target from s along edge e, and whether that runs through e's end (else it is further along e).
  const remaining = (plan, e, s) => (e === plan.edge && s <= plan.s + 1 ? plan.s - s : (e.len - s) * (e.alley ? ALLEY_COST : 1) + plan.dist[e.to]);

  // The route ahead from s along edge e, as points every SAMPLE m along the centreline, up to `metres` or the target.
  function routeAhead(plan, e, s, metres, out = []) {
    out.length = 0;
    for (let hops = 0; hops < 40 && (out.length / 2) * SAMPLE <= metres; hops++) {
      const last = e === plan.edge && s <= plan.s + 1;
      const end = last ? plan.s : e.len;
      for (; s <= end && (out.length / 2) * SAMPLE <= metres; s += SAMPLE) {
        pointOn(e, s, 0, scratch);
        out.push(scratch.x, scratch.z);
      }
      if (last) break;
      s -= end;
      e = plan.via[e.to];
      if (!e) break;
    }
    return out;
  }
  const line = [];
  const angle = (ax, az, bx, bz) => Math.atan2(ax * bz - az * bx, ax * bx + az * bz);

  // The first turn on the route within `within` m: { metres to it, side: "left" | "right", exit: the unit direction
  // of the street it turns into }, or null.
  function nextTurn(plan, e, s, within) {
    routeAhead(plan, e, s, within + 3 * SPAN_OUT, line);
    const n = line.length / 2;
    const back = SPAN_IN / SAMPLE, on = SPAN_OUT / SAMPLE;
    for (let k = TURN_NEAR / SAMPLE; k + 1 < n && k * SAMPLE <= within; k++) {
      const i = Math.max(0, k - back), j = Math.min(n - 1, k + on);
      if (j - k < 2) break;
      const ix = line[2 * k] - line[2 * i], iz = line[2 * k + 1] - line[2 * i + 1];
      const ox = line[2 * j] - line[2 * k], oz = line[2 * j + 1] - line[2 * k + 1];
      const turn = angle(ix, iz, ox, oz);
      if (Math.abs(turn) < TURN_ANGLE || Math.hypot(ix, iz) < 1 || Math.hypot(ox, oz) < 1) continue;
      // A jog (a street that steps sideways across a junction, as 2nd St does crossing Market) swings one way and
      // straight back: over a longer stretch the way on barely changes, so it is not a turn to call.
      const far = Math.min(n - 1, k + 3 * on);
      if (far - k > on && Math.abs(angle(ix, iz, line[2 * far] - line[2 * k], line[2 * far + 1] - line[2 * k + 1])) < TURN_ANGLE) {
        k += on;
        continue;
      }
      // The corner itself is where the swing is sharpest just past here.
      let at = k;
      for (let m = k + 1; m < Math.min(n - 1, k + back); m++) {
        const mi = Math.max(0, m - back), mj = Math.min(n - 1, m + on);
        const a = angle(line[2 * m] - line[2 * mi], line[2 * m + 1] - line[2 * mi + 1], line[2 * mj] - line[2 * m], line[2 * mj + 1] - line[2 * m + 1]);
        if (Math.abs(a) > Math.abs(turn)) at = m;
      }
      // The street turned into, read from just past the corner.
      const a = Math.min(n - 2, at + 1), b = Math.min(n - 1, a + on);
      const ex = line[2 * b] - line[2 * a], ez = line[2 * b + 1] - line[2 * a + 1];
      const d = Math.hypot(ex, ez) || 1;
      // In this frame (x east, z south) a positive turn is to the driver's right.
      return { metres: at * SAMPLE, side: turn > 0 ? "right" : "left", exit: { x: ex / d, z: ez / d } };
    }
    return null;
  }

  // Where the route from (x, z, heading) to target i goes: { bearing: {x, z} unit vector toward a point `ahead` m
  // down it, metres: how far by road, edge: the edge it starts on, turn: the next turn within `preview` m (see
  // nextTurn) or null }. Near the target, or off the streets, it points straight at the target.
  function route(i, x, z, heading, ahead = 28, preview = 0) {
    const plan = plans[i];
    const t = plan.target.aim ?? plan.target;
    const straight = Math.hypot(t.x - x, t.z - z);
    const fx = Math.sin(heading), fz = Math.cos(heading);
    let best = null;
    for (const h of index.at(x, z, 3)) {
      const left = remaining(plan, h.e, h.s);
      if (!Number.isFinite(left)) continue;
      const total = left + (h.ux * fx + h.uz * fz < 0 ? TURN_ROUND : 0);
      if (!best || total < best.total) best = { ...h, total, left };
    }
    const out = { bearing: { x: 0, z: 0 }, metres: straight, edge: best?.e ?? null, turn: null };
    let px = t.x, pz = t.z;
    if (best && straight > 25) {
      out.metres = best.left;
      // Walk `ahead` metres down the route.
      let e = best.e, s = best.s, togo = ahead;
      for (let hops = 0; hops < 12; hops++) {
        const end = e === plan.edge && s <= plan.s + 1 ? plan.s : e.len;
        if (s + togo <= end || e === plan.edge && end === plan.s) {
          pointOn(e, Math.min(end, s + togo), 0, scratch);
          break;
        }
        togo -= end - s;
        const next = plan.via[e.to];
        if (!next) {
          pointOn(e, end, 0, scratch);
          break;
        }
        e = next;
        s = 0;
      }
      px = scratch.x;
      pz = scratch.z;
      // Facing the wrong way, the turn that matters is the turn round, which the bearing already shows.
      if (preview > 0 && best.ux * fx + best.uz * fz > 0) out.turn = nextTurn(plan, best.e, best.s, preview);
    }
    const dx = px - x, dz = pz - z;
    const d = Math.hypot(dx, dz) || 1;
    out.bearing.x = dx / d;
    out.bearing.z = dz / d;
    return out;
  }

  // The route itself, for stand-in drivers (tools/autopilot.mjs): a flat polyline in 2 m steps from (x, z) along
  // the outer lane of each street to the target, then to its aim. null when no street holds (x, z).
  function path(i, x, z, heading) {
    const plan = plans[i];
    const fx = Math.sin(heading), fz = Math.cos(heading);
    let best = null;
    for (const h of index.at(x, z, 3)) {
      const left = remaining(plan, h.e, h.s) + (h.ux * fx + h.uz * fz < 0 ? TURN_ROUND : 0);
      if (Number.isFinite(left) && (!best || left < best.left)) best = { ...h, left };
    }
    if (!best) return null;
    const pts = [x, z];
    let e = best.e, s = best.s;
    for (let hops = 0; hops < 200; hops++) {
      const last = e === plan.edge && s <= plan.s + 1;
      const end = last ? plan.s : e.len;
      const lane = e.lanes[e.lanes.length - 1];
      for (let at = s + 2; at < end; at += 2) {
        pointOn(e, at, lane, scratch);
        pts.push(scratch.x, scratch.z);
      }
      if (last) break;
      e = plan.via[e.to];
      s = 0;
      if (!e) break;
    }
    pts.push(plan.target.x, plan.target.z);
    if (plan.target.aim) pts.push(plan.target.aim.x, plan.target.aim.z);
    return pts;
  }

  // The whole course by the guide's way, from (x, z, heading) through every target in turn: each junction it
  // reaches, as the edge it arrives by, the metres driven to get there and which leg it is on.
  function walk(x, z, heading) {
    const out = [];
    const fx = Math.sin(heading), fz = Math.cos(heading);
    const first = index.at(x, z, 3).find((h) => h.ux * fx + h.uz * fz > 0.5);
    if (!first) return out;
    let e = first.e, s = first.s, metres = 0;
    plans.forEach((plan, leg) => {
      for (let hops = 0; hops < 200 && e; hops++) {
        const last = e === plan.edge && s <= plan.s + 1;
        const end = last ? plan.s : e.len;
        metres += end - s;
        if (last) break;
        out.push({ edge: e, metres, leg });
        e = plan.via[e.to];
        s = 0;
      }
      e = plan.edge;
      s = plan.s;
    });
    return out;
  }

  return { plans, route, path, walk };
}

// When a driver keeping a steady, legal pace reaches each junction of the course (guide walk()): cruising at
// `speed`, losing `stop` s at each stop (braking in, loading, pulling away) and `start` s getting going at GO.
// For timing the lights (traffic.js timeLights).
export const PACE = { speed: 12, stop: 7, start: 2 };
export function paceTimes(walked, go, pace = PACE) {
  return walked.map(({ edge, metres, leg }) => ({ edge, at: go + pace.start + metres / pace.speed + leg * pace.stop }));
}
