// Route planning and key-press steering shared by the browser drive (drive.mjs) and the node drive test.
// The truck state is the plain object from src/truck.js; the graph is {nodes, links: [{a, b, pts}]} from a district.

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Follows a planned route with key presses. Progress along the route only moves forward, so a route that bends
// back on itself never pulls the truck backwards. `pace` scales every target speed and the braking, so one route
// can stand in for a careful driver (below 1) or a bold one (above 1).
export function createPilot(route, pace = 1) {
  let index = 0;
  let reversing = false;
  let stalledSince = null; // when it last started pushing without moving, in run seconds
  let backingUntil = -Infinity; // backing away from what it is pinned against until then
  return {
    // Which keys to hold now to follow the route and stop at `stop`. now: the run's clock in seconds.
    keys(t, stop, now) {
      const speed = Math.hypot(t.vx, t.vz);
      const toStop = Math.hypot(stop.x - t.x, stop.z - t.z);
      index = nearestIndex(route, t, index, 40);
      const aim = pointAhead(route, index, 8 + speed * 0.6);
      const farAim = pointAhead(route, index, 30 + speed * 1.2);
      const desired = Math.atan2(aim[0] - t.x, aim[1] - t.z);
      const err = wrap(desired - t.heading);
      const bend = Math.abs(wrap(Math.atan2(farAim[0] - aim[0], farAim[1] - aim[1]) - desired));
      let target = (bend > 0.9 ? 7 : bend > 0.45 ? 12 : 24) * pace;
      if (Math.abs(err) > 0.6) target = Math.min(target, 6 * pace);
      // Brake so as to arrive at a stop: v = sqrt(2 a d) at 7 m/s², about a quarter of full braking, and hold the
      // brake in the ring.
      target = Math.min(target, Math.sqrt(2 * 7 * pace * Math.max(0, toStop - 1.5)));
      // Inside the ring and slow: stop here rather than circle the centre.
      if (toStop < 2 || (toStop < 5 && speed < 8)) return { left: false, right: false, gas: false, brake: speed > 0.2 };
      // Nosed into a barrier: back off it, steering the other way, then try again.
      if (now < backingUntil) return { left: err < 0, right: err > 0, gas: false, brake: true };
      stalledSince = speed < 0.6 ? (stalledSince ?? now) : null;
      if (stalledSince !== null && now - stalledSince > 1.2) {
        stalledSince = null;
        backingUntil = now + 0.8;
      }
      // Facing well away from the route at a crawl (after a stop, nose to a wall): back round, steering the
      // other way, until the nose is within a right angle of it.
      if (speed < 4 && Math.abs(err) > 2.2) reversing = true;
      if (reversing && (Math.abs(err) < 1.4 || speed > 5)) reversing = false;
      if (reversing) return { left: err < 0, right: err > 0, gas: false, brake: true };
      // Still rolling backwards: the gas is the brake.
      if (t.vx * Math.sin(t.heading) + t.vz * Math.cos(t.heading) < -0.5) return { left: false, right: false, gas: true, brake: false };
      return { left: err > 0.04, right: err < -0.04, gas: speed < target - 0.5, brake: speed > target + 1 && speed > 0.5 };
    },
  };
}

// The stretch of a course's route line from where the truck is to beside the stop, then onto the stop, in 2 m steps.
// Searching only ahead of `after` (metres along the line) keeps a route that passes the same corner twice honest.
// via: a point to pass on the way in (in front of the station's driveway).
export function along(line, from, to, after = 0, via = null) {
  const cum = [0];
  for (let k = 2; k < line.length; k += 2) cum.push(cum.at(-1) + Math.hypot(line[k] - line[k - 2], line[k + 1] - line[k - 1]));
  const nearestK = (p, min) => {
    let best = -1;
    for (let k = 0; k < line.length; k += 2) if (cum[k / 2] >= min && (best < 0 || Math.hypot(line[k] - p.x, line[k + 1] - p.z) < Math.hypot(line[best] - p.x, line[best + 1] - p.z))) best = k;
    return best;
  };
  const a = nearestK(from, after);
  const end = via ?? to;
  const b = nearestK(end, cum[a / 2]);
  // Ease over toward the stop's side through the last 40 m, so the truck arrives lined up with the ring.
  const ox = end.x - line[b], oz = end.z - line[b + 1];
  const mid = [];
  for (let k = a + 2; k <= b; k += 2) {
    const f = Math.max(0, 1 - (cum[b / 2] - cum[k / 2]) / 40);
    const e = f * f * (3 - 2 * f);
    mid.push(line[k] + ox * e, line[k + 1] + oz * e);
  }
  const coarse = [from.x, from.z, ...mid, ...(via ? [via.x, via.z] : []), to.x, to.z];
  const dense = [coarse[0], coarse[1]];
  for (let k = 2; k < coarse.length; k += 2) {
    const n = Math.max(1, Math.ceil(Math.hypot(coarse[k] - coarse[k - 2], coarse[k + 1] - coarse[k - 1]) / 2));
    for (let s = 1; s <= n; s++) dense.push(coarse[k - 2] + ((coarse[k] - coarse[k - 2]) * s) / n, coarse[k - 1] + ((coarse[k + 1] - coarse[k - 1]) * s) / n);
  }
  return { route: dense, at: cum[b / 2] };
}

