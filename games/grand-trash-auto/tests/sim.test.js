import assert from "node:assert/strict";
import { test } from "node:test";
import { autoDrive } from "../src/game/autodrive.js";
import { CATALOG, DEMO, SERVICES, VALET_RUN, valetCan } from "../src/game/content.js";
import { clockAt, grabMeter, grabZone, pickServices, ROUND_SECONDS, ROAD, Sim } from "../src/game/sim.js";

const DT = 1 / 60;
const idle = { arm: false, dispatch: false, service: false };
const KERB = 8.4; // a kerb-lane position the loader can reach from

// A quiet street to test one thing on.
function clear(sim) {
  sim.seg.obstacles.length = 0;
  sim.seg.bins.length = 0;
  return sim;
}

// Drive straight along the street in a lane until the truck reaches s.
function cruise(sim, s, x = sim.truck.x) {
  sim.place(sim.truck.s, x);
  while (sim.truck.s < s && !sim.done) sim.step(DT, 0);
}

function driveUntil(sim, done, seconds = 150) {
  for (let i = 0; i < seconds / DT && !sim.done && !done(); i++) sim.step(DT, autoDrive(sim));
  return done();
}

test("an all-bot round ends at three minutes with a positive score", () => {
  const sim = new Sim({ seed: 5 });
  while (!sim.done) sim.step(DT, autoDrive(sim));
  assert.ok(sim.finalScore > 0);
  assert.ok(sim.stats.yards > 3, `hauled ${sim.stats.yards} yd`);
  assert.ok(sim.events.some((e) => e.k === "end"));
});

test("rounds with the same seed and inputs are identical", () => {
  const a = new Sim({ seed: 42 });
  const b = new Sim({ seed: 42 });
  for (let i = 0; i < 60 / DT; i++) {
    a.step(DT, autoDrive(a));
    b.step(DT, autoDrive(b));
  }
  assert.equal(a.finalScore, b.finalScore);
  assert.deepEqual(a.stats, b.stats);
});

test("the wheel turns the truck, and level hands settle it back along the street", () => {
  const sim = clear(new Sim({ seed: 1, bots: idle }));
  const h0 = sim.truck.h;
  for (let i = 0; i < 0.6 / DT; i++) sim.step(DT, 1);
  assert.ok(sim.truck.h > h0 + 0.25, "turned right");
  assert.ok(sim.truck.x > 5.25, "and moved right across the road");
  for (let i = 0; i < 3 / DT; i++) sim.step(DT, 0);
  assert.ok(Math.abs(sim.truck.h - h0) < 0.05, `settled at ${sim.truck.h}`);
});

test("the kerb stops the truck leaving the road", () => {
  const sim = clear(new Sim({ seed: 1, bots: idle }));
  let hitKerb = false;
  for (let i = 0; i < 4 / DT && sim.truck.s < 150; i++) {
    sim.step(DT, sim.truck.x < 8 ? 0.6 : 0.2);
    hitKerb ||= sim.truck.kerb;
    assert.ok(Math.abs(sim.truck.x) <= ROAD.maxX + 0.2, `x ${sim.truck.x}`);
  }
  assert.ok(hitKerb);
});

test("any turn is open: a right at the junction puts the truck on that street", () => {
  const sim = clear(new Sim({ seed: 9, bots: idle }));
  sim.arrivedAt = 1e6;
  const right = sim.opts[2].key;
  sim.act("dispatch", { a: "pick", i: 2 });
  assert.ok(driveUntil(sim, () => sim.seg.key === right, 40));
  assert.equal(sim.seg.dir, 1);
  assert.equal(sim.stats.offRoute, 0);
});

test("ignoring the suggested turn is allowed, and the GPS routes back to it", () => {
  const sim = clear(new Sim({ seed: 9, bots: idle }));
  sim.arrivedAt = 1e6; // stay on this property for the whole test
  sim.act("dispatch", { a: "pick", i: 0 });
  const wanted = sim.opts[0].key;
  const start = sim.seg;
  const score = sim.score;
  while (sim.seg === start) sim.step(DT, 0); // sail straight past the left
  assert.equal(sim.stats.offRoute, 1);
  assert.equal(sim.score, score, "no fine for choosing another street");
  assert.deepEqual(sim.goal, { edge: wanted });
  assert.ok(driveUntil(sim, () => sim.seg.key === wanted, 120));
});

test("a U-turn in the street works and what was on it stays put", () => {
  const sim = clear(new Sim({ seed: 9, bots: idle }));
  sim.seg.bins.push({ id: 999, s: 120, side: 1, kind: "cardboard", look: "cardboard", state: "out" });
  const bin = sim.seg.bins[0];
  const key = sim.seg.key;
  cruise(sim, 60, -6);
  for (let i = 0; i < 8 / DT && sim.seg.dir === 0; i++) sim.step(DT, 1);
  assert.equal(sim.seg.key, key);
  assert.equal(sim.seg.dir, 2, "now heading back the other way");
  // The same pickup, 120 m from the south end on the east kerb, seen from the new direction.
  assert.equal(bin.s, sim.seg.L - 120);
  assert.equal(bin.side, -1);
});

