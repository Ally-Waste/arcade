// Route planning and key-press steering shared by the browser drive (drive.mjs) and the node drive test.
// The truck state is the plain object from src/truck.js; the graph is {nodes, links: [{a, b, pts}]} from a district.

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Follows a planned route with key presses. Progress along the route only moves forward, so a route that bends
// back on itself never pulls the truck backwards. `pace` scales every target speed and the braking, so one route
// can stand in for a careful driver (below 1) or a bold one (above 1).
export function createPilot(route, pace = 1) {
  let index = 0;
  let reversing = false;
  return {
    // Which keys to hold now to follow the route and stop at `stop`. traffic: [{x, z}] of vehicles to hang back
    // from when they sit in the truck's path; `waiting` says the truck is held up by one.
    keys(t, stop, traffic = []) {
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
      const fx = Math.sin(t.heading), fz = Math.cos(t.heading);
      let waiting = false;
      for (const o of traffic) {
        const dx = o.x - t.x, dz = o.z - t.z;
        const along = dx * fx + dz * fz;
        if (along < 0 || along > 12 + speed * 1.5 || Math.abs(dz * fx - dx * fz) > 2.4) continue;
        const room = Math.sqrt(2 * 6 * Math.max(0, along - 8));
        if (room < target) {
          target = room;
          waiting = room < 2;
        }
      }
      // Inside the ring and slow: stop here rather than circle the centre.
      if (toStop < 2 || (toStop < 5 && speed < 8)) return { left: false, right: false, gas: false, brake: speed > 0.2 };
      // Facing well away from the route at a crawl (after a stop, nose to a wall): back round, steering the
      // other way, until the nose is within a right angle of it.
      if (speed < 4 && Math.abs(err) > 2.2) reversing = true;
      if (reversing && (Math.abs(err) < 1.4 || speed > 5)) reversing = false;
      if (reversing) return { left: err < 0, right: err > 0, gas: false, brake: true };
      // Still rolling backwards: the gas is the brake.
      if (t.vx * Math.sin(t.heading) + t.vz * Math.cos(t.heading) < -0.5) return { left: false, right: false, gas: true, brake: false };
      return { left: err > 0.04, right: err < -0.04, gas: speed < target - 0.5, brake: speed > target + 1 && speed > 0.5, waiting };
    },
  };
}

// A* over the centreline graph from the node nearest the truck to the node nearest the stop, as a flat polyline.
export function plan(g, from, to) {
  const n = g.nodes.length / 2;
  const nearest = (x, z) => {
    let best = 0;
    for (let i = 1; i < n; i++)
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
  let cut = 0;
  for (let k = 0; k < coarse.length; k += 2)
    if (Math.hypot(coarse[k] - to.x, coarse[k + 1] - to.z) < Math.hypot(coarse[cut] - to.x, coarse[cut + 1] - to.z)) cut = k;
  const line = [...coarse.slice(0, cut + 2), to.x, to.z];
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
