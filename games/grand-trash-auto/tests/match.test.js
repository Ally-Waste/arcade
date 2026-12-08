import assert from "node:assert/strict";
import { test } from "node:test";
import { autoDrive } from "../src/game/autodrive.js";
import { VALET_RUN, valetCan } from "../src/game/content.js";
import { BUMP_COOL, Match, overlap } from "../src/game/match.js";
import { rigBox, Sim } from "../src/game/sim.js";
import { replayMatch, STEP, toMatchTrace } from "../src/game/trace.js";

const DT = 1 / 60;
const KERB = 8.4;
const people = { arm: false }; // a person on the loader's phone

// A VS match on a quiet opening street.
function vs(n = 2, crews = Array.from({ length: n }, () => ({ bots: people }))) {
  const match = new Match({ seed: 3, mode: "vs", crews });
  const street = match.town.edges.get("v1.0");
  street.bins = [];
  street.obstacles = [];
  return match;
}

const card = (id, s, side = 1) => ({ id, s, side, kind: "waste", item: "Lamp", yards: 1, look: "lamp", state: "out" });
const gots = (match, id) => match.crews.flatMap((c) => c.events.filter((e) => e.k === "got" && e.id === id));

test("two and four crews share one town, each with its own truck, side by side at the start", () => {
  for (const n of [2, 4]) {
    const match = new Match({ seed: 7, mode: "vs", crews: Array.from({ length: n }, () => ({ driver: "cpu" })) });
    assert.equal(match.crews.length, n);
    match.crews.forEach((c, i) => {
      assert.equal(c.team, i);
      assert.equal(c.town, match.town);
      assert.equal(c.edges, match.town.edges);
      assert.equal(c.seg.key, "v1.0");
      assert.ok(c.bots.dispatch && c.bots.service, "the CPU dispatches and answers the phones in VS");
      assert.equal(c.script, null);
    });
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) assert.equal(overlap(rigBox(match.crews[i]), rigBox(match.crews[j])), null, "nobody starts on top of anyone");
    assert.ok(new Set(match.crews.map((c) => c.truck.x)).size === n, "each in its own lane");
    for (let i = 0; i < 20 / DT; i++) match.step(DT);
    assert.ok(match.crews.every((c) => c.t === match.t));
    assert.ok(new Set(match.crews.map((c) => c.truck)).size === n);
  }
});

test("a contested pickup goes to exactly one crew", () => {
  // One after the other: the first crew there has it, the second finds it gone.
  const match = vs();
  const [a, b] = match.crews;
  match.town.edges.get("v1.0").bins.push(card(999, 60));
  assert.ok(a.seg.bins.some((x) => x.id === 999) && b.seg.bins.some((x) => x.id === 999), "both crews see it");
  a.place(58.75, KERB);
  b.place(30, KERB);
  a.act("arm", { a: "grab", side: 1 });
  match.step(DT, [0, 0]);
  a.place(130, KERB);
  b.place(58.75, KERB);
  b.act("arm", { a: "grab", side: 1 });
  for (let i = 0; i < 30; i++) match.step(DT, [0, 0]);
  assert.equal(gots(match, 999).length, 1);
  assert.equal(gots(match, 999)[0].team, 0);
  assert.equal(b.seg.bins.find((x) => x.id === 999)?.state ?? "got", "got");

  // In the same step: still only one.
  const again = vs();
  again.town.edges.get("v1.0").bins.push(card(998, 60));
  for (const c of again.crews) {
    c.place(58.75, KERB);
    c.act("arm", { a: "grab", side: 1 });
  }
  again.step(DT, [0, 0]);
  assert.equal(gots(again, 998).length, 1);
  assert.equal(again.crews.filter((c) => c.truck.load.length).length, 1);
});