test("the loader only catches a pickup from that side's kerb lane", () => {
  const sim = clear(new Sim({ seed: 3, bots: idle }));
  sim.seg.bins.push({ id: 999, s: 60, side: 1, kind: "cardboard", look: "cardboard", state: "out" });
  cruise(sim, 59, 1.75);
  sim.act("arm", { a: "grab", side: 1 });
  sim.step(DT, 0);
  assert.equal(sim.seg.bins[0].state, "out");
  assert.ok(sim.events.some((e) => e.k === "noreach"));

  sim.place(59, KERB);
  sim.truck.grab = null;
  sim.truck.cool = 0;
  sim.act("arm", { a: "grab", side: 1 });
  sim.step(DT, 0);
  assert.equal(sim.seg.bins[0].state, "got");
  assert.equal(sim.truck.fill, 1);
});

test("a pickup that does not fit becomes a Trailer Full lead", () => {
  const sim = clear(new Sim({ seed: 5, bots: idle }));
  const couch = { id: 997, s: 60, side: 1, kind: "waste", item: "Couch/Sofa", yards: 3, look: "couch", state: "out" };
  sim.seg.bins.push(couch);
  sim.truck.fill = sim.capacity - 1;
  cruise(sim, 59, KERB);
  sim.act("arm", { a: "grab", side: 1 });
  sim.step(DT, 0);
  assert.equal(couch.state, "out", "a 3-yard couch does not fit in 1 yard");
  assert.ok(sim.events.some((e) => e.k === "full"));
  cruise(sim, 75);
  assert.equal(couch.state, "lead");
  assert.equal(sim.callbacks, 1);
});

test("the transfer station empties the trailer and the yard swaps it", () => {
  const sim = clear(new Sim({ seed: 6, bots: idle }));
  sim.truck.fill = 9;
  sim.act("dispatch", { a: "goal", kind: "transfer" });
  assert.ok(driveUntil(sim, () => sim.seg.kind === "transfer" && sim.seg.done, 90));
  assert.ok(sim.truck.fill < 9);
  assert.ok(sim.events.some((e) => e.k === "dumped"));
  sim.act("dispatch", { a: "goal", kind: "yard" });
  assert.ok(driveUntil(sim, () => sim.seg.kind === "yard" && sim.seg.done, 90));
  assert.equal(sim.truck.trailer, 30);
});

test("the trailer can clip things the truck missed", () => {
  const sim = clear(new Sim({ seed: 14, bots: idle }));
  sim.seg.obstacles.push({ id: 996, kind: "lane", what: "cone", s: sim.truck.s - 6, x: sim.truck.x, hw: 0.5, hl: 0.5, hit: false });
  sim.step(DT, 0);
  assert.ok(sim.events.find((e) => e.k === "crash")?.trailer);
});

test("every street off the junction ahead is ready to drive", () => {
  const sim = new Sim({ seed: 17 });
  for (let i = 0; i < 90 / DT; i++) {
    sim.step(DT, autoDrive(sim));
    assert.ok(sim.segments.length <= 5);
    for (const [k, o] of sim.opts.entries()) assert.equal(!!o, !!sim.nexts[k]);
    assert.ok(sim.segments.includes(sim.next));
  }
});

test("the GPS takes the crew to each property over two stoplights", () => {
  let reachedAll = 0;
  for (const seed of [4, 5, 6, 7]) {
    const sim = new Sim({ seed });
    const stages = [];
    let last = null;
    while (!sim.done) {
      sim.step(DT, autoDrive(sim));
      if (sim.seg === last) continue;
      last = sim.seg;
      if (sim.seg.kind !== "commute" && stages.at(-1) !== sim.stage) stages.push(sim.stage);
    }
    assert.deepEqual(stages.slice(0, 2), ["garden", "luxury"], `seed ${seed}`);
    if (stages[2] === "urban") reachedAll++;
  }
  assert.ok(reachedAll >= 3, `${reachedAll} of 4 bot crews reached the third property`);
});

test("a red light stops the truck at the line until it turns green", () => {
  const sim = new Sim({ seed: 2, bots: idle });
  sim.t = 60; // time to head for the next property
  assert.ok(driveUntil(sim, () => sim.seg.kind === "commute", 120));
  sim.seg.obstacles.length = 0;
  const leg = sim.seg;
  sim.r = () => 0.9; // roll red
  let stopped = 0;
  for (let i = 0; i < 12 / DT && sim.seg === leg && leg.light.state !== "green"; i++) {
    sim.step(DT, autoDrive(sim));
    if (leg.light.state === "red" && sim.truck.speed < 0.2) stopped++;
    assert.ok(sim.seg !== leg || sim.truck.s < leg.L - ROAD.half || leg.light.state !== "red", "ran the red");
  }
  assert.ok(stopped > 10, "the truck waited at the line");
  assert.ok(sim.events.some((e) => e.k === "light" && e.waited));
});

test("a resident waits for a truck that is nearly on them, and is only hit if steered into", () => {
  const ped = () => ({ id: 995, kind: "ped", what: "resident", s: 110, x: ROAD.half + 0.6, from: 1, pace: 1.5, state: "wait", hw: 0.45, hl: 0.45, hit: false });
  const safe = clear(new Sim({ seed: 3, bots: idle }));
  safe.seg.obstacles.push(ped());
  cruise(safe, 130, 5.25);
  assert.equal(safe.seg.obstacles[0].hit, false, "they held back from the middle lane");

  const sim = clear(new Sim({ seed: 3, bots: idle }));
  sim.seg.obstacles.push(ped());
  sim.score = 1000;
  cruise(sim, 80, 5.25);
  assert.equal(sim.seg.obstacles[0].state, "cross");
  sim.place(98, sim.seg.obstacles[0].x - 0.4); // swerve straight at them
  cruise(sim, 130);
  assert.ok(sim.seg.obstacles[0].hit);
  assert.equal(sim.score, 700);
});

