// The way to the next stop by the shortest legal route: one-way streets only their way, alleys a little dearer than
// streets. For each target the distance from every junction to it is worked out once (Dijkstra over the reversed
// lane graph), so each frame only has to pick, from where the truck stands, the cheapest way on and read a point
// some metres down it. The arrow over the cab points at that point (markers.js); the autopilot follows it too.

import { pointOn } from "./traffic.js";

const ALLEY_COST = 1.5;
const TURN_ROUND = 40; // m: what facing the wrong way costs, so a truck pointed away is told to turn round

const cost = (e) => e.len * (e.alley ? ALLEY_COST : 1);

// targets: [{ x, z, heading, aim }]: where each target stands on the street and the way it is approached, and
// optionally a point off the street to point at once near (the station: its door on the street, then the shed's
// ring). index: road-index.js.
export function createGuide(net, index, targets) {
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

  // Where the route from (x, z, heading) to target i goes: { bearing: {x, z} unit vector toward a point `ahead` m
  // down it, metres: how far by road, edge: the edge it starts on }. Near the target, or off the streets, it points
  // straight at the target.
  function route(i, x, z, heading, ahead = 28) {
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
    const out = { bearing: { x: 0, z: 0 }, metres: straight, edge: best?.e ?? null };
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
