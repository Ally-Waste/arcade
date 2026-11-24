import test from "node:test";
import assert from "node:assert/strict";
import { CALLOUTS, CALLOUT_RULES, createCallouts } from "../src/callouts.js";
import { INFRACTIONS } from "../src/safety.js";

const show = (c, t, suppressed = false) => {
  const b = c.take(t, suppressed, {});
  return b && b.word;
};

test("bursts are for good moments only; unsafe driving is a ticket, never a burst", () => {
  for (const kind of Object.keys(INFRACTIONS)) assert.equal(CALLOUTS[kind], undefined, `${kind} is a ticket`);
  for (const gone of ["hit", "air", "drift", "line", "shortcut", "grit"]) assert.equal(CALLOUTS[gone], undefined, `${gone} is not a moment on a road test`);
  for (const { tone } of Object.values(CALLOUTS)) assert.equal(tone, "good");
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