test("the shift runs from 3 AM to 9 PM and the truck speeds up", () => {
  assert.equal(clockAt(0), 3);
  assert.equal(clockAt(ROUND_SECONDS), 21);
  const sim = clear(new Sim({ seed: 1, bots: idle }));
  for (let i = 0; i < 5 / DT; i++) sim.step(DT, 0);
  const early = sim.truck.speed;
  sim.t = 170;
  for (let i = 0; i < 3 / DT && sim.truck.s < sim.seg.L - 40; i++) sim.step(DT, 0);
  assert.ok(sim.truck.speed > early + 3, `${early} -> ${sim.truck.speed}`);
});

test("with an auto crewmate on customer service there are no return pickups", () => {
  const sim = new Sim({ seed: 11, bots: { ...idle, service: true } });
  sim.complain("missed", "Building 3 Lot");
  const c = sim.complaints[0];
  sim.act("service", { a: "reply", id: c.id, i: c.opts.findIndex((o) => o.callback) });
  assert.equal(sim.callbacks, 0);
  assert.ok(!sim.events.some((e) => e.k === "reply" && e.callback));
});

test("a best reply that promises a return pickup puts it on a street ahead", () => {
  const sim = new Sim({ seed: 11, bots: idle });
  sim.complain("missed", "Building 3 Lot");
  const c = sim.complaints[0];
  const before = sim.score;
  sim.act("service", { a: "reply", id: c.id, i: c.opts.findIndex((o) => o.q === "best") });
  assert.equal(sim.complaints.length, 0);
  assert.equal(sim.score, before + 150);
  assert.equal(sim.callbacks, 1);
  assert.ok(driveUntil(sim, () => sim.callbacks === 0, 90));
  assert.ok([...sim.edges.values()].some((e) => e.bins.some((b) => b.kind === "callback")));
});

test("an unanswered complaint expires and costs points and satisfaction", () => {
  const sim = new Sim({ seed: 13, bots: idle });
  sim.score = 500;
  sim.complain("ambient");
  const sat = sim.sat;
  for (let i = 0; i < 23 / DT; i++) sim.step(DT, autoDrive(sim));
  assert.ok(sim.events.some((e) => e.k === "expired"));
  assert.ok(sim.sat < sat);
});

test("the views the phones get are plain JSON", () => {
  const sim = new Sim({ seed: 1 });
  for (let i = 0; i < 20 / DT; i++) sim.step(DT, autoDrive(sim));
  for (const v of [sim.view(), sim.mapView()]) assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
  assert.equal(sim.view().dispatch.opts.length, 3);
  assert.equal(sim.mapView().edges.length, 52);
});

test("leveling a dumpster scores without filling the trailer", () => {
  const sim = clear(new Sim({ seed: 8, bots: idle }));
  sim.seg.bins.push({ id: 998, s: 60, side: 1, kind: "dumpster", look: "dumpster", state: "out" });
  sim.truck.fill = sim.capacity;
  cruise(sim, 59, KERB);
  sim.act("arm", { a: "grab", side: 1 });
  sim.step(DT, 0);
  assert.equal(sim.seg.bins[0].state, "got");
  assert.equal(sim.truck.fill, sim.capacity);
});

test("a leveling run takes bags off the first dumpster and drops them in the next two", () => {
  const sim = clear(new Sim({ seed: 8, bots: idle }));
  const run = [["take", 3], ["drop", 2], ["drop", 1]].map(([role, bags], i) => ({ id: 990 + i, s: 60 + i * 17, side: 1, kind: "dumpster", look: "dumpster", state: "out", level: { role, bags, moved: 0 } }));
  sim.seg.bins.push(...run);
  const left = [];
  for (const b of run) {
    cruise(sim, b.s - 1, KERB);
    sim.act("arm", { a: "grab", side: 1 });
    sim.step(DT, 0);
    assert.equal(b.state, "got");
    left.push(sim.truck.bags);
  }
  assert.deepEqual(left, [3, 1, 0]);
  assert.equal(sim.stats.leveled, 3);
  assert.equal(sim.truck.fill, 0);
});

test("dropping into a dumpster with no bags on the trailer earns nothing", () => {
  const sim = clear(new Sim({ seed: 8, bots: idle }));
  sim.seg.bins.push({ id: 997, s: 60, side: 1, kind: "dumpster", look: "dumpster", state: "out", level: { role: "drop", bags: 2, moved: 0 } });
  cruise(sim, 59, KERB);
  const before = sim.score;
  sim.act("arm", { a: "grab", side: 1 });
  sim.step(DT, 0);
  assert.equal(sim.seg.bins[0].state, "got");
  assert.equal(sim.score, before);
  assert.equal(sim.stats.leveled, 0);
});

test("a shared coordinator phone gets fewer complaints with two replies each", () => {
  const sim = new Sim({ seed: 12, merged: true, bots: { arm: true, dispatch: false, service: false } });
  for (let i = 0; i < 6; i++) sim.complain("ambient");
  assert.equal(sim.complaints.length, 2);
  assert.ok(sim.complaints.every((c) => c.opts.length === 2 && c.max === 30));
});

