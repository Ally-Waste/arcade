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
    for (const w of words) assert.ok(!/CRASH|CRUNCH|BAD|FAIL|OOPS|CLOSE ONE/.test(w), `${kind}: ${w}`);
  }
  for (const gone of ["near", "bank", "speedy", "clean"]) assert.equal(CALLOUTS[gone], undefined, `${gone} is not a moment in a time trial`);
  for (const [kind, { words }] of Object.entries(CALLOUTS)) {
    const c = createCallouts();
    const seen = [];
    for (let i = 0; i < 4; i++) {
      c.offer(kind, 9);
      seen.push(show(c, i * 10));
    }
    if (words.length > 1) assert.ok(seen.every((w, i) => i === 0 || w !== seen[i - 1]), `${kind}: ${seen.join(" ")}`);
  }
});

test("a barrier contact is a BONK, bigger for a harder one, and a scrape says nothing", () => {
  const c = createCallouts();
  c.offer("hit", CALLOUT_RULES.hitMin - 0.5);
  assert.equal(show(c, 0), null, "a scrape");
  c.offer("hit", 3);
  const soft = c.take(10, false, {});
  assert.equal(soft.word, "BONK!");
  c.offer("hit", 12);
  const hard = c.take(20, false, {}).scale;
  assert.ok(hard > soft.scale, `${soft.scale} then ${hard}`);
});

test("one burst at a time: the most important moment of the frame wins", () => {
  const c = createCallouts();
  for (const kind of ["line", "drift", "shortcut", "air", "hit", "grit", "nailed"]) c.offer(kind, 9);
  assert.equal(c.take(0, false, {}).kind, "nailed");
  for (const kind of ["shortcut", "air", "hit"]) c.offer(kind, 9);
  assert.equal(c.take(10, false, {}).kind, "hit");
  for (const kind of ["shortcut", "line"]) c.offer(kind);
  assert.equal(c.take(20, false, {}).kind, "shortcut");
});

test("a cooldown keeps bursts apart, and the finale's camera shows only its own", () => {
  const c = createCallouts();
  c.offer("air");
  assert.ok(show(c, 0));
  c.offer("drift");
  assert.equal(show(c, CALLOUT_RULES.cooldown - 0.1), null, "too soon");
  c.offer("drift");
  assert.ok(show(c, CALLOUT_RULES.cooldown + 0.1));
  c.offer("hit", 9);
  assert.equal(show(c, 10, true), null, "the finale has the screen");
  c.offer("finale");
  assert.equal(show(c, 10.1, true), "KA-BLAM!");
});
