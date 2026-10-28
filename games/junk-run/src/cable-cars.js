// The city's only traffic: cable cars on the real California St and Powell St lines, up and down the painted tracks
// at the cable's 9.5 mph, dwelling at crossings and turning round at the ends of the line. There are no cars or buses
// (Nick: no car crashes in an Ally game), and none on the course: where a line crosses the closed streets, its cars
// run only on the longest stretch clear of them and turn round short of the barricades. A cable car never takes part in a crash: it brakes to a stop well short of
// the truck when the truck is on or near the rails ahead, and waits; and if the truck drives into one anyway, the
// car is a soft barrier that halts the truck gently, with no hit, no effect and no cost. A pure step over plain state.
//
// Frame: x east, z south, metres; heading h points along (sin h, cos h); right of travel is (-cos h, sin h).

const SPEED = 4.2; // m/s, the cable's 9.5 mph
const TRACK = 1.6; // m either side of the centreline, as the painted tracks (furniture.js trackStrips)
const LINES = ["POWELL ST", "CALIFORNIA ST"];
export const CABLE = {
  half: 4.3, // m half length
  halfWidth: 1.25,
  brake: 1.6, // m/s² the gripman brakes at
  accel: 1.4,
  lookAhead: 40, // m of track ahead watched for the truck
  clearance: 2.8, // m between the truck's centre and the rails at which it counts as on them
  stand: 9, // m kept between the car's front and the truck
  dwell: [4, 8], // s at a stop
  stopEvery: 90, // m between stops
  turnRound: 8, // s at the end of the line
};
const TRUCK = { half: 3.7, halfWidth: 1.25 };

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
function reversed(pts) {
  const r = new Float32Array(pts.length);
  for (let k = 0; k < pts.length; k += 2) {
    r[k] = pts[pts.length - 2 - k];
    r[k + 1] = pts[pts.length - 1 - k];
  }
  return r;
}

// A line: the street's links chained end to end, cut to its longest stretch clear of the course, and a track either
// side of the centreline, each running its way.
const CLEAR = 25; // m a line stops short of the course
function cableLines(district, blocked) {
  const lines = [];
  for (const name of LINES) {
    const id = district.names.indexOf(name);
    const mine = district.roads.links.filter((l) => l.name === id);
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
    const centre = clearStretch(pts, blocked);
    if (!centre) continue;
    const track = (dir) => {
      const q = path(dir === 1 ? centre : reversed(centre));
      const o = { x: 0, z: 0 };
      const off = [];
      for (let s = 0; s < q.len; s += 4) off.push(pointOn(q, s, TRACK, o).x, o.z);
      off.push(pointOn(q, q.len, TRACK, o).x, o.z);
      return path(Float32Array.from(off));
    };
    lines.push({ name, tracks: [track(1), track(-1)] });
  }
  return lines;
}

// The longest stretch of a line, sampled every 4 m, that stays clear of blocked ground, less CLEAR at each end where
// it was cut; null when nothing useful is left.
function clearStretch(pts, blocked) {
  const p = path(Float32Array.from(pts));
  const at = { x: 0, z: 0 };
  let best = null;
  let run = null;
  for (let s = 0; s <= p.len; s += 4) {
    pointOn(p, s, 0, at);
    if (blocked(at.x, at.z)) {
      run = null;
      continue;
    }
    if (!run) run = { from: s, to: s, cutFrom: s > 0 };
    run.to = s;
    run.cutTo = s + 4 <= p.len;
    if (!best || run.to - run.from > best.to - best.from) best = run;
  }
  if (!best) return null;
  const from = best.from + (best.cutFrom ? CLEAR : 0), to = best.to - (best.cutTo ? CLEAR : 0);
  if (to - from < 80) return null;
  const out = [];
  for (let s = from; s < to; s += 4) out.push(pointOn(p, s, 0, at).x, at.z);
  out.push(pointOn(p, to, 0, at).x, at.z);
  return Float32Array.from(out);
}

