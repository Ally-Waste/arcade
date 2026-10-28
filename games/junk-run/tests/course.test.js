import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { COURSE, createCourse } from "../src/course.js";
import { createCableCars } from "../src/cable-cars.js";
import { pileOf, resolvePlace } from "../src/dispatch.js";
import { decodeDistrict } from "../src/district-format.js";
import { sampleHeight } from "../src/ground.js";
import { RULES, createRun } from "../src/run.js";
import { STEP, createTruck, speedOf, stepTruck } from "../src/truck.js";
import { createWorld } from "../src/world.js";

const district = decodeDistrict(gunzipSync(readFileSync(new URL("../src/data/district.bin.gz", import.meta.url))));
const course = createCourse(district);
const world = createWorld(district, course);
const height = (s) => sampleHeight(district.terrain, s.x, s.z);

const insideRing = (ring, x, z) => {
  let hit = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [xi, zi, xj, zj] = [ring[i], ring[i + 1], ring[j], ring[j + 1]];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) hit = !hit;
  }
  return hit;
};
// Metres along the route line to its nearest point to (x, z).
const line = Array.from(course.line);
const along = (x, z) => {
  let best = { d: Infinity, s: 0 };
  let s = 0;
  for (let k = 2; k < line.length; k += 2) {
    const ax = line[k - 2], az = line[k - 1], ex = line[k] - ax, ez = line[k + 1] - az;
    const len = Math.hypot(ex, ez);
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (len * len || 1)));
    const d = Math.hypot(x - ax - ex * t, z - az - ez * t);
    if (d < best.d) best = { d, s: s + t * len };
    s += len;
  }
  return best;
};

test("every stop is a curb lane on a real street: off the sidewalk, out of buildings, a few metres from the curb", () => {
  for (const s of course.jobs) {
    assert.ok(!district.blocks.some((r) => insideRing(r, s.x, s.z)), `${s.name} is on a sidewalk`);
    assert.ok(!district.buildings.some((b) => insideRing(b.ring, s.x, s.z)), `${s.name} is inside a building`);
    const curb = Math.hypot(s.curb.x - s.x, s.curb.z - s.z);
    assert.ok(curb <= 3.01, `${s.name} is ${curb.toFixed(1)} m from its curb`);
    const behind = { x: s.curb.x + s.out.x * 1.2, z: s.curb.z + s.out.z * 1.2 };
    assert.ok(!district.buildings.some((b) => insideRing(b.ring, behind.x, behind.z)), `${s.name}: the pile would stand in a building`);
  }
});

test("a curb side flips which side of the street the ring sits on", () => {
  const place = ["POWELL ST", "SUTTER ST", "BUSH ST", 40];
  const right = resolvePlace(district, [...place, "right"]);
  const left = resolvePlace(district, [...place, "left"]);
  assert.ok(Math.hypot(right.x - left.x, right.z - left.z) > 4);
  assert.ok(right.out.x * left.out.x + right.out.z * left.out.z < -0.99);
});

test("a run is five stops, each a big pile of eight bulky pieces, and the box holds every pile", () => {
  assert.deepEqual(pileOf(["couch", "mattress", "tv"]), { items: ["couch", "mattress", "tv"], units: 6, lb: 250 });
  assert.equal(course.jobs.length, 5);
  for (const [job, [, , headline]] of course.jobs.map((j, i) => [j, COURSE.stops[i]])) {
    assert.equal(job.pile.items.length, 8, `${job.name} has ${job.pile.items.length} pieces`);
    for (const kind of headline) assert.ok(job.pile.items.includes(kind), `${job.name} shows its ${kind}`);
  }
  assert.equal(createRun(course).capacity, course.jobs.reduce((n, j) => n + j.pile.units, 0));
});

