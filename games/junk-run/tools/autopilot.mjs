// Key-press stand-in drivers, shared by the browser drive (drive.mjs), the node simulation (simulate.mjs) and the
// drive test. A pilot follows a route polyline (guide.js path) with W/A/S/D. A careful pilot also drives the way the
// road test wants: under the posted limit, stopped at the line for a red light, hanging back from traffic. A
// reckless one ignores all three, for showing what the examiner makes of that.
//
// The truck state is the plain object from src/truck.js.

import { signalAt } from "../src/traffic.js";

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// The route densified to 2 m steps, so progress along it is smooth.
export function densify(line) {
  const dense = [line[0], line[1]];
  for (let k = 2; k < line.length; k += 2) {
    const n = Math.max(1, Math.ceil(Math.hypot(line[k] - line[k - 2], line[k + 1] - line[k - 1]) / 2));
    for (let s = 1; s <= n; s++) dense.push(line[k - 2] + ((line[k] - line[k - 2]) * s) / n, line[k - 1] + ((line[k + 1] - line[k - 1]) * s) / n);
  }
  return dense;
}

// Follows a route with key presses. Progress along the route only moves forward, so a route that bends back on
// itself never pulls the truck backwards. `pace` scales every target speed and the braking; `cap` is the speed it
// never goes past (m/s), the posted limit for a careful driver.
export function createPilot(route, { pace = 1, cap = Infinity } = {}) {
  let index = 0;
  let reversing = false;
  let stalledSince = null; // when it last started pushing without moving, in run seconds
  let backingUntil = -Infinity; // backing away from what it is pinned against until then
  let waitedSince = null; // when it last started waiting on traffic
  return {
    // Which keys to hold now to follow the route and stop at `stop`. now: the run's clock in seconds; hold: metres
    // to a line it must stop at (Infinity for none); traffic: [{x, z, vx, vz}] of vehicles to hang back from when
    // they are in, or about to cross, the truck's path.
    keys(t, stop, now, { hold = Infinity, traffic = [] } = {}) {
      const speed = Math.hypot(t.vx, t.vz);
      const toStop = Math.hypot(stop.x - t.x, stop.z - t.z);
      index = nearestIndex(route, t, index, 40);
      const aim = pointAhead(route, index, 8 + speed * 0.6);
      const farAim = pointAhead(route, index, 30 + speed * 1.2);
      const desired = Math.atan2(aim[0] - t.x, aim[1] - t.z);
      const err = wrap(desired - t.heading);
      const bend = Math.abs(wrap(Math.atan2(farAim[0] - aim[0], farAim[1] - aim[1]) - desired));
      let target = Math.min(cap, (bend > 0.9 ? 7 : bend > 0.45 ? 11 : 24) * pace);
      if (Math.abs(err) > 0.6) target = Math.min(target, 6 * pace);
      // Brake so as to arrive at a stop: v = sqrt(2 a d) at 6 m/s², and hold the brake in the ring.
      target = Math.min(target, Math.sqrt(2 * 6 * pace * Math.max(0, toStop - 1.5)));
      // A red light ahead: stop with the nose at the line.
      if (hold < Infinity) target = Math.min(target, hold < 0.5 ? 0 : Math.sqrt(2 * 5 * Math.max(0, hold - 0.5)));
      let waiting = hold < 2;
      const fx = Math.sin(t.heading), fz = Math.cos(t.heading);
      // Where each vehicle is now and where it will be over the next two seconds: one that is, or is about to be, in
      // the truck's path ahead is hung back from.
      for (const o of traffic) {
        for (const tau of [0, 0.7, 1.4, 2.1]) {
          const dx = o.x + (o.vx ?? 0) * tau - t.x, dz = o.z + (o.vz ?? 0) * tau - t.z;
          const along = dx * fx + dz * fz - speed * tau * 0.5;
          if (along < 0 || along > 14 + speed * 1.8 || Math.abs(dz * fx - dx * fz) > 2.8) continue;
          const room = Math.sqrt(2 * 5 * Math.max(0, along - 9 - speed * 0.9));
          if (room < target) {
            target = room;
            waiting ||= room < 2;
          }
        }
      }
      // Held up a while by traffic that is beside the path rather than on it (a jam in a junction): creep on, as a
      // driver would, slower than the examiner calls a collision.
      waitedSince = waiting && hold >= 2 ? (waitedSince ?? now) : null;
      if (waitedSince !== null && now - waitedSince > 3 && !traffic.some((o) => {
        const dx = o.x - t.x, dz = o.z - t.z, along = dx * fx + dz * fz;
        return along > 0 && along < 7.5 && Math.abs(dz * fx - dx * fz) < 1.9;
      })) {
        target = Math.max(target, 1.2);
        waiting = false;
      }
      // Inside the ring and slow: stop here rather than circle the centre.
      if (toStop < 2 || (toStop < 5 && speed < 8)) return { left: false, right: false, gas: false, brake: speed > 0.2 };
      // Nosed into something: back off it, steering the other way, then try again.
      if (now < backingUntil) return { left: err < 0, right: err > 0, gas: false, brake: true };
      stalledSince = speed < 0.6 && !waiting ? (stalledSince ?? now) : null;
      if (stalledSince !== null && now - stalledSince > 1.5) {
        stalledSince = null;
        backingUntil = now + 0.8;
      }
      // Facing well away from the route at a crawl: back round, steering the other way, until the nose is within a
      // right angle of it.
      if (speed < 4 && Math.abs(err) > 2.2) reversing = true;
      if (reversing && (Math.abs(err) < 1.4 || speed > 5)) reversing = false;
      if (reversing) return { left: err < 0, right: err > 0, gas: false, brake: true };
      // Still rolling backwards: the gas is the brake.
      if (t.vx * fx + t.vz * fz < -0.5) return { left: false, right: false, gas: true, brake: false };
      // Held at a line or behind a car: keep the brake on, so a hill does not roll it on.
      const brake = (speed > target + 1 && speed > 0.5) || (target < 0.5 && speed > 0.05);
      return { left: err > 0.04, right: err < -0.04, gas: speed < target - 0.5, brake, waiting };
    },
  };
}

// Metres from the truck's nose to the stop line it must stop at, or Infinity: a red light, or an amber it can
// still stop for. roads: road-index.js; time: the signals' clock (traffic.time).
export function stopLineAhead(roads, t, time, nose = 3.7) {
  const on = roads.along(t.x, t.z, t.heading, 0.6);
  if (!on || !on.e.signal) return Infinity;
  const toLine = on.e.len - on.e.setback - on.s - nose;
  if (toLine < -0.5) return Infinity;
  const light = signalAt(on.e, time);
  const speed = Math.hypot(t.vx, t.vz);
  if (light === "red" || (light === "amber" && toLine > (speed * speed) / (2 * 6))) return toLine;
  return Infinity;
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
