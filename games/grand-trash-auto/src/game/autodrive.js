// A stand-in driver for the attract loop behind the lobby, a CPU truck in a
// Match (and the tests): it steers at a point ahead, in the kerb lane of the
// next pickup, around whatever is in the way (other trucks included), and
// onto the street the route suggests.

import { forward, ROAD, TRUCK } from "./sim.js";

const DRIVE_X = 5.25;

// With follow false it keeps to this street and leaves the junction to the
// caller (the lab's drivers make their own turns).
export function autoDrive(sim, { follow = true } = {}) {
  const tr = sim.truck;
  const seg = sim.seg;
  const next = seg.bins.find((b) => b.state === "out" && b.kind !== "excluded" && b.s - tr.s > -2 && b.s - tr.s < 45);
  let x = next ? next.side * 8.4 : DRIVE_X;
  for (const o of [...seg.obstacles, ...(sim.rivals?.() ?? [])]) {
    const dz = o.s - tr.s;
    if (o.kind === "ped" && !o.hit && o.state !== "over" && dz > 0 && dz < 54) {
      // Pass behind someone crossing: aim at where they came from.
      const there = o.state === "wait" ? o.x : o.x - (o.from * o.pace * dz) / Math.max(4, tr.speed);
      const behind = there + o.from * 2.6;
      x = Math.abs(behind) <= ROAD.maxX ? behind : there - o.from * 2.8;
      continue;
    }
    if (o.hit || dz < -(o.hl + sim.rig.back + 1) || dz > Math.max(24, tr.speed * 2.4)) continue;
    const gap = o.hw + TRUCK.halfW + 0.9;
    if (o.x < Math.min(tr.x, x) - gap || o.x > Math.max(tr.x, x) + gap) continue;
    // Stay on the side of the obstacle the truck is already on.
    const onRight = tr.x > o.x;
    let pass = onRight ? Math.max(o.x + gap, Math.min(x, ROAD.maxX)) : Math.min(o.x - gap, Math.max(x, -ROAD.maxX));
    if (Math.abs(pass) > ROAD.maxX) pass = onRight ? o.x - gap : o.x + gap;
    x = pass;
  }
  x = Math.max(-ROAD.maxX + 0.4, Math.min(ROAD.maxX - 0.4, x));

  // Aim along this street, or, close to the junction, into the suggested one.
  const turn = sim.opts[sim.choice].turn;
  const into = follow && seg.L - tr.s < (turn > 0 ? 17 : turn < 0 ? 32 : 12);
  const [on, s, lane] = into ? [sim.next, 20, DRIVE_X] : [seg, tr.s + 16, x];
  const f = forward(on.heading);
  const px = on.origin.x + f.x * s - f.z * lane;
  const pz = on.origin.z + f.z * s + f.x * lane;
  const want = Math.atan2(px - tr.wx, -(pz - tr.wz));
  const off = Math.atan2(Math.sin(want - tr.h), Math.cos(want - tr.h));
  return Math.max(-1, Math.min(1, off * 2.4));
}