test("streets carry the bulk catalog's waste, recyclable and excluded types", () => {
  const sim = new Sim({ seed: 29, services: ["bulk"] });
  const seen = { waste: new Set(), recyclable: new Set(), excluded: new Set() };
  for (const e of sim.edges.values()) for (const b of e.bins) if (seen[b.kind]) seen[b.kind].add(b.item);
  for (const cat of ["waste", "recyclable", "excluded"]) {
    assert.ok(seen[cat].size >= CATALOG[cat].length / 2, `${cat}: ${[...seen[cat]].join(", ")}`);
  }
});

test("leaving an excluded item scores, grabbing one costs", () => {
  const sim = clear(new Sim({ seed: 33, bots: idle }));
  sim.seg.bins.push(
    { id: 990, s: 50, side: 1, kind: "excluded", item: "Paint", yards: 0, look: "paint cans", state: "out" },
    { id: 991, s: 80, side: 1, kind: "excluded", item: "Tires", yards: 0, look: "tires", state: "out" },
  );
  cruise(sim, 60, KERB);
  assert.equal(sim.seg.bins[0].state, "skipped");
  cruise(sim, 79);
  sim.act("arm", { a: "grab", side: 1 });
  sim.step(DT, 0);
  assert.equal(sim.seg.bins[1].state, "got");
  assert.equal(sim.stats.excludedTaken, 1);
});

test("a grab is judged by its timing: green pays extra, red pays half and breaks the chain", () => {
  const pay = (dz, held) => {
    const sim = clear(new Sim({ seed: 3, bots: idle }));
    sim.seg.bins.push({ id: 999, s: 60, side: 1, kind: "cardboard", look: "cardboard", state: "out" });
    cruise(sim, 60 - dz, KERB);
    sim.chain = 2;
    sim.truck.grab = null;
    sim.truck.cool = 0;
    sim.act("arm", { a: "grab", side: 1 });
    for (let i = 0; i < (held ? 30 : 1); i++) sim.step(DT, 0);
    return sim.events.find((e) => e.k === "got");
  };
  const green = pay(1.2);
  const yellow = pay(3);
  const red = pay(4.2);
  assert.deepEqual([green.zone, yellow.zone, red.zone], ["green", "yellow", "red"]);
  assert.equal(yellow.pts, 70, "50 for the cardboard and 20 for the chain");
  assert.equal(green.pts, 105);
  assert.equal(red.pts, 25);
  assert.equal(red.chain, 0);
  assert.equal(pay(7, true).zone, "red", "reaching out early and waiting is never a clean grab");
});

test("the dispatcher can radio a red light green, then the radio needs a rest", () => {
  const sim = clear(new Sim({ seed: 3, bots: idle }));
  sim.seg.light = { state: "red", t: 4 };
  const before = sim.score;
  sim.act("dispatch", { a: "light" });
  assert.equal(sim.seg.light.state, "green");
  assert.equal(sim.score - before, 60);
  sim.seg.light.state = "red";
  sim.act("dispatch", { a: "light" });
  assert.equal(sim.seg.light.state, "red", "the radio is still cooling down");
});

test("customer service can warn the street and residents ahead keep out of the road", () => {
  const sim = clear(new Sim({ seed: 3, bots: idle }));
  cruise(sim, 20, 5.25);
  const waiting = { id: 1, kind: "ped", what: "resident", s: 60, x: 11, from: 1, pace: 1.4, state: "wait", hw: 0.45, hl: 0.45, hit: false };
  const crossing = { id: 2, kind: "ped", what: "resident", s: 75, x: 4, from: 1, pace: 1.4, state: "cross", hw: 0.45, hl: 0.45, hit: false };
  sim.seg.obstacles.push(waiting, crossing);
  sim.act("service", { a: "clear" });
  assert.equal(sim.events.find((e) => e.k === "cleared").n, 2);
  cruise(sim, 90, 5.25);
  assert.equal(waiting.state, "over");
  assert.ok(crossing.x > 9, "the one in the road went back to the kerb");
  assert.ok(!waiting.hit && !crossing.hit);
});

test("the meter is sized to the pickup: a lamp has a short meter, a compactor a long one with a thinner green", () => {
  const lamp = grabMeter({ look: "lamp" });
  const big = grabMeter({ look: "compactor" });
  assert.ok(lamp.red < big.red && lamp.yellow < big.yellow, "a small item has to be grabbed closer");
  assert.ok(big.green < lamp.green, "green is harder to hit on a big item");
  assert.ok(big.green / big.red < lamp.green / lamp.red);
  assert.equal(grabZone({ look: "lamp" }, 1.25 + 3), "red");
  assert.equal(grabZone({ look: "compactor" }, 1.25 + 3), "yellow");
});

test("a shift runs the three basics and five or six rotating service lines", () => {
  for (let seed = 1; seed < 40; seed++) {
    const list = pickServices(seed);
    assert.ok(list.length === 8 || list.length === 9, `${list.length}`);
    for (const k of ["bulk", "leveling", "valet"]) assert.ok(list.includes(k));
    assert.equal(new Set(list).size, list.length);
  }
});

test("only the shift's service lines turn up on the kerb, and every basic does", () => {
  const services = ["bulk", "leveling", "valet", "pressure_washing", "odor_reduction", "bulk_plus", "chute_room_mgmt"];
  const allowed = new Set(SERVICES.filter((sv) => services.includes(sv.key)).flatMap((sv) => sv.kinds));
  const seen = new Set();
  for (const seed of [3, 4, 5]) {
    const sim = new Sim({ seed, services });
    for (const e of sim.edges.values()) for (const b of e.bins) seen.add(b.kind);
  }
  for (const k of seen) assert.ok(allowed.has(k), `${k} is not on today's list`);
  for (const k of ["waste", "dumpster", "valet", "wash", "odor", "bulkplus", "chute"]) assert.ok(seen.has(k), `no ${k}`);
});

