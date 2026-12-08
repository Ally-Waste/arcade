import test from "node:test";
import assert from "node:assert/strict";
import { course } from "../tools/simulate.mjs";
import { START, STOPS } from "../src/intro-map.js";

// src/intro-map.js is generated from the course; if this fails, run node games/junk-run/tools/intro-map.mjs.
test("the opening's plan shows the course as it is: the truck's spot, the five stops and the station, in order", () => {
  assert.ok(Math.hypot(START.x - course.start.x, START.z - course.start.z) < 0.5, "start");
  const places = [...course.jobs, course.transfer];
  assert.equal(STOPS.length, places.length);
  STOPS.forEach(([x, z, along], i) => {
    assert.ok(Math.hypot(x - places[i].x, z - places[i].z) < 2, places[i].name);
    if (i) assert.ok(along > STOPS[i - 1][2], "in order along the route");
  });
  assert.equal(STOPS.at(-1)[2], 1);
});
