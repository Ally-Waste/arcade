// The shift's five stops, in order, then the transfer station, where the dump ends the shift. The order shows off
// the district: a flat stop down Market first, then up Mason St to the top of Nob Hill (the crests on the way are
// where the air is), down California St, and back across Market into SoMa, where Minna St, an alley a truck barely
// fits, is the shortcut and the last stop. The station is at SoMa's south edge under the freeway.
//
// A place is written as a block of a real street: [street, from cross street, toward cross street, metres along,
// curb side seen driving that way]. It resolves against the district's street centrelines and curb outlines to a
// ring in the curb lane, the curb point behind it and the street's direction there.

import { JUNK_KINDS } from "./junk-models.js";

// [name, place, headline pieces]. pileLook tops each up to a full pile; its weight and box units are all its
// pieces' added up.
export const STOPS = [
  ["Market St", ["MARKET ST", "MONTGOMERY ST", "04TH ST", 244, "right"], ["couch", "mattress", "boxspring", "tv"]],
  ["Powell & Post", ["POWELL ST", "POST ST", "SUTTER ST", 40, "right"], ["fridge", "dresser", "mattress", "boxspring"]],
  ["4th & Jessie", ["04TH ST", "JESSIE ST", "MISSION ST", 30, "left"], ["washer", "dryer", "armchair"]],
  ["Minna St", ["MINNA ST", "03RD ST", "04TH ST", 50, "right"], ["desk", "bookshelf", "recliner", "tv"]],
  ["3rd & Folsom", ["03RD ST", "FOLSOM ST", "HOWARD ST", 60, "left"], ["couch", "dresser", "mattress", "boxspring"]],
];
export const TRANSFER = ["Transfer station", ["HARRISON ST", "04TH ST", "03RD ST", 60, "right"]];

export const pileOf = (items) => ({
  items,
  units: items.reduce((n, kind) => n + JUNK_KINDS[kind].units, 0),
  lb: items.reduce((n, kind) => n + JUNK_KINDS[kind].lb, 0),
});

const CURB_LANE = 3; // m from the curb to the ring's centre: a parked truck's half width and a little room
const SIDEWALK = 2.5; // m between a building front and the curb where a block has no curb outline
const MIN_BLOCK_AREA = 1500; // m²: smaller curb outlines are medians and islands, not the sidewalk of a block

export function intersection(district, a, b) {
  const ia = district.names.indexOf(a);
  const ib = district.names.indexOf(b);
  if (ia < 0 || ib < 0) return null;
  const seen = new Map();
  for (const l of district.roads.links) {
    for (const n of [l.a, l.b]) {
      const mask = (seen.get(n) ?? 0) | (l.name === ia ? 1 : 0) | (l.name === ib ? 2 : 0);
      seen.set(n, mask);
      if (mask === 3) return { x: district.roads.nodes[2 * n], z: district.roads.nodes[2 * n + 1] };
    }
  }
  return null;
}

function ringArea(r) {
  let a = 0;
  for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length;
    a += r[i] * r[j + 1] - r[j] * r[i + 1];
  }
  return Math.abs(a / 2);
}

// Distance along the ray (x, z) + t (dx, dz) to the first edge of any of the rings.
function rayToRings(rings, x, z, dx, dz) {
  let best = Infinity;
  for (const r of rings) {
    for (let i = 0; i < r.length; i += 2) {
      const j = (i + 2) % r.length;
      const ax = r[i], az = r[i + 1], ex = r[j] - ax, ez = r[j + 1] - az;
      const den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((ax - x) * ez - (az - z) * ex) / den;
      const s = ((ax - x) * dz - (az - z) * dx) / den;
      if (t > 0 && s >= 0 && s <= 1 && t < best) best = t;
    }
  }
  return best;
}

// The nearest point on a named street's centreline.
function onStreet(district, street, x, z) {
  const id = district.names.indexOf(street);
  let best = null;
  for (const l of district.roads.links) {
    if (l.name !== id) continue;
    const p = l.pts;
    for (let k = 2; k < p.length; k += 2) {
      const ax = p[k - 2], az = p[k - 1], ex = p[k] - ax, ez = p[k + 1] - az;
      const len2 = ex * ex + ez * ez;
      if (len2 < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / len2));
      const cx = ax + ex * t, cz = az + ez * t;
      const d = Math.hypot(x - cx, z - cz);
      if (!best || d < best.d) best = { d, x: cx, z: cz, width: l.width };
    }
  }
  return best;
}

export function resolvePlace(district, [street, from, toward, metres, side]) {
  const a = intersection(district, street, from);
  const b = intersection(district, street, toward);
  if (!a || !b) throw new Error(`no block of ${street} from ${from} toward ${toward}`);
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const ux = (b.x - a.x) / len;
  const uz = (b.z - a.z) / len;
  const centre = onStreet(district, street, a.x + ux * metres, a.z + uz * metres);
  // The right of travel along (ux, uz) is (-uz, ux) in this frame (x east, z south).
  const s = side === "right" ? 1 : -1;
  const nx = -uz * s;
  const nz = ux * s;
  // The curb is the street's half width, unless a block's curb outline or a building front comes first: some
  // streets (Market's two carriageways) carry their full width on each centreline, and some blocks have no outline.
  const sidewalks = district.blocks.filter((r) => ringArea(r) >= MIN_BLOCK_AREA);
  const curb = Math.min(
    centre.width / 2,
    rayToRings(sidewalks, centre.x, centre.z, nx, nz),
    rayToRings(district.buildings.map((b) => b.ring), centre.x, centre.z, nx, nz) - SIDEWALK,
  );
  const off = Math.max(0, curb - CURB_LANE);
  const cx = centre.x + nx * curb, cz = centre.z + nz * curb;
  return {
    x: centre.x + nx * off,
    z: centre.z + nz * off,
    curb: { x: cx, z: cz },
    out: { x: nx, z: nz }, // from the street toward the sidewalk
    // m of sidewalk between the curb and the building fronts behind it
    sidewalk: Math.min(6, rayToRings(district.buildings.map((b) => b.ring), cx, cz, nx, nz)),
    heading: Math.atan2(ux, uz),
  };
}

