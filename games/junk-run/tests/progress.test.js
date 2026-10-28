import test from "node:test";
import assert from "node:assert/strict";
import { createProgress } from "../src/progress.js";

test("loading progress weights its sources, only moves forward, and completes when every source is done", () => {
  const seen = [];
  const p = createProgress({ code: 2, data: 1, art: 1 }, (f, complete) => seen.push([f, complete]));
  const code = p.source("code");
  const data = p.source("data");
  const art = p.source("art");
  data(0.5);
  assert.deepEqual(seen.at(-1), [0.125, false]);
  code(1);
  assert.deepEqual(seen.at(-1), [0.625, false]);
  data(0.2);
  assert.equal(seen.length, 2, "a report that goes backwards changes nothing");
  data(1);
  art(3);
  assert.deepEqual(seen.at(-1), [1, true], "values clamp at 1");
  assert.ok(p.complete());
  assert.throws(() => p.source("sound"));
});
