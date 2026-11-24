import test from "node:test";
import assert from "node:assert/strict";
import { CALLOUTS, CALLOUT_RULES, createCallouts } from "../src/callouts.js";
import { INFRACTIONS } from "../src/safety.js";

const show = (c, t, suppressed = false) => {
  const b = c.take(t, suppressed, {});
  return b && b.word;
};

test("good moments burst yellow-green; wild ones burst orange under the infraction's own name, except the long-running ones", () => {
  for (const kind of ["nailed", "hustle", "finale"]) assert.equal(CALLOUTS[kind].tone, "good", kind);
  for (const [kind, c] of Object.entries(CALLOUTS)) if (c.tone === "hit") assert.ok(INFRACTIONS[kind], `${kind} is an infraction`);
  for (const kind of ["collision", "airborne", "redLight", "wrongWay", "building"]) assert.equal(CALLOUTS[kind]?.tone, "hit", kind);
  for (const kind of ["speeding", "tailgating"]) assert.equal(CALLOUTS[kind], undefined, `${kind} goes on too long to be a moment`);
  assert.ok(CALLOUTS.finale.priority > CALLOUTS.nailed.priority && CALLOUTS.nailed.priority > CALLOUTS.collision.priority);
});

test("words rotate so none comes twice in a row", () => {
  for (const [kind, { words }] of Object.entries(CALLOUTS)) {
    const c = createCallouts();
    const seen = [];
    for (let i = 0; i < 4; i++) {
      c.offer(kind);
      seen.push(show(c, i * 10));
    }
    if (words.length > 1) assert.ok(seen.every((w, i) => i === 0 || w !== seen[i - 1]), `${kind}: ${seen.join(" ")}`);
  }
});

test("one burst at a time: the most important moment of the frame wins", () => {
  const c = createCallouts();
  c.offer("nailed");
  c.offer("finale");
  assert.equal(c.take(0, false, {}).kind, "finale");
});

test("a cooldown keeps bursts apart, and the finale's camera shows only its own", () => {
  const c = createCallouts();
  c.offer("nailed");
  assert.ok(show(c, 0));
  c.offer("nailed");
  assert.equal(show(c, CALLOUT_RULES.cooldown - 0.1), null, "too soon");
  c.offer("nailed");
  assert.ok(show(c, CALLOUT_RULES.cooldown + 0.1));
  c.offer("nailed");
  assert.equal(show(c, 10, true), null, "the finale has the screen");
  c.offer("finale");
  assert.equal(show(c, 10.1, true), "KA-BLAM!");
});
