import test from "node:test";
import assert from "node:assert/strict";
import { createBlockLookup, insideRing } from "../src/streets.js";

const square = (x, z, h) => Float32Array.from([x - h, z - h, x + h, z - h, x + h, z + h, x - h, z + h]);

test("a point is inside a ring by the even-odd rule", () => {
  assert.ok(insideRing(square(0, 0, 5), 1, 1));
  assert.ok(!insideRing(square(0, 0, 5), 6, 0));
});

test("the curb island lookup finds the island under a point and nothing in the street", () => {
  const blocks = [{ ring: square(0, 0, 40) }, { ring: square(100, 0, 20) }];
  const at = createBlockLookup(blocks);
  assert.equal(at(10, -30), blocks[0]);
  assert.equal(at(95, 5), blocks[1]);
  assert.equal(at(65, 0), null);
});