test("new service pickups pay and count toward their service line", () => {
  const sim = clear(new Sim({ seed: 3, bots: idle }));
  sim.seg.bins.push({ id: 995, s: 60, side: 1, kind: "valet", look: "valet", item: null, yards: 0, state: "out" });
  cruise(sim, 60 - 1.25, KERB);
  sim.act("arm", { a: "grab", side: 1 });
  sim.step(DT, 0);
  const got = sim.events.find((e) => e.k === "got");
  assert.equal(got.kind, "valet");
  assert.ok(got.pts >= 150);
  assert.equal(sim.truck.fill, 0, "the bags go in the property's dumpster, not the trailer");
  assert.equal(sim.stats.services.valet, 1);
  // The truck waits at the kerb for the run, then carries on.
  for (let i = 0; i < 120; i++) sim.step(DT, 0);
  assert.ok(sim.truck.speed < 0.5);
  assert.equal(sim.truck.slow, "Valet run");
  for (let i = 0; i < 60 * (VALET_RUN - 2) && sim.valetRun > 0; i++) sim.step(DT, 0);
  assert.ok(sim.events.some((e) => e.k === "valetDone"));
  for (let i = 0; i < 90; i++) sim.step(DT, 0);
  assert.ok(sim.truck.speed > 5);
});

test("a shift has one valet run: after it, every other valet stop is plain bags", () => {
  const sim = clear(new Sim({ seed: 3, bots: idle }));
  for (const e of sim.edges.values()) assert.ok(e.bins.filter((b) => b.kind === "valet").length <= 1, "one valet stop a street at most");
  const other = [...sim.edges.values()].find((e) => e !== sim.seg.edge);
  other.bins.push({ id: 996, s: 40, side: 1, kind: "valet", look: "valet", item: null, yards: 0, state: "out" });
  sim.seg.bins.push({ id: 995, s: 60, side: 1, kind: "valet", look: "valet", item: null, yards: 0, state: "out" });
  cruise(sim, 60 - 1.25, KERB);
  sim.act("arm", { a: "grab", side: 1 });
  sim.step(DT, 0);
  assert.equal(sim.events.find((e) => e.k === "got").kind, "valet");
  for (const e of sim.edges.values()) for (const b of e.bins) if (b.id !== 995) assert.notEqual(b.kind, "valet");
  assert.ok(sim.restocked.has(other.key));
  // Streets laid out later get none either.
  const fresh = { stage: other.stage, L: 200, bins: [], obstacles: [] };
  for (let i = 0; i < 20; i++) {
    fresh.bins.length = 0;
    sim.fill(fresh, false);
    assert.ok(fresh.bins.every((b) => b.kind !== "valet"));
  }
});

test("a trash out stop is a mini-game: the truck waits, clears pay, once a shift", () => {
  const sim = clear(new Sim({ seed: 3, bots: idle }));
  sim.seg.bins.push({ id: 995, s: 60, side: 1, kind: "trashout", look: "trashout", item: null, yards: 0, state: "out" });
  sim.seg.bins.push({ id: 996, s: 140, side: 1, kind: "trashout", look: "trashout", item: null, yards: 0, state: "out" });
  cruise(sim, 60 - 1.25, KERB);
  sim.act("arm", { a: "grab", side: 1 });
  sim.step(DT, 0);
  assert.equal(sim.job.kind, "trashout");
  assert.ok(sim.view("arm").arm.job);
  for (let i = 0; i < 120; i++) sim.step(DT, 0);
  assert.ok(sim.truck.speed < 0.5, "the truck waits");
  const before = sim.score;
  sim.act("arm", { a: "job", got: 0b11, aim: [1, 2] });
  assert.equal(sim.score - before, 2 * 15);
  assert.deepEqual(sim.job.aim, [1, 2]);
  sim.act("arm", { a: "job", got: 0b11 });
  assert.equal(sim.score - before, 2 * 15, "no pay twice");
  sim.act("arm", { a: "job", got: (1 << 12) - 1 });
  assert.ok(sim.events.some((e) => e.k === "jobClean"));
  for (let i = 0; i < 60; i++) sim.step(DT, 0);
  assert.equal(sim.job, null);
  assert.ok(sim.events.some((e) => e.k === "jobDone" && e.clean));
  // The second trash out is an ordinary pickup.
  for (let i = 0; i < 200; i++) sim.step(DT, 0);
  cruise(sim, 140 - 1.25, KERB);
  sim.act("arm", { a: "grab", side: 1 });
  sim.step(DT, 0);
  assert.equal(sim.job, null);
});