test("scores, trailers and what each crew knows about a pickup stay separate", () => {
  const match = vs();
  const [a, b] = match.crews;
  const street = match.town.edges.get("v1.0");
  street.bins.push(card(990, 60), card(991, 90));
  a.place(58.75, KERB);
  b.place(20, -5.25);
  const score = b.score;
  a.act("arm", { a: "grab", side: 1 });
  match.step(DT, [0, 0]);
  assert.equal(a.truck.load.length, 1);
  assert.equal(b.truck.load.length, 0);
  assert.ok(a.score > 0);
  assert.equal(b.score, score);
  // Crew a drives past the next one without a grab: a missed it, b has not.
  while (a.truck.s < 100) match.step(DT, [0, 0]);
  const mine = (c) => c.seg.bins.find((x) => x.id === 991);
  assert.equal(mine(a).state, "missed");
  assert.equal(mine(b).state, "out");
  assert.equal(street.bins.find((x) => x.id === 991).state, "out", "the pickup itself is still on the kerb");
  assert.equal(a.stats.missed, 1);
  assert.equal(b.stats.missed, 0);
  // A crew driving the street the other way sees it from its own side.
  const back = b.traverse({ turn: 0, dir: 2, key: "v1.0", canon: false, to: { c: 1, r: 0 } }, { c: 1, r: 1 });
  const seen = back.bins.find((x) => x.id === 991);
  assert.deepEqual([seen.s, seen.side], [street.L - 90, -1]);
  assert.deepEqual([mine(a).s, mine(a).side], [90, 1], "and the first crew's view is not turned round");
});

test("trucks that bump both pay once, are pushed apart, and leaning on each other costs nothing more", () => {
  const match = vs();
  const [a, b] = match.crews;
  const knocks = (c) => c.events.filter((e) => e.k === "crash" && e.what === "truck").length;
  for (const c of match.crews) c.score = 1000;
  a.place(40, 5.25);
  b.place(40, 3.6);
  match.step(DT, [0, 0]);
  assert.deepEqual([knocks(a), knocks(b)], [1, 1]);
  assert.equal(a.events.find((e) => e.what === "truck").truck, 1);
  assert.deepEqual([a.score, b.score], [925, 925]);
  assert.equal(overlap(rigBox(a), rigBox(b)), null, "pushed apart");
  // Leaning: shoved back together every step for a second.
  for (let i = 0; i < 60; i++) {
    b.place(a.truck.s, a.truck.x - 1.6);
    match.step(DT, [0, 0]);
  }
  assert.deepEqual([knocks(a), knocks(b)], [1, 1]);
  // Apart for the cool-down, then another knock is another penalty.
  b.place(a.truck.s, -5.25);
  for (let i = 0; i < (BUMP_COOL + 0.2) / DT; i++) match.step(DT, [0, 0]);
  b.place(a.truck.s, a.truck.x - 1.6);
  match.step(DT, [0, 0]);
  assert.deepEqual([knocks(a), knocks(b)], [2, 2]);
  assert.equal(a.stats.crashes, 2);
});

test("each crew's stand-in driver sees the other trucks in the road", () => {
  const match = vs();
  const [a, b] = match.crews;
  a.place(40, 5.25);
  b.place(60, 5.25);
  const ahead = a.rivals();
  assert.equal(ahead.length, 1);
  assert.equal(ahead[0].team, 1);
  assert.ok(Math.abs(ahead[0].x - 5.25) < 0.01);
  assert.ok(ahead[0].s > 50 && ahead[0].s < 62, `rig centre at ${ahead[0].s}`);
  // With a truck parked in its lane ahead, the stand-in driver steers out of it.
  b.truck.speed = 0;
  assert.notEqual(Math.sign(autoDrive(a)), 0);
  assert.equal(new Sim({ seed: 3 }).rivals().length, 0, "a crew alone has no rivals");
});

test("CPU trucks drive a whole VS shift and score, whatever the wheel says", () => {
  const run = (steer) => {
    const match = new Match({ seed: 5, mode: "vs", crews: [{ driver: "cpu" }, { driver: "cpu" }] });
    while (!match.done) match.step(DT, steer);
    return match;
  };
  const match = run([]);
  for (const c of match.crews) {
    assert.ok(c.events.some((e) => e.k === "end"));
    assert.ok(c.finalScore > 0);
    assert.ok(c.stats.waste + c.stats.recycled + c.stats.cardboard + c.stats.leveled > 0, `team ${c.team} collected nothing`);
    assert.ok(c.stage !== "garden", `team ${c.team} never left the first property`);
  }
  assert.deepEqual(
    run([1, -1]).results().map((r) => r.score),
    match.results().map((r) => r.score),
  );
});