// heightAt(x, z) for the cars' height; seed for their dwell times; blocked(x, z): ground the cars keep off.
export function createCableCars(district, { heightAt = () => 0, seed = 7, blocked = () => false } = {}) {
  let r = seed;
  const rand = () => ((r = (r * 16807) % 2147483647) / 2147483647);
  const lines = cableLines(district, blocked);
  const cars = [];
  const at = { x: 0, z: 0, heading: 0 };
  const place = (c) => {
    pointOn(c.track, c.s, 0, at);
    c.x = at.x;
    c.z = at.z;
    c.heading = at.heading;
    c.y = heightAt(c.x, c.z);
  };
  // Two a track on each line, spread along it.
  for (const line of lines)
    line.tracks.forEach((track, dir) => {
      for (let k = 0; k < 2; k++) {
        const c = { id: cars.length + 1, line, dir, track, s: track.len * (0.15 + 0.5 * k + 0.1 * dir), v: SPEED, dwell: 0, waiting: false, brake: 0, x: 0, z: 0, y: 0, heading: 0, half: CABLE.half, halfWidth: CABLE.halfWidth };
        place(c);
        cars.push(c);
      }
    });

  // How far ahead along its track the car must stop for the truck: Infinity when the truck is clear of the rails.
  function roomForTruck(c, truck) {
    for (let d = 0; d <= CABLE.lookAhead; d += 2) {
      const s = c.s + CABLE.half + d;
      if (s > c.track.len) break;
      pointOn(c.track, s, 0, at);
      // The truck's nearest point to the rails here: across them, and along them within its length.
      const ux = Math.sin(at.heading), uz = Math.cos(at.heading);
      const dx = truck.x - at.x, dz = truck.z - at.z;
      if (Math.abs(dz * ux - dx * uz) < CABLE.clearance && Math.abs(dx * ux + dz * uz) < TRUCK.half + 1) return Math.max(0, d - CABLE.stand);
    }
    return Infinity;
  }

  function stepCar(c, dt, truck) {
    if (c.dwell > 0) {
      c.dwell -= dt;
      c.v = 0;
      c.brake = 1;
      return;
    }
    const room = roomForTruck(c, truck);
    c.waiting = room < Infinity;
    // The fastest it can go and still stop in the room left, gently.
    const most = Math.min(SPEED, Math.sqrt(2 * CABLE.brake * room));
    c.v = c.v < most ? Math.min(most, c.v + CABLE.accel * dt) : most;
    c.brake = c.v < most - 0.01 || room < Infinity ? 1 : 0;
    const before = c.s;
    c.s += c.v * dt;
    if (Math.floor(c.s / CABLE.stopEvery) > Math.floor(before / CABLE.stopEvery) && c.s < c.track.len - 20) c.dwell = CABLE.dwell[0] + rand() * (CABLE.dwell[1] - CABLE.dwell[0]);
    if (c.s >= c.track.len) {
      c.dir = 1 - c.dir;
      c.track = c.line.tracks[c.dir];
      c.s = 0;
      c.dwell = CABLE.turnRound;
    }
    place(c);
  }

  // A truck driven into a car is stopped short against it, softly: no bounce, no bump, no hit.
  const fronts = [2.45, 0, -2.45];
  function holdTruck(truck) {
    const fx = Math.sin(truck.heading), fz = Math.cos(truck.heading);
    for (const c of cars) {
      if (Math.abs(c.x - truck.x) > 14 || Math.abs(c.z - truck.z) > 14 || truck.y - c.y > 3) continue;
      const gx = Math.sin(c.heading), gz = Math.cos(c.heading);
      for (const off of fronts) {
        const dx = truck.x + fx * off - c.x, dz = truck.z + fz * off - c.z;
        const along = dx * gx + dz * gz;
        const across = dz * gx - dx * gz;
        const pa = c.half + TRUCK.halfWidth - Math.abs(along);
        const pc = c.halfWidth + TRUCK.halfWidth - Math.abs(across);
        if (pa <= 0 || pc <= 0) continue;
        // Out along whichever side is nearer, with the truck's speed into the car taken away.
        const [nx, nz, depth] = pa < pc ? [gx * Math.sign(along), gz * Math.sign(along), pa] : [-gz * Math.sign(across), gx * Math.sign(across), pc];
        truck.x += nx * depth;
        truck.z += nz * depth;
        const vn = truck.vx * nx + truck.vz * nz;
        if (vn < 0) {
          truck.vx -= vn * nx;
          truck.vz -= vn * nz;
        }
      }
    }
  }

  return {
    cars,
    lines,
    step(dt, truck) {
      for (const c of cars) stepCar(c, dt, truck);
      holdTruck(truck);
    },
  };
}