// A stop's whole pile: its headline pieces and more bulky stuff left with them (another mattress or box spring, a
// chair, a desk, an old TV), eight pieces in all, so every stop is a big pile on the curb. Deterministic per stop.
const LOOSE = [["mattress", 1], ["boxspring", 1], ["armchair", 1], ["tv", 1], ["desk", 1], ["bookshelf", 1], ["recliner", 1], ["dresser", 1]];
const PIECES = 8;
export const pileLook = (items, seed) => {
  let r = seed * 9301 + 49297;
  const rand = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const total = LOOSE.reduce((n, [, w]) => n + w, 0);
  const loose = [];
  while (items.length + loose.length < PIECES) {
    let pick = rand() * total;
    loose.push(LOOSE.find(([, w]) => (pick -= w) <= 0)[0]);
  }
  return [...items, ...loose];
};

// The transfer station: an open tipping-floor shed on the lot behind the station's curb, its open side to the
// street. Local frame: `a` metres along the street from the middle of the shed, `o` metres in from its front line
// (the back of the sidewalk). The ring is inside, on the left of the floor; the dump lands on the right, and the
// appliances go to a recycling bay walled off in the back right corner, clear of the way in.
export const STATION = { width: 34, depth: 26, roof: 10.2, wall: 0.4, columns: [-17, 4, 17], ring: [-6, 11], heap: [3, 17], heapSize: [9, 9], recycle: [12.8, 20.3], recycleSize: [7.6, 10.6] };
export function stationSite(place) {
  const ux = Math.sin(place.heading), uz = Math.cos(place.heading);
  const ox = place.out.x, oz = place.out.z;
  const fx = place.curb.x + ox * place.sidewalk, fz = place.curb.z + oz * place.sidewalk;
  const at = (a, o) => ({ x: fx + ux * a + ox * o, z: fz + uz * a + oz * o });
  const { width: W, depth: D } = STATION;
  const corners = [at(-W / 2, 0), at(W / 2, 0), at(W / 2, D), at(-W / 2, D)];
  const local = (x, z) => [(x - fx) * ux + (z - fz) * uz, (x - fx) * ox + (z - fz) * oz];
  const heap = at(...STATION.heap);
  const bin = at(...STATION.recycle);
  const [rw, rd] = STATION.recycleSize;
  const [ra, ro] = STATION.recycle;
  const box = (a0, a1, o0, o1) => Float32Array.from([at(a0, o0), at(a1, o0), at(a1, o1), at(a0, o1)].flatMap((p) => [p.x, p.z]));
  const T = STATION.wall;
  return {
    at,
    local,
    sidewalk: place.sidewalk,
    yaw: Math.atan2(ox, oz), // facing into the shed
    hand: Math.sign(oz * ux - ox * uz), // +1 when the street runs to the right, seen facing into the shed
    ring: Float32Array.from(corners.flatMap((c) => [c.x, c.z])),
    target: at(...STATION.ring),
    floor: { x: heap.x, z: heap.z, yaw: Math.atan2(ox, oz), width: STATION.heapSize[0], depth: STATION.heapSize[1] },
    recycle: { x: bin.x, z: bin.z, yaw: Math.atan2(ox, oz), width: rw - 1, depth: rd - 1 },
    // The shed's solid parts, as footprints the truck hits: the back and side walls and the front columns.
    walls: [
      box(-W / 2, W / 2, D - T, D),
      box(-W / 2, -W / 2 + T, 0, D),
      box(W / 2 - T, W / 2, 0, D),
      ...STATION.columns.map((a) => box(a - 0.22, a + 0.22, 0.2, 0.64)),
      // The recycling bay's low walls, across its front and down its open side; the shed's walls close the rest.
      box(ra - rw / 2, ra + rw / 2, ro - rd / 2, ro - rd / 2 + T),
      box(ra - rw / 2, ra - rw / 2 + T, ro - rd / 2, ro + rd / 2),
    ],
    // True on the shed or its driveway across the sidewalk, where street furniture must not stand.
    inside(x, z) {
      const [a, o] = local(x, z);
      return Math.abs(a) < W / 2 + 1 && o > -place.sidewalk - 1 && o < D + 1;
    },
    // True when a footprint reaches into the shed (with a metre to spare): such a building gives way to it.
    covers(ring) {
      for (let k = 0; k < ring.length; k += 2) {
        const [a, o] = local(ring[k], ring[k + 1]);
        if (Math.abs(a) < W / 2 + 1 && o > -1 && o < D + 1) return true;
      }
      for (let a = -W / 2; a <= W / 2; a += 2)
        for (let o = 0; o <= D; o += 2) {
          const p = at(a, o);
          if (insideFlat(ring, p.x, p.z)) return true;
        }
      return false;
    },
  };
}

function insideFlat(r, x, z) {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  }
  return c;
}

// The whole dispatch for a district: the jobs in order and the transfer station.
export function createDispatch(district) {
  const jobs = STOPS.map(([name, place, items], i) => {
    return { name, pile: pileOf(pileLook(items, i + 1)), ...resolvePlace(district, place) };
  });
  const place = resolvePlace(district, TRANSFER[1]);
  const station = stationSite(place);
  return { jobs, transfer: { name: TRANSFER[0], ...place, x: station.target.x, z: station.target.z, station } };
}