test("mini-games belong to who jobsBy names: a driver's are not auto-played, and take the driver's input", () => {
  assert.equal(new Sim({ seed: 1, bots: { arm: true } }).jobsBy, "cpu");
  assert.equal(new Sim({ seed: 1, bots: { arm: false } }).jobsBy, "arm");

  const sim = new Sim({ seed: 3, bots: { arm: true, dispatch: false, service: false }, jobsBy: "driver" });
  sim.seg.bins.length = 0;
  sim.seg.obstacles.length = 0;
  sim.seg.bins.push({ id: 995, s: 60, side: 1, kind: "trashout", look: "trashout", item: null, yards: 0, state: "out" });
  sim.place(58.75, KERB);
  sim.act("arm", { a: "grab", side: 1 });
  sim.step(DT, 0);
  assert.equal(sim.job?.kind, "trashout");
  for (let i = 0; i < 10 / DT; i++) sim.step(DT, 0);
  assert.ok(!sim.events.some((e) => e.k === "jobGot"), "nobody played it for the driver");
  const before = sim.score;
  sim.act("arm", { a: "job", got: 0b11 });
  assert.equal(sim.score, before, "the loader's seat is not the one playing");
  sim.act("driver", { a: "job", got: 0b11 });
  assert.equal(sim.score - before, 30);

  // The valet hallway too.
  const valet = new Sim({ seed: 3, bots: { arm: true, dispatch: false, service: false }, jobsBy: "driver" });
  valet.seg.bins.length = 0;
  valet.seg.obstacles.length = 0;
  valet.seg.bins.push({ id: 999, s: 60, side: 1, kind: "valet", look: "valet", state: "out" });
  valet.place(58.8, KERB);
  valet.act("arm", { a: "grab", side: 1 });
  valet.step(DT, 0);
  assert.ok(valet.valet);
  const sides = valet.valet.cans.map((c) => c.side);
  let tried = false;
  while (valet.valetRun > 0) {
    const at = valetCan(VALET_RUN - valet.valetRun);
    if (at && at.k > 0.5 && at.i === 0 && !tried) {
      tried = true;
      valet.act("driver", { a: "grab", side: sides[0] });
    }
    valet.step(DT, 0);
  }
  const cans = valet.events.filter((e) => e.k === "valetCan");
  assert.deepEqual(cans.filter((e) => e.got).map((e) => e.i), [0], "only the can the driver took");
});

test("the view says who plays the mini-games, and follows a change mid-shift", () => {
  const sim = new Sim({ seed: 1, bots: { arm: true }, jobsBy: "driver" });
  assert.equal(sim.view().jobsBy, "driver");
  sim.jobsBy = "arm";
  assert.equal(sim.view().jobsBy, "arm");
  assert.equal(new Sim({ seed: 1, bots: { arm: true } }).view().jobsBy, "cpu");
});

test("results are best first, with a shared place for a tie", () => {
  const match = new Match({ seed: 1, mode: "vs", crews: [{}, {}, {}] });
  match.crews.forEach((c, i) => (c.score = [100, 900, 100][i]));
  const rows = match.results();
  assert.deepEqual(rows.map((r) => r.team), [1, 0, 2]);
  assert.deepEqual(rows.map((r) => r.place), [1, 2, 2]);
  assert.equal(rows[0].score, match.crews[1].finalScore);
  assert.equal(rows[0].stats, match.crews[1].stats);
});

test("a VS match replays identically from the same inputs", () => {
  const play = () => {
    const match = new Match({ seed: 9, mode: "vs", crews: [{ driver: "cpu" }, { bots: people }] });
    const [, me] = match.crews;
    for (let i = 0; i < 70 / STEP; i++) {
      const b = me.seg.bins.find((x) => x.state === "out" && Math.abs(x.s - me.truck.s - 1.25) < 2);
      if (b && i % 15 === 0) me.input("arm", { a: "grab", side: b.side });
      if (me.job && i % 30 === 0) me.input("arm", { a: "job", got: (1 << (i % 5)) - 1 });
      match.step(STEP, [null, autoDrive(me) + Math.sin(i / 29) * 0.15]);
    }
    return match;
  };
  const fingerprint = (match) => match.crews.map((c) => [c.score, c.stats, c.truck.wx, c.truck.wz, c.truck.h, c.events.length]);
  const one = play();
  assert.deepEqual(fingerprint(play()), fingerprint(one));
  const trace = JSON.parse(JSON.stringify(toMatchTrace(one)));
  assert.ok(trace.crews[1].acts.length > 0);
  assert.deepEqual(fingerprint(replayMatch(trace)), fingerprint(one));
});