test("the route runs from the start gantry through every stop in order to the station: up Nob Hill, along Market", () => {
  const stops = course.jobs.map((j) => along(j.x, j.z));
  for (const [i, s] of stops.entries()) assert.ok(s.d < 9, `stop ${i + 1} is ${s.d.toFixed(1)} m off the route`);
  assert.ok(stops.every((s, i) => i === 0 || s.s > stops[i - 1].s), `stops in route order: ${stops.map((s) => Math.round(s.s)).join(" ")}`);
  const station = along(course.transfer.centre.x, course.transfer.centre.z);
  assert.ok(station.s > stops.at(-1).s && station.d < 3, "the station is the end of the route");
  const start = along(course.start.x, course.start.z);
  assert.ok(start.s < stops[0].s, "the truck waits behind the first stop");
  const gantry = course.gates[0];
  assert.equal(gantry.kind, "start");
  assert.ok(Math.abs(Math.atan2(Math.sin(gantry.heading - course.start.heading), Math.cos(gantry.heading - course.start.heading))) < 0.2, "the truck faces through the gantry");
  const heights = [];
  for (let k = 0; k < line.length; k += 2) heights.push(sampleHeight(district.terrain, line[k], line[k + 1]));
  assert.ok(Math.max(...heights) - Math.min(...heights) > 40, `the route climbs ${Math.round(Math.max(...heights) - Math.min(...heights))} m`);
  assert.ok(height(course.jobs[0]) > 50, "the first stop is at the top of the climb");
  const market = district.names.indexOf("MARKET ST");
  assert.ok([...course.links].some((i) => district.roads.links[i].name === market), "the route runs along Market St");
  assert.ok(course.length > 2000 && course.length < 3200, `${Math.round(course.length)} m`);
});

// The ground a truck can reach from the start, flood-filled on a 1 m grid: every cell where the truck's 1.1 m circle
// touches no wall. The course is sealed when none of it lies far from the corridor's streets.
function reachable() {
  const segs = [];
  for (const i of course.links) {
    const l = district.roads.links[i];
    for (let k = 2; k < l.pts.length; k += 2) segs.push([l.pts[k - 2], l.pts[k - 1], l.pts[k] - l.pts[k - 2], l.pts[k + 1] - l.pts[k - 1], l.width]);
  }
  const off = (x, z) => Math.min(...segs.map(([ax, az, ex, ez, w]) => {
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez)));
    return Math.hypot(x - ax - ex * t, z - az - ez * t) - w / 2;
  }));
  const key = (i, j) => i * 100000 + j;
  const seen = new Set([key(Math.round(course.start.x), Math.round(course.start.z))]);
  let front = [[Math.round(course.start.x), Math.round(course.start.z)]];
  const hit = { x: 0, z: 0, nx: 0, nz: 0, depth: 0 };
  let farthest = 0;
  while (front.length) {
    const next = [];
    for (const [i, j] of front) {
      farthest = Math.max(farthest, off(i, j));
      if (farthest > 45) return { seen, farthest, at: [i, j] };
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = key(i + di, j + dj);
        if (seen.has(k)) continue;
        seen.add(k);
        if (world.walls.pushCircle(i + di, j + dj, 1.1, 0.5, hit).depth > 0) continue;
        next.push([i + di, j + dj]);
      }
    }
    front = next;
  }
  return { seen, farthest };
}
const reach = reachable();
const reached = (p) => reach.seen.has(Math.round(p.x) * 100000 + Math.round(p.z));

test("the course is sealed: barriers, barricades and solid curbs keep the truck on its streets", () => {
  assert.ok(reach.farthest <= 45, `the truck gets ${reach.farthest.toFixed(0)} m off the course at ${reach.at}`);
  for (const j of course.jobs) assert.ok(reached(j), `${j.name}'s ring can be reached`);
  assert.ok(reached(course.transfer), "the station's ring can be reached");
  const shortcut = district.roads.links[[...course.shortcutLinks][0]];
  assert.ok(reached({ x: (shortcut.pts[0] + shortcut.pts.at(-2)) / 2, z: (shortcut.pts[1] + shortcut.pts.at(-1)) / 2 }), "the shortcut is open");
});

