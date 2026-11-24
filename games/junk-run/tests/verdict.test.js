import test from "node:test";
import assert from "node:assert/strict";
import { verdictLine } from "../src/hud.js";

const run = (kinds, top = 20) => ({ top, infractions: kinds.map((kind) => ({ kind, points: 5 })) });

test("the verdict names the worst of the run, counted, against what an Ally driver does", () => {
  assert.equal(verdictLine(run(["speeding", "collision", "collision", "redLight"])), "2 cars in the rear-view. Ally drivers bring everyone home safely.");
  assert.equal(verdictLine(run(["collision"])), "1 car in the rear-view. Ally drivers bring everyone home safely.");
  assert.equal(verdictLine(run(["airborne", "redLight", "redLight", "redLight"])), "3 red lights run. Ally drivers stop for every one.");
  assert.equal(verdictLine(run(["airborne", "skid"])), "Airborne once. Ally trucks keep their wheels on the road.");
  assert.match(verdictLine(run(["speeding", "speeding"], 24)), /^Top speed 54 mph\./);
});

test("a clean run is still not approved, just suspicious", () => {
  assert.match(verdictLine(run([])), /Suspiciously clean/);
});