// A* over the centreline graph from the node nearest the truck to the node nearest the stop, as a flat polyline.
export function plan(g, from, to) {
  const n = g.nodes.length / 2;
  // Only nodes the graph's links reach: a course's graph keeps the district's node list but not all of its links.
  const linked = [...new Set(g.links.flatMap((l) => [l.a, l.b]))];
  const nearest = (x, z) => {
    let best = linked[0];
    for (const i of linked)
      if (Math.hypot(g.nodes[2 * i] - x, g.nodes[2 * i + 1] - z) < Math.hypot(g.nodes[2 * best] - x, g.nodes[2 * best + 1] - z)) best = i;
    return best;
  };
  const adj = Array.from({ length: n }, () => []);
  const dir = (pts, k) => Math.atan2(pts[k + 2] - pts[k], pts[k + 3] - pts[k + 1]);
  for (const l of g.links) {
    let len = 0;
    for (let k = 2; k < l.pts.length; k += 2) len += Math.hypot(l.pts[k] - l.pts[k - 2], l.pts[k + 1] - l.pts[k - 1]);
    const rev = [];
    for (let k = l.pts.length - 2; k >= 0; k -= 2) rev.push(l.pts[k], l.pts[k + 1]);
    for (const [a, b, pts] of [[l.a, l.b, l.pts], [l.b, l.a, rev]])
      adj[a].push({ to: b, len, pts, leave: dir(pts, 0), arrive: dir(pts, pts.length - 4) });
  }
  // States are (node, heading on arrival), so a turn can cost extra: drivers take the straight street over a
  // staircase of equal length. The truck may also turn round, for a price, and start from the node behind it.
  const TURN = 50;
  const UTURN = 40;
  const ahead = nearest(from.x + Math.sin(from.heading) * 15, from.z + Math.cos(from.heading) * 15);
  const behind = nearest(from.x - Math.sin(from.heading) * 15, from.z - Math.cos(from.heading) * 15);
  const goal = nearest(to.x, to.z);
  const h = (i) => Math.hypot(g.nodes[2 * i] - to.x, g.nodes[2 * i + 1] - to.z);
  const states = new Map();
  const open = new Set();
  const visit = (key, state) => {
    if (state.cost >= (states.get(key)?.cost ?? Infinity)) return;
    states.set(key, state);
    open.add(key);
  };
  visit("ahead", { node: ahead, cost: 0, heading: from.heading, prev: null, pts: null });
  visit("behind", { node: behind, cost: UTURN, heading: from.heading + Math.PI, prev: null, pts: null });
  let done = null;
  while (open.size) {
    let cur = null;
    for (const k of open) if (cur === null || states.get(k).cost + h(states.get(k).node) < states.get(cur).cost + h(states.get(cur).node)) cur = k;
    const s = states.get(cur);
    open.delete(cur);
    if (s.node === goal) {
      done = s;
      break;
    }
    for (const e of adj[s.node]) {
      const bend = Math.abs(wrap(e.leave - s.heading));
      const cost = s.cost + e.len + (bend > 0.5 ? TURN : 0) + (bend > 2.5 ? UTURN : 0);
      visit(`${e.to}:${Math.round(e.arrive * 4)}`, { node: e.to, cost, heading: e.arrive, prev: s, pts: e.pts });
    }
  }
  const legs = [];
  for (let s = done; s?.pts; s = s.prev) legs.unshift(s.pts);
  const coarse = [from.x, from.z];
  for (const pts of legs) coarse.push(...pts);
  // Cut the route where it passes closest to the stop, then end on the stop, in 2 m steps.
  let cut = { d: Math.hypot(coarse[0] - to.x, coarse[1] - to.z), k: 0, x: coarse[0], z: coarse[1] };
  for (let k = 2; k < coarse.length; k += 2) {
    const ax = coarse[k - 2], az = coarse[k - 1], ex = coarse[k] - ax, ez = coarse[k + 1] - az;
    const t = Math.max(0, Math.min(1, ((to.x - ax) * ex + (to.z - az) * ez) / (ex * ex + ez * ez || 1e-9)));
    const x = ax + ex * t, z = az + ez * t;
    const d = Math.hypot(to.x - x, to.z - z);
    if (d < cut.d) cut = { d, k: k - 2, x, z };
  }
  const line = [...coarse.slice(0, cut.k + 2), cut.x, cut.z, to.x, to.z];
  const dense = [line[0], line[1]];
  for (let k = 2; k < line.length; k += 2) {
    const n = Math.ceil(Math.hypot(line[k] - line[k - 2], line[k + 1] - line[k - 1]) / 2);
    for (let s = 1; s <= n; s++) dense.push(line[k - 2] + ((line[k] - line[k - 2]) * s) / n, line[k - 1] + ((line[k + 1] - line[k - 1]) * s) / n);
  }
  return dense;
}
export function nearestIndex(line, t, from = 0, window = Infinity) {
  let best = from;
  let d = Infinity;
  const end = Math.min(line.length, from + 2 * window);
  for (let k = from; k < end; k += 2) {
    const dk = Math.hypot(line[k] - t.x, line[k + 1] - t.z);
    if (dk < d) {
      d = dk;
      best = k;
    }
  }
  return best;
}
export function pointAhead(line, k, dist) {
  let left = dist;
  for (; k + 2 < line.length; k += 2) {
    const seg = Math.hypot(line[k + 2] - line[k], line[k + 3] - line[k + 1]);
    if (seg >= left) {
      const f = left / seg;
      return [line[k] + (line[k + 2] - line[k]) * f, line[k + 1] + (line[k + 3] - line[k + 1]) * f];
    }
    left -= seg;
  }
  return [line[line.length - 2], line[line.length - 1]];
}