test("the dispatcher queues stops, and asking for one again takes it off", () => {
  const sim = clear(new Sim({ seed: 3, bots: idle }));
  const mine = [...sim.edges.values()].filter((e) => e.kind === "area" && e.stage === sim.want && e.key !== sim.seg.key);
  const [a, b, c, d] = mine;
  for (const e of [a, b, c, d]) sim.act("dispatch", { a: "goal", key: e.key });
  assert.equal(sim.goal.edge, a.key);
  assert.deepEqual(sim.plan.map((g) => g.edge), [b.key, c.key, d.key]);
  sim.act("dispatch", { a: "goal", key: a.key });
  assert.equal(sim.goal.edge, b.key, "the next stop moves up");
  assert.deepEqual(sim.plan.map((g) => g.edge), [c.key, d.key]);
  // A stop can be sent to the front, and undo takes the last one back.
  sim.act("dispatch", { a: "goal", key: d.key, at: 0 });
  assert.deepEqual(sim.stops.map((g) => g.edge), [d.key, b.key, c.key]);
  assert.equal(sim.goal.edge, d.key, "the truck heads for the new first stop");
  sim.act("dispatch", { a: "undo" });
  assert.deepEqual(sim.stops.map((g) => g.edge), [d.key, b.key]);
  // One property at a time: streets at a later one wait until the crew is on its way there.
  const next = [...sim.edges.values()].find((e) => e.kind === "area" && e.stage === "luxury");
  sim.act("dispatch", { a: "goal", key: next.key });
  assert.equal(sim.stops.length, 2);
  assert.equal(sim.events.at(-1).why, "property");
  sim.act("dispatch", { a: "unplan" });
  assert.equal(sim.goal, null);
  assert.equal(sim.plan.length, 0);
});

test("the route forecast says when the trailer will overfill, and a dump on the way fixes it", () => {
  const sim = clear(new Sim({ seed: 3, bots: idle }));
  // A street the truck can reach without passing the dump on the way.
  const stop = [...sim.edges.values()].find(
    (e) => e.kind === "area" && e.stage === sim.want && e.key !== sim.seg.key && e.hazard !== "closed" && sim.pathTo({ edge: e.key }).via.every((o) => o.edge.kind === "area"),
  );
  for (const e of sim.edges.values()) if (e.kind === "area") e.bins = [];
  stop.bins = [1, 2, 3].map((i) => ({ id: 900 + i, s: 60 + i * 20, side: 1, kind: "waste", item: "Couch/Sofa", yards: 3, look: "couch", state: "out" }));
  sim.truck.fill = sim.capacity - 4;
  sim.act("dispatch", { a: "goal", key: stop.key });
  const [first] = sim.routePlan().stops;
  assert.equal(first.over, 5, "9 yards of couches into 4 yards of room");
  sim.act("dispatch", { a: "unplan" });
  sim.act("dispatch", { a: "goal", kind: "transfer" });
  sim.act("dispatch", { a: "goal", key: stop.key });
  const stops = sim.routePlan().stops;
  assert.equal(stops[0].kind, "transfer");
  assert.equal(stops[0].dumped, sim.capacity - 4);
  assert.equal(stops[1].over, 0);
  assert.equal(stops[1].fill, 9);
  assert.ok(sim.mapView().path.includes(stop.key));
});

test("a rush order pays double on its street, and roadworks close a street then give it back", () => {
  const sim = new Sim({ seed: 11, bots: idle });
  let rush = null;
  let work = null;
  for (let i = 0; i < 60 * 150 && !(rush && work); i++) {
    sim.step(DT, autoDrive(sim));
    rush ??= sim.rush && { ...sim.rush };
    work ??= sim.works[0] && { ...sim.works[0], bins: sim.edges.get(sim.works[0].key).saved.bins.length };
  }
  assert.ok(rush, "a rush order turned up");
  assert.ok(work, "roadworks turned up");
  assert.equal(sim.edges.get(work.key).hazard === "closed" || !sim.works.some((w) => w.key === work.key), true);
  for (let i = 0; i < 60 * 60 && sim.works.some((w) => w.key === work.key) && !sim.done; i++) sim.step(DT, autoDrive(sim));
  if (!sim.works.some((w) => w.key === work.key)) assert.equal(sim.edges.get(work.key).bins.length, work.bins, "its pickups are back when it reopens");

  const one = clear(new Sim({ seed: 3, bots: idle }));
  one.seg.bins.push({ id: 999, s: 60, side: 1, kind: "cardboard", look: "cardboard", state: "out" });
  one.rush = { key: one.seg.key, until: 999, made: true };
  cruise(one, 58.8, KERB);
  one.act("arm", { a: "grab", side: 1 });
  one.step(DT, 0);
  const got = one.events.find((e) => e.k === "got");
  assert.equal(got.rush, true);
  assert.equal(got.pts, 150, "a green grab of cardboard (75), doubled");
});

test("arriving at the dump nearly full earns the full-load bonus", () => {
  const sim = new Sim({ seed: 3, bots: idle });
  const ev = (fill) => {
    sim.events.length = 0;
    sim.seg = { ...sim.seg, kind: "transfer", done: false };
    sim.truck.fill = fill;
    sim.truck.s = sim.seg.L;
    sim.script = null;
    sim.stopTick();
    return sim.events.find((e) => e.k === "dumped");
  };
  assert.equal(ev(sim.capacity * 0.9).full, true);
  assert.equal(ev(sim.capacity * 0.5).full, false);
});

