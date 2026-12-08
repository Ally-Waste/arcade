// Presenter mode's walkthroughs (src/host/pres-script.js): every step's
// moment comes, in order, and a shift rebuilt to a step lands exactly where
// the dry run said it would.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Director, FRIENDLY, plan, VS } from "../src/host/pres-script.js";

const print = (d) => `${d.tick}|${d.crews.map((c) => `${c.score}|${c.truck.wx}|${c.truck.wz}|${c.events.length}`).join("|")}`;

for (const spec of [FRIENDLY, VS]) {
  test(`${spec.name}: every step's moment comes, in order, with play before it`, () => {
    const p = plan(spec);
    assert.equal(p.freeze.length, spec.moments.length);
    p.freeze.forEach((at, k) => {
      assert.ok(p.from[k] < at, `step ${k} has something to play`);
      if (k) assert.ok(p.from[k] >= p.freeze[k - 1], `step ${k} starts after the one before`);
    });
  });

  test(`${spec.name}: the same every run, played or rebuilt`, () => {
    const a = plan(spec);
    const b = plan(spec);
    assert.deepEqual(a, b);
    // Played step by step (as on screen) against rebuilt straight to a step.
    const played = new Director(spec);
    const prints = a.freeze.map((at) => {
      while (played.tick < at) played.step();
      return print(played);
    });
    a.freeze.forEach((at, k) => {
      const rebuilt = new Director(spec);
      while (rebuilt.tick < at) rebuilt.step();
      assert.equal(print(rebuilt), prints[k], `step ${k}`);
    });
  });
}

test("friendly: the moments are what the titles say", () => {
  const d = new Director(FRIENDLY);
  const p = plan(FRIENDLY);
  while (d.tick < p.freeze.at(-1)) d.step();
  const kinds = new Set(d.log.map((x) => x.e.k));
  for (const k of ["got", "planned", "valetStart", "jobStart", "reply", "dumped"]) assert.ok(kinds.has(k), k);
  assert.equal(d.log.find((x) => x.e.k === "planned").e.stars, 3);
  assert.ok(d.log.some((x) => x.e.k === "jobStart" && x.e.kind === "trashout"));
  assert.ok(d.sim.t >= 168);
});

test("vs: the trucks share a pickup, bump, and the solo driver's mini-game runs", () => {
  const d = new Director(VS);
  const p = plan(VS);
  while (d.tick < p.freeze.at(-1)) d.step();
  assert.ok(d.log.some((x) => x.e.k === "crash" && x.e.what === "truck"));
  assert.ok(d.crews[VS.solo].job, "the solo team is on its mini-game");
});
