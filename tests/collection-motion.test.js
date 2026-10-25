import test from "node:test";
import assert from "node:assert/strict";
import { sampleCollection } from "../src/game/collection-motion.js";
import { RunnerModel, STEP } from "../src/game/model.js";

test("magnet flight starts at the bag and ends exactly at the moving collection target", () => {
  const f = { from: { x: -2.25, y: 0, z: -5 }, magnet: true },
    end = { x: 1.6, y: 1.2, z: 2 };
  const start = sampleCollection(f, 0, end),
    finish = sampleCollection(f, 1, end);
  assert.deepEqual([start.x, start.y, start.z, start.scale], [-2.25, 0, -5, 1]);
  for (const key of ["x", "y", "z"])
    assert.ok(Math.abs(finish[key] - end[key]) < 1e-10);
  assert.equal(finish.scale, 0);
  assert.ok(sampleCollection(f, 0.5, end).y > end.y);
});
test("flight paths stay finite and reduced motion preserves the collection destination", () => {
  for (const magnet of [true, false])
    for (const x of [-2.25, 0, 2.25]) {
      const f = { from: { x, y: 0, z: -5 }, magnet },
        end = { x: 0, y: 1.2, z: 2 };
      for (let i = 0; i <= 100; i++) {
        const p = sampleCollection(f, i / 100, end, true);
        assert.ok(Object.values(p).every(Number.isFinite));
        assert.ok(p.scale >= 0);
        assert.equal(p.roll, 0);
      }
      assert.equal(sampleCollection(f, 2, end, true).scale, 0);
    }
});
test("pickup events retain identity and position so pooled meshes can finish their animation", () => {
  const events = [],
    m = new RunnerModel((e) => events.push(e));
  m.start(42);
  m.nextRow = Infinity;
  m.magnet = 1;
  m.items = [{ id: "off-lane-bag", type: "bag", lane: 0, z: -4, done: false }];
  m.update(STEP);
  const e = events.find((e) => e.type === "pickup");
  assert.equal(e.id, "off-lane-bag");
  assert.equal(e.lane, 0);
  assert.equal(e.magnetic, true);
  assert.ok(e.z > -4);
  for (let i = 0; i < 120; i++) m.update(STEP);
  assert.equal(events.filter((e) => e.type === "pickup").length, 1);
});
