import test from "node:test";
import assert from "node:assert/strict";
import { CALLOUTS, CALLOUT_RULES, createCallouts } from "../src/callouts.js";

const show = (c, t, suppressed = false) => {
  const b = c.take(t, suppressed, {});
  return b && b.word;
};

test("each moment has its own words, never blaming ones, and they rotate so none comes twice in a row", () => {
  for (const [kind, { words }] of Object.entries(CALLOUTS)) {
    assert.ok(words.length >= 1);
    for (const w of words) assert.ok(!/CRASH|BAD|FAIL|OOPS|CLOSE ONE/.test(w), `${kind}: ${w}`);
  }
  assert.equal(CALLOUTS.near, undefined, "passing close to traffic is never celebrated");
  for (const [kind, { words }] of Object.entries(CALLOUTS)) {
    const c = createCallouts();
    const seen = [];
    for (let i = 0; i < 4; i++) {
      c.offer(kind, 3, 9);
      seen.push(show(c, i * 10));
    }
    if (words.length > 1) assert.ok(seen.every((w, i) => i === 0 || w !== seen[i - 1]), `${kind}: ${seen.join(" ")}`);
  }
});

test("a banked multiplier names it, a hard hit bursts bigger, and a scrape says nothing", () => {
  const c = createCallouts();
  c.offer("bank", 3);
  assert.equal(show(c, 0), "BANKED ×3!");
  c.offer("hit", 0, CALLOUT_RULES.hitMin - 0.5);
  assert.equal(show(c, 10), null, "a scrape");
  c.offer("hit", 0, 3);
  const soft = c.take(20, false, {}).scale;
  c.offer("hit", 0, 12);
  const hard = c.take(30, false, {}).scale;
  assert.ok(hard > soft, `${soft} then ${hard}`);
});

test("one burst at a time: the most important moment of the frame wins", () => {
  const c = createCallouts();
  for (const kind of ["turn", "line", "drift", "shortcut", "air", "hit", "grit", "clean", "speedy", "nailed", "bank"]) c.offer(kind, 2, 9);
  assert.equal(c.take(0, false, {}).kind, "bank");
  for (const kind of ["shortcut", "air", "hit"]) c.offer(kind, 0, 9);
  assert.equal(c.take(10, false, {}).kind, "hit");
  for (const kind of ["turn", "line"]) c.offer(kind);
  assert.equal(c.take(20, false, {}).kind, "line");
});

test("a cooldown keeps bursts apart, and the finale's camera shows only its own", () => {
  const c = createCallouts();
  c.offer("air");
  assert.ok(show(c, 0));
  c.offer("drift");
  assert.equal(show(c, CALLOUT_RULES.cooldown - 0.1), null, "too soon");
  c.offer("drift");
  assert.ok(show(c, CALLOUT_RULES.cooldown + 0.1));
  c.offer("hit", 0, 9);
  assert.equal(show(c, 10, true), null, "the finale has the screen");
  c.offer("finale");
  assert.equal(show(c, 10.1, true), "KA-BLAM!");
});