test("a person dispatching plans during the opening run, and the route is scored against par when it ends", () => {
  const run = (bots, stops, lock = false) => {
    const sim = new Sim({ seed: 3, bots, script: [-1, 1] });
    sim.cue([6, 14]);
    assert.equal(sim.view().dispatch.planning > 0, !bots.dispatch, "only a person gets a planning countdown");
    const mine = [...sim.edges.values()].filter((e) => e.kind === "area" && e.stage === sim.want && e.key !== sim.seg.key && e.bins.length);
    for (const e of mine.slice(0, stops)) sim.act("dispatch", { a: "goal", key: e.key });
    assert.equal(sim.goal, null, "the opening still has the wheel");
    if (lock) {
      sim.act("dispatch", { a: "lock" });
      assert.equal(sim.view().dispatch.planning, 0, "Go ends the planning round");
    }
    for (let i = 0; i < 60 * 40 && sim.script; i++) sim.step(DT, 0);
    assert.equal(sim.script, null);
    return sim;
  };
  const ready = run(idle, 3);
  const planned = ready.events.filter((e) => e.k === "planned");
  assert.equal(planned.length, 1);
  assert.equal(planned[0].n, 3, "every stop planned in the opening is still on the route when it ends");
  assert.ok(planned[0].stars >= 1);
  assert.equal(planned[0].pts, [0, 15, 30, 50][planned[0].stars] * 3);
  assert.equal(ready.stops.length, 3);
  assert.ok(ready.goal, "the first planned stop is where the truck heads next");
  assert.equal(run(idle, 3, true).events.filter((e) => e.k === "planned").length, 1, "a route locked in early is scored once");
  assert.equal(run(idle, 0).events.find((e) => e.k === "planned").pts, 0);
  assert.equal(run({ ...idle, dispatch: true }, 0).events.some((e) => e.k === "planned"), false);
});

test("the drive to the next property is a planning round for it, scored on arrival", () => {
  const sim = new Sim({ seed: 3, bots: idle });
  assert.equal(sim.view().dispatch.planning, 0, "no opening run, no round at the first property");
  assert.ok(driveUntil(sim, () => sim.gps && sim.want === "luxury"), "the GPS heads for the next property");
  assert.ok(sim.view().dispatch.planning > 0);
  const next = [...sim.edges.values()].filter((e) => e.kind === "area" && e.stage === "luxury" && e.hazard !== "closed" && e.bins.length);
  for (const e of next.slice(0, 3)) sim.act("dispatch", { a: "goal", key: e.key });
  assert.equal(sim.stops.length, 3);
  assert.ok(sim.gps, "the GPS still has the wheel");
  assert.ok(driveUntil(sim, () => sim.stage === "luxury" && !sim.gps), "the truck gets there");
  const planned = sim.events.filter((e) => e.k === "planned");
  assert.equal(planned.length, 1);
  assert.equal(planned[0].n, 3);
  assert.equal(sim.view().dispatch.planning, 0);
});

test("par is the GPS's order for the same stops: the long way round loses stars, an overfilled trailer too", () => {
  const sim = clear(new Sim({ seed: 3, bots: idle }));
  const mine = [...sim.edges.values()].filter((e) => e.kind === "area" && e.stage === sim.want && e.key !== sim.seg.key && e.hazard !== "closed");
  for (const e of mine) e.bins = [{ id: 900 + mine.indexOf(e), s: 60, side: 1, kind: "cardboard", look: "cardboard", state: "out" }];
  const blocks = (order) => {
    sim.act("dispatch", { a: "unplan" });
    for (const e of order) sim.act("dispatch", { a: "goal", key: e.key });
    return sim.planScore();
  };
  // Every order of four stops: par is never beaten by more than the search
  // can miss, and the worst order is longer than par.
  const four = mine.slice(0, 4);
  const perms = (list) => (list.length < 2 ? [list] : list.flatMap((x, i) => perms([...list.slice(0, i), ...list.slice(i + 1)]).map((p) => [x, ...p])));
  const all = perms(four).map((order) => blocks(order));
  const best = Math.min(...all.map((s) => s.blocks));
  const worst = all.reduce((a, b) => (b.blocks > a.blocks ? b : a));
  assert.ok(all.every((s) => s.n === 4 && s.over === 0));
  assert.ok(all.every((s) => s.par <= s.blocks), "par is never longer than the route it is judging");
  assert.ok(all.every((s) => s.par <= best + 2), "par is close to the best order there is");
  assert.ok(all.some((s) => s.stars === 3), "the best order is worth three stars");
  assert.ok(worst.blocks > worst.par && worst.stars < 3, "the long way round is not");
  // One stop is not a route.
  assert.equal(blocks(four.slice(0, 1)).stars, 0);
  // A trailer that will overfill caps the route at one star until a dump goes in.
  // (More couches on a street than the trailer holds, wherever the dump is on the way.)
  four[1].bins = Array.from({ length: Math.ceil(sim.capacity / 3) + 2 }, (_, i) => ({ id: 950 + i, s: 50 + i * 10, side: 1, kind: "waste", item: "Couch/Sofa", yards: 3, look: "couch", state: "out" }));
  const full = blocks(four);
  assert.ok(full.over > 0);
  assert.equal(full.stars, 1);
});

test("productivity is the share of driving spent on streets with work", () => {
  const sim = clear(new Sim({ seed: 3, bots: idle }));
  assert.equal(sim.productivity, null, "not enough driving yet to judge");
  sim.seg.worth = true;
  for (let i = 0; i < 60 * 6; i++) sim.step(DT, 0);
  assert.equal(sim.productivity, 100);
  sim.seg.worth = false;
  sim.place(20, 5.25);
  for (let i = 0; i < 60 * 6 && sim.seg.worth === false; i++) sim.step(DT, 0);
  assert.ok(sim.productivity < 100 && sim.productivity > 0);
});

