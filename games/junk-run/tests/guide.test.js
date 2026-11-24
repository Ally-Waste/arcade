import test from "node:test";
import assert from "node:assert/strict";
import { course, setup } from "../tools/simulate.mjs";
import { TURN_PREVIEW, turnReach } from "../src/guide.js";

const { guide } = setup({ cars: false });

test("leaving the first stop, the right turn onto Montgomery St is called well before the corner and counts down", () => {
  const from = course.jobs[0];
  const path = guide.path(1, from.x, from.z, from.heading);
  let lastMetres = Infinity;
  let first = null;
  // Down California St toward the corner, a point every 10 m along the route.
  for (let i = 10; i < path.length / 2; i += 5) {
    const x = path[2 * i], z = path[2 * i + 1];
    const px = path[2 * i - 2], pz = path[2 * i - 1];
    const way = guide.route(1, x, z, Math.atan2(x - px, z - pz), 28, TURN_PREVIEW);
    if (!way.turn) {
      if (first) break; // past the corner
      continue;
    }
    first ??= way.turn;
    assert.equal(way.turn.side, "right", `at ${x.toFixed(0)}, ${z.toFixed(0)}`);
    assert.ok(way.turn.metres <= lastMetres + 4, "it only ever counts down");
    lastMetres = way.turn.metres;
    assert.ok(way.turn.exit.z > 0.9, "Montgomery St runs south");
  }
  assert.ok(first && first.metres > 120, `first called ${first?.metres} m out`);
});

test("the arrow commits to a turn 3.5 s out at speed, and never later than 45 m", () => {
  assert.equal(turnReach(0), 45);
  assert.equal(turnReach(10), 45);
  assert.ok(Math.abs(turnReach(20) - 70) < 1e-9);
  assert.ok(turnReach(30) < TURN_PREVIEW, "the cue is always up before the arrow swings");
});

test("on the way to every stop, the cue never flips side from one step to the next", () => {
  for (const [k, leg] of [course.start, ...course.jobs].entries()) {
    const target = k;
    if (target >= course.jobs.length + 1) break;
    const path = guide.path(target, leg.x, leg.z, leg.heading);
    let prev = null;
    for (let i = 3; i < path.length / 2 - 3; i += 2) {
      const x = path[2 * i], z = path[2 * i + 1];
      const way = guide.route(target, x, z, Math.atan2(x - path[2 * i - 2], z - path[2 * i - 1]), 28, TURN_PREVIEW);
      const now = way.turn && `${way.turn.side}@${Math.round(way.turn.metres / 20)}`;
      if (prev && now && prev.split("@")[0] !== now.split("@")[0])
        assert.ok(Number(prev.split("@")[1]) <= 1, `leg ${target}: ${prev} then ${now} at ${x.toFixed(0)}, ${z.toFixed(0)}`);
      prev = now;
    }
  }
});