test("Friendly through a Match is the Sim it always was", () => {
  const match = new Match({ seed: 4, crews: [{ driver: "cpu" }] });
  const sim = new Sim({ seed: 4 });
  while (!match.done) match.step(DT);
  while (!sim.done) sim.step(DT, autoDrive(sim));
  assert.equal(match.crews[0].finalScore, sim.finalScore);
  assert.deepEqual(match.crews[0].stats, sim.stats);
  assert.deepEqual(match.crews[0].events, sim.events);
  assert.equal(match.town.shared, false);
  assert.equal(match.crews[0].view().team, 0);
  assert.equal(match.crews[0].view().rivals, undefined);
});

test("each crew's view says its team and how the others are doing, and events carry the team", () => {
  const match = vs(2, [{ driver: "cpu" }, { driver: "cpu" }]);
  for (let i = 0; i < 30 / DT; i++) match.step(DT);
  match.crews.forEach((c, i) => {
    const v = c.view();
    assert.equal(v.team, i);
    assert.deepEqual(v.rivals, [{ team: 1 - i, score: match.crews[1 - i].score }]);
    assert.deepEqual(JSON.parse(JSON.stringify(v)), v);
    assert.ok(c.events.every((e) => e.team === i));
  });
});

test("running into the back of the other truck costs only the one behind", () => {
  const match = vs();
  const [a, b] = match.crews;
  for (const c of match.crews) c.score = 1000;
  a.place(60, 5.25); // in front
  b.place(60 - (a.rig.front + a.rig.back) + 0.6, 5.25); // nose into a's trailer
  match.step(DT, [0, 0]);
  assert.deepEqual([a.score, b.score], [1000, 925]);
  assert.equal(a.stats.crashes, 0);
  assert.ok(a.events.some((e) => e.k === "crash" && e.hitBy), "the one in front feels it");
});

test("two trucks at the same junction see the same light", () => {
  const match = vs(2, [{ driver: "cpu" }, { driver: "cpu" }]);
  const [a, b] = match.crews;
  // Both onto the same commute leg, b a little behind a.
  let leg = null;
  for (let i = 0; i < 120 / DT && !leg; i++) {
    match.step(DT);
    if (a.seg.kind === "commute") leg = a.seg;
  }
  assert.ok(leg, "a reaches a commute leg");
  const o = { turn: 0, dir: leg.dir, key: leg.key, canon: leg.canon, to: leg.to };
  const from = { c: leg.to.c - [0, 1, 0, -1][leg.dir], r: leg.to.r - [1, 0, -1, 0][leg.dir] };
  b.enter(b.traverse(o, from));
  assert.equal(b.seg.light, a.seg.light, "one light object for both");
  for (let i = 0; i < 20 / DT && a.seg === leg; i++) {
    match.step(DT);
    if (b.seg.edge === leg.edge && a.seg === leg) assert.equal(b.seg.light.state, a.seg.light.state);
  }
});

test("a VS shift can be set to 90 seconds, 2 or 3 minutes", () => {
  for (const length of [90, 120, 180]) {
    const m = new Match({ seed: 3, mode: "vs", crews: [{ driver: "cpu" }, { driver: "cpu" }], length });
    for (let i = 0; i < 60 * (length + 2) && !m.done; i++) m.step(1 / 60);
    assert.ok(m.done, `${length}s shift ends`);
    assert.ok(Math.abs(m.t - length) < 0.05, `ends at ${length}s, not ${m.t}`);
    // The day still runs 3 AM to 9 PM, only faster.
    assert.equal(Math.round(m.crews[0].view().clock / 60), 21);
  }
});
