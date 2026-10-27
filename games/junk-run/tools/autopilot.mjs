// Route planning and key-press steering shared by the browser drive (drive.mjs) and the node drive test.
// The truck state is the plain object from src/truck.js; the graph is {nodes, links: [{a, b, pts}]} from a district.

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Follows a planned route with key presses. Progress along the route only moves forward, so a route that bends
// back on itself never pulls the truck backwards.
export function createPilot(route) {
  let index = 0;
  return {
    // Which keys to hold now to follow the route and stop at `stop`.
    keys(t, stop) {
      const speed = Math.hypot(t.vx, t.vz);
      const toStop = Math.hypot(stop.x - t.x, stop.z - t.z);
      index = nearestIndex(route, t, index, 40);
      const aim = pointAhead(route, index, 8 + speed * 0.6);
      const farAim = pointAhead(route, index, 30 + speed * 1.2);
      const desired = Math.atan2(aim[0] - t.x, aim[1] - t.z);
      const err = wrap(desired - t.heading);
      const bend = Math.abs(wrap(Math.atan2(farAim[0] - aim[0], farAim[1] - aim[1]) - desired));
      let target = bend > 0.9 ? 7 : bend > 0.45 ? 12 : 24;
      if (Math.abs(err) > 0.6) target = Math.min(target, 6);
      // Brake so as to arrive at a stop: v = sqrt(2 a d) with a gentle 4 m/s², and hold the brake in the ring.
      target = Math.min(target, Math.sqrt(2 * 4 * Math.max(0, toStop - 4)));
      if (toStop < 5) return { left: false, right: false, gas: false, brake: speed > 0.2 };
      return { left: err > 0.04, right: err < -0.04, gas: speed < target - 0.5, brake: speed > target + 1 && speed > 0.5 };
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
  for (const l of g.links) {
    let len = 0;
    for (let k = 2; k < l.pts.length; k += 2) len += Math.hypot(l.pts[k] - l.pts[k - 2], l.pts[k + 1] - l.pts[k - 1]);
    adj[l.a].push({ to: l.b, len, pts: l.pts });
    const rev = [];
    for (let k = l.pts.length - 2; k >= 0; k -= 2) rev.push(l.pts[k], l.pts[k + 1]);
    adj[l.b].push({ to: l.a, len, pts: rev });
  }
  const start = nearest(from.x + Math.sin(from.heading) * 15, from.z + Math.cos(from.heading) * 15);
  const goal = nearest(to.x, to.z);
  const h = (i) => Math.hypot(g.nodes[2 * i] - to.x, g.nodes[2 * i + 1] - to.z);
  const cost = new Map([[start, 0]]);
  const came = new Map();
  const open = new Set([start]);
  while (open.size) {
    let cur = null;
    for (const i of open) if (cur === null || cost.get(i) + h(i) < cost.get(cur) + h(cur)) cur = i;
    if (cur === goal) break;
    open.delete(cur);
    for (const e of adj[cur]) {
      const c = cost.get(cur) + e.len;
      if (c < (cost.get(e.to) ?? Infinity)) {
        cost.set(e.to, c);
        came.set(e.to, { from: cur, pts: e.pts });
        open.add(e.to);
      }
    }
  }
  const legs = [];
  for (let i = goal; came.has(i); i = came.get(i).from) legs.unshift(came.get(i).pts);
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
