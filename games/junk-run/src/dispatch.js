// The dispatch list: every stop a shift can send the truck to, in order, and the transfer station. The order is the
// difficulty ramp and teaches the map: the flats along Market first, then up Nob Hill, then across SoMa to the
// station at its south edge under the freeway. Each box's piles add up to the 8-unit capacity, so the box is full
// when the last stop before the station is loaded.
//
// A place is written as a block of a real street: [street, from cross street, toward cross street, metres along,
// curb side seen driving that way]. It resolves against the district's street centrelines and curb outlines to a
// ring in the curb lane, the curb point behind it and the street's direction there.

import { JUNK_KINDS } from "./junk-models.js";

// [name, place, pile], box by box. A pile is the items left at that curb; its weight and box units are theirs
// added up, and the heavier stops have the bigger piles. Each box's piles fill the 8 units exactly. The first box
// runs down Market and into SoMa, the second stays near the station, the third climbs Powell, the fourth climbs
// California St to the top of Nob Hill and comes back down to SoMa.
export const RAMP = [
  ["Market St", ["MARKET ST", "MONTGOMERY ST", "04TH ST", 244, "right"], ["couch", "bags"]],
  ["Market & 4th", ["MARKET ST", "04TH ST", "05TH ST", 90, "left"], ["boxes", "bags"]],
  ["4th & Howard", ["04TH ST", "HOWARD ST", "FOLSOM ST", 60, "right"], ["tv", "bags"]],

  ["Folsom & 5th", ["FOLSOM ST", "05TH ST", "04TH ST", 60, "left"], ["fridge", "boxes"]],
  ["5th & Howard", ["05TH ST", "HOWARD ST", "MISSION ST", 50, "right"], ["mattress", "boxes", "bags"]],

  ["4th & Mission", ["04TH ST", "MISSION ST", "HOWARD ST", 80, "right"], ["armchair", "boxes"]],
  ["Powell & Sutter", ["POWELL ST", "SUTTER ST", "BUSH ST", 40, "right"], ["mattress", "bags"]],
  ["5th & Market", ["05TH ST", "MARKET ST", "MISSION ST", 80, "left"], ["tv", "bags"]],

  ["California & Kearny", ["CALIFORNIA ST", "KEARNY ST", "GRANT AVE", 90, "right"], ["boxes", "bags"]],
  ["Mason & Pine", ["MASON ST", "PINE ST", "CALIFORNIA ST", 50, "right"], ["fridge", "boxes"]],
  ["4th & Jessie", ["04TH ST", "JESSIE ST", "MISSION ST", 30, "left"], ["tv", "bags"]],

  ["2nd & Folsom", ["02ND ST", "FOLSOM ST", "HOWARD ST", 60, "right"], ["couch", "boxes"]],
  ["3rd & Folsom", ["03RD ST", "FOLSOM ST", "HOWARD ST", 60, "left"], ["dresser", "boxes", "bags"]],
];
// After the last stop the list starts again at the second box, past the first minute's teaching stops.
export const LOOP_FROM = 3;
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
  return {
    x: centre.x + nx * off,
    z: centre.z + nz * off,
    curb: { x: centre.x + nx * curb, z: centre.z + nz * curb },
    out: { x: nx, z: nz }, // from the street toward the sidewalk
    heading: Math.atan2(ux, uz),
  };
}

// The whole dispatch for a district: the jobs in order, where the list loops, and the transfer station.
export function createDispatch(district) {
  const jobs = RAMP.map(([name, place, items]) => ({ name, pile: pileOf(items), ...resolvePlace(district, place) }));
  return { jobs, loopFrom: LOOP_FROM, transfer: { name: TRANSFER[0], ...resolvePlace(district, TRANSFER[1]) } };
}
