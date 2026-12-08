import test from "node:test";
import assert from "node:assert/strict";
import {
  routeTheme,
  COMMUNITIES,
  COMMUNITY_DISTANCE,
} from "../src/game/route.js";
test("all five communities are visited from every starting point", () => {
  for (let start = 0; start < 5; start++) {
    const sequence = Array.from({ length: 5 }, (_, i) =>
      routeTheme(i * COMMUNITY_DISTANCE, start),
    );
    assert.equal(new Set(sequence).size, 5);
    assert.equal(sequence[0], start);
    assert.equal(routeTheme(5 * COMMUNITY_DISTANCE, start), start);
  }
});
test("route boundaries switch exactly at 280 metres", () => {
  assert.equal(routeTheme(279.99, 0), 0);
  assert.equal(routeTheme(280, 0), 1);
  assert.equal(routeTheme(1400, 0), 0);
  assert.equal(routeTheme(-20, 0), 0);
});
test("community identifiers and presentation names are distinct", () => {
  assert.equal(new Set(COMMUNITIES.map((c) => c.id)).size, 5);
  assert.equal(new Set(COMMUNITIES.map((c) => c.name)).size, 5);
});
