import test from "node:test";
import assert from "node:assert/strict";
import { RunnerModel, STEP } from "../src/game/model.js";
import { autopilotAction } from "../src/game/autopilot.js";

const play = (seed, metres) => {
  const model = new RunnerModel();
  model.start(seed);
  let steps = 0;
  while (model.state === "running" && model.distance < metres && steps++ < 400000) {
    const action = autopilotAction(model);
    if (action) model.command(action);
    model.update(STEP);
  }
  return model;
};

test("autopilot survives the full difficulty ramp on every seed", () => {
  for (const seed of [1, 2, 3, 5, 8, 13, 21, 34]) {
    const model = play(seed, 2000);
    assert.equal(model.state, "running", `seed ${seed} ended at ${Math.floor(model.distance)} m`);
    assert.equal(model.lives, 3, `seed ${seed} took hits by ${Math.floor(model.distance)} m`);
  }
});

test("autopilot collects most of the bags it passes", () => {
  const model = play(42, 1200);
  const seen = model.bags + model.items.filter((i) => i.type === "bag" && !i.done).length;
  assert.ok(model.bags > 60, `collected ${model.bags}`);
  assert.ok(model.bags / Math.max(1, seen) > 0.7, `collected ${model.bags} of ${seen} seen`);
});

test("autopilot does nothing outside a run", () => {
  const model = new RunnerModel();
  assert.equal(autopilotAction(model), null);
});