test("side streets are barricaded, and a barricade straight ahead of a turn points the way with chevrons", () => {
  const barricades = course.barriers.filter((b) => b.kind === "barricade");
  assert.ok(barricades.length > 30, `${barricades.length} barricades`);
  assert.ok(barricades.filter((b) => b.chevron).length >= 6, "chevrons at the turns");
  assert.equal(course.gates.filter((g) => g.kind === "checkpoint").length, 5, "an arch at every stop");
  assert.equal(course.gates.at(-1).kind, "finish");
});

test("a barrier is solid but forgiving: the truck bounces off it, loses speed and stays on the course", () => {
  // Down Kearny St at 20 m/s, steered 25° into its west barrier.
  const kearny = district.names.indexOf("KEARNY ST");
  const l = district.roads.links.find((k, i) => k.name === kearny && course.links.has(i) && Math.hypot(k.pts.at(-2) - k.pts[0], k.pts.at(-1) - k.pts[1]) > 60);
  const x = (l.pts[0] + l.pts.at(-2)) / 2, z = (l.pts[1] + l.pts.at(-1)) / 2;
  const along = Math.atan2(l.pts.at(-2) - l.pts[0], l.pts.at(-1) - l.pts[1]);
  const truck = createTruck({ x, z, heading: along }, world);
  for (const side of [1, -1]) {
    Object.assign(truck, createTruck({ x, z, heading: along + side * 0.45 }, world));
    truck.vx = Math.sin(truck.heading) * 20;
    truck.vz = Math.cos(truck.heading) * 20;
    let bump = 0;
    for (let i = 0; i < 2 / STEP; i++) {
      stepTruck(truck, { throttle: 0, brake: 0, steer: 0, handbrake: false }, STEP, world);
      bump = Math.max(bump, truck.bump);
      assert.ok(course.inside(truck.x, truck.z), `through the barrier at ${truck.x.toFixed(1)}, ${truck.z.toFixed(1)}`);
    }
    assert.ok(bump >= RULES.contact, `a contact at ${bump.toFixed(1)} m/s`);
    assert.ok(speedOf(truck) > 4 && speedOf(truck) < 20, `glanced off at ${speedOf(truck).toFixed(1)} m/s`);
  }
});

test("nothing that could be driven through stands on the course: cable cars keep to their lines off it", () => {
  const cable = createCableCars(district, { blocked: course.inside });
  assert.ok(cable.cars.length > 0, "the cable cars still run, off the course");
  const away = { x: 5000, z: 5000, y: 0, heading: 0, vx: 0, vz: 0, yawRate: 0 };
  for (let i = 0; i < 300 / STEP; i++) {
    cable.step(STEP, away);
    if (i % 60 === 0) for (const c of cable.cars) assert.ok(!course.inside(c.x, c.z), `cable car ${c.id} on the course at ${c.x.toFixed(0)}, ${c.z.toFixed(0)}`);
  }
  for (const j of course.jobs) {
    assert.ok(course.inside(j.x, j.z), `${j.name}'s ring is on the course`);
    assert.ok(!course.inside(j.curb.x + j.out.x * 1.5, j.curb.z + j.out.z * 1.5), `${j.name}'s sidewalk is not`);
  }
});

test("the transfer station is a shed off the street: its ring inside, the way in from the curb lane clear", () => {
  const site = course.transfer.station;
  const [a, o] = site.local(course.transfer.x, course.transfer.z);
  assert.ok(Math.abs(a) < 17 - 7.5 && o > 7.5 && o < 26 - 7.5, `the ring at ${a.toFixed(1)}, ${o.toFixed(1)} sits inside the shed`);
  const plain = createWorld(district);
  const street = site.at(a, -site.sidewalk - 4);
  const y = sampleHeight(district.terrain, street.x, street.z) + 0.5;
  assert.ok(plain.walls.raycast(street.x, street.z, course.transfer.x, course.transfer.z, y) < 1, "a building stood there before the station");
  assert.equal(world.walls.raycast(street.x, street.z, course.transfer.x, course.transfer.z, y), 1, "the drive in is open");
  const back = site.at(a, 30);
  assert.ok(world.walls.raycast(course.transfer.x, course.transfer.z, back.x, back.z, y) < 1, "the back wall stops the truck");
});
