import assert from "node:assert/strict";
import { test } from "node:test";
import { autoDrive } from "../src/game/autodrive.js";
import { Sim } from "../src/game/sim.js";
import { replay, STEP, toTrace } from "../src/game/trace.js";

test("a recorded shift plays back to exactly the same result", () => {
  const sim = new Sim({ seed: 11, bots: { arm: false, dispatch: true, service: true } });
  for (let i = 0; i < 90 / STEP; i++) {
    // A person on the loader's phone, grabbing whenever something is in reach.
    const b = sim.seg.bins.find((x) => x.state === "out" && Math.abs(x.s - sim.truck.s) < 3);
    if (b && i % 20 === 0) sim.input("arm", { a: "grab", side: b.side });
    sim.step(STEP, autoDrive(sim) + Math.sin(i / 37) * 0.1);
  }
  const trace = JSON.parse(JSON.stringify(toTrace(sim)));
  const again = replay(trace);
  assert.equal(again.score, sim.score);
  assert.deepEqual(again.stats, sim.stats);
  assert.deepEqual([again.truck.wx, again.truck.wz, again.truck.h], [sim.truck.wx, sim.truck.wz, sim.truck.h]);
  assert.ok(trace.acts.length > 0, "the loader's grabs were recorded");
});