test("in the valet hallway the loader takes each can with the grab for its side", () => {
  const start = (bots) => {
    const sim = clear(new Sim({ seed: 3, bots }));
    sim.seg.bins.push({ id: 999, s: 60, side: 1, kind: "valet", look: "valet", state: "out" });
    if (bots.arm) {
      // The CPU loader takes it as soon as the truck is in its ring.
      sim.place(sim.truck.s, KERB);
      while (!sim.valet && sim.truck.s < 70) sim.step(DT, 0);
    } else {
      cruise(sim, 58.8, KERB);
      sim.act("arm", { a: "grab", side: 1 });
      sim.step(DT, 0);
    }
    assert.ok(sim.valet, "the run has begun");
    return sim;
  };
  const sim = start(idle);
  const sides = sim.valet.cans.map((c) => c.side);
  assert.ok(sides.includes(-1) && sides.includes(1), "cans on both walls");
  // Right side for the first two, the wrong side for the third, none for the rest.
  const tried = new Set();
  let ev = null;
  while (sim.valetRun > 0) {
    const at = valetCan(VALET_RUN - sim.valetRun);
    if (at && at.k > 0.5 && at.i < 3 && !tried.has(at.i)) {
      tried.add(at.i);
      sim.act("arm", { a: "grab", side: at.i < 2 ? sides[at.i] : -sides[at.i] });
      sim.act("arm", { a: "grab", side: sides[at.i] }); // one try per can
    }
    sim.step(DT, 0);
    ev = sim.events.find((e) => e.k === "valetDone") ?? ev;
  }
  const cans = sim.events.filter((e) => e.k === "valetCan").sort((a, b) => a.i - b.i);
  assert.deepEqual(cans.map((e) => e.got), [true, true, false, false, false]);
  assert.equal(cans[2].wrong, true);
  assert.equal(ev.got, 2);
  assert.equal(ev.clean, false);
  assert.equal(sim.valet, null);

  // An auto loader takes all five, and a clean hallway pays.
  const auto = start({ ...idle, arm: true });
  while (auto.valetRun > 0) auto.step(DT, 0);
  assert.equal(auto.events.find((e) => e.k === "valetDone").clean, true);
});

test("valet runs only happen where buildings stand at the pavement", () => {
  for (const seed of [1, 2, 3, 4]) {
    const sim = new Sim({ seed });
    for (const e of sim.edges.values()) {
      if (e.kind !== "area") continue;
      const valet = e.bins.filter((b) => b.kind === "valet").length;
      if (e.stage === "garden") assert.equal(valet, 0, `no valet at the garden-style property (${e.name})`);
    }
    assert.ok([...sim.edges.values()].some((e) => e.stage !== "garden" && e.bins.some((b) => b.kind === "valet")), "valet still turns up at the others");
  }
});

test("the demo route deals only its mini-games and puts them on every street of their property", () => {
  const services = ["bulk", "leveling", "valet", ...DEMO.services];
  const sim = new Sim({ seed: 3, services, must: DEMO.must });
  while (!sim.done) sim.step(DT, autoDrive(sim));
  const jobKinds = new Set(sim.events.filter((e) => e.k === "jobStart").map((e) => e.kind));
  for (const k of jobKinds) assert.ok(["trashout", "compactor", "chute", "odor"].includes(k), `unexpected mini-game ${k}`);
  // Every garden street laid out before anything was played carries trash out and odor.
  const garden = [...sim.edges.values()].filter((e) => e.kind === "area" && e.stage === "garden");
  assert.ok(garden.length > 0);
  assert.ok(garden.some((e) => e.bins.some((b) => b.kind === "trashout") && e.bins.some((b) => b.kind === "odor")));
});

test("with a CPU loader, the truck in a pickup's ring picks it up at once, red-flagged ones included", () => {
  const cpu = { ...idle, arm: true };
  const run = (kind, x) => {
    const sim = clear(new Sim({ seed: 5, bots: cpu }));
    sim.seg.bins.push({ id: 990, s: 60, side: 1, kind, item: "Lamp", yards: 1, look: "lamp", state: "out" });
    sim.place(30, x);
    let at = null;
    while (sim.truck.s < 80 && !sim.done) {
      sim.step(DT, 0);
      if (at === null && sim.seg.bins[0].state !== "out") at = sim.seg.bins[0].s - sim.truck.s;
    }
    return { sim, at, state: sim.seg.bins[0].state };
  };
  // In the kerb lane: taken while the pickup is still ahead of the truck, not when it reaches the hands.
  const got = run("waste", KERB);
  assert.equal(got.state, "got");
  assert.ok(got.at > 4, `taken ${got.at.toFixed(1)} m ahead`);
  assert.equal(got.sim.truck.load.length, 1);
  assert.ok(got.sim.events.some((e) => e.k === "grab"), "the loader is seen reaching for it");
  // Every one in the ring is taken: no dice.
  for (const seed of [1, 2, 3, 4, 6, 7]) {
    const sim = clear(new Sim({ seed, bots: cpu }));
    sim.seg.bins.push({ id: 990, s: 60, side: 1, kind: "waste", item: "Lamp", yards: 1, look: "lamp", state: "out" });
    sim.place(30, KERB);
    while (sim.truck.s < 80) sim.step(DT, 0);
    assert.equal(sim.seg.bins[0].state, "got", `seed ${seed}`);
  }
  // A red-flagged item in the ring is taken too, and costs.
  const red = run("excluded", KERB);
  assert.equal(red.state, "got");
  assert.equal(red.sim.stats.excludedTaken, 1);
  // Out of the ring (the middle of the road), it is left: missed, or for a red flag, logged.
  assert.equal(run("waste", 1.75).state, "missed");
  assert.equal(run("excluded", 1.75).state, "skipped");
});
