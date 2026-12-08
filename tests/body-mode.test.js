import test from "node:test";
import assert from "node:assert/strict";
import { BODY_CONFIG, BodyPilot, lockPlayer } from "../src/game/body-input.js";
import { RunnerModel } from "../src/game/model.js";
import { ASPECT, NEAR, FAR, body, landmarks, run, hop, step, ramp } from "./body-motion.js";

const FRAME = 1000 / 30;
const types = (events) => events.map((e) => e.type);
const config = { ...BODY_CONFIG, aspect: ASPECT };

const raise = (t, start, hold) => ramp(t, start, 0.2) - ramp(t, start + 0.2 + hold, 0.2);

test("both hands held overhead start once per raise", () => {
  const events = run((t) => ({ arms: raise(t, 0.5, 2) + raise(t, 4, 1) }), 6);
  assert.deepEqual(types(events), ["start", "start"]);
  const [first, second] = events;
  assert.ok(first.at > 1 && first.at < 1.2, `first start at ${first.at.toFixed(2)} s`);
  assert.ok(second.at > 4.5 && second.at < 4.7, `second start at ${second.at.toFixed(2)} s`);
});

test("a short raise, one hand, or arms swinging never starts", () => {
  assert.deepEqual(types(run((t) => ({ arms: raise(t, 0.5, 0.25) }), 3)), []);
  assert.deepEqual(types(run((t) => ({ armL: raise(t, 0.5, 2) }), 3)), []);
  const swing = (t, phase) => Math.max(0, Math.sin(2 * Math.PI * (t + phase)));
  assert.deepEqual(types(run((t) => ({ armL: swing(t, 0), armR: swing(t, 0.5) }), 8)), []);
  assert.deepEqual(types(run((t) => ({ arms: swing(t, 0) }), 8)), []);
});

test("a jump with the arms thrown overhead jumps and does not start", () => {
  const events = run((t) => ({ ...hop(t), arms: raise(t, 0.7, 0.3) }), 2.5);
  assert.deepEqual(types(events), ["jump"]);
});

test("hands raised before calibration start once the player is calibrated", () => {
  const pilot = new BodyPilot({ aspect: ASPECT });
  const person = body();
  let started = null;
  for (let t = 0; t < 3000 && started === null; t += FRAME) {
    const actions = pilot.update({
      t,
      poses: [landmarks({ arms: 1 }, person)],
      game: { state: "ready", lane: 1 },
    });
    if (actions.includes("start")) started = t;
  }
  assert.ok(started >= config.calibrationMs, `started at ${started} ms`);
});

test("the lock takes the nearest person and a passer-by never steals it", () => {
  const near = body({ scale: NEAR }),
    far = body({ scale: FAR, seed: 3 }),
    big = body({ scale: 0.7, seed: 5 });
  const player0 = landmarks({}, near);
  let { lock, landmarks: player } = lockPlayer(
    null,
    [landmarks({ side: 1.5 }, far), player0],
    0,
    config,
  );
  assert.equal(player, player0);
  for (let t = FRAME; t < 2000; t += FRAME) {
    const stranger = landmarks({ side: 1.2 - t / 2000 }, big);
    let isNew;
    ({ lock, landmarks: player, isNew } = lockPlayer(lock, [stranger, landmarks({ side: 0.1 }, near)], t, config));
    assert.equal(isNew, false, `lock moved at ${t.toFixed(0)} ms`);
    assert.notEqual(player, stranger);
  }
});

test("the lock holds through a short gap and lets go once the player is gone", () => {
  const near = body(),
    far = body({ scale: FAR, seed: 3 });
  let { lock } = lockPlayer(null, [landmarks({}, near)], 0, config);
  const bystander = () => [landmarks({ side: 1.5 }, far)];
  let found = lockPlayer(lock, bystander(), 900, config);
  assert.equal(found.landmarks, null);
  assert.equal(found.lock, lock);
  found = lockPlayer(lock, bystander(), 1100, config);
  assert.equal(found.isNew, true);
  assert.ok(found.landmarks);
});

function session(seconds, poseAt, { model = new RunnerModel(), until } = {}) {
  const pilot = new BodyPilot({ aspect: ASPECT });
  const log = [];
  for (let t = 0; t < seconds * 1000; t += FRAME) {
    const actions = pilot.update({
      t,
      poses: poseAt(t / 1000, model),
      game: { state: model.state, lane: model.lane },
    });
    for (const action of actions) {
      if (action === "start") model.start(1);
      else model.command(action);
      log.push({ at: t / 1000, action, state: model.state, lane: model.lane });
    }
    if (until?.(model, t / 1000)) break;
  }
  return { model, pilot, log };
}

test("standing still then raising both hands starts the run, and lanes follow the body", () => {
  const person = body();
  const { model, log } = session(6, (t) => [
    landmarks({ arms: raise(t, 1.5, 0.8), side: step(t - 3).side }, person),
  ]);
  assert.deepEqual(
    log.map((e) => e.action),
    ["start", "left"],
  );
  assert.equal(model.state, "running");
  assert.equal(model.lane, 0);
});

test("lanes are absolute, so a new run puts the model under the player", () => {
  const person = body();
  const model = new RunnerModel();
  let restarted = false;
  const { log } = session(
    8,
    (t) => [landmarks({ arms: raise(t, 1.5, 0.8), side: step(t - 3).side }, person)],
    {
      model,
      until: (m, t) => {
        if (t > 5 && !restarted) {
          m.start(2);
          restarted = m.lane === 1;
        }
        return t > 5.2;
      },
    },
  );
  assert.equal(model.lane, 0, "the restarted model moved back under the player");
  assert.deepEqual(
    log.map((e) => e.action),
    ["start", "left", "left"],
  );
});

test("leaving the frame pauses after a second, and returning resumes after calibrating", () => {
  const person = body();
  const away = (t) => t > 4 && t < 6;
  const { log } = session(9, (t) =>
    away(t) ? [] : [landmarks({ arms: raise(t, 1.5, 0.8) }, person)],
  );
  const [start, pause, resume] = log;
  assert.deepEqual(log.map((e) => e.action), ["start", "pause", "pause"]);
  assert.ok(start.at < 3);
  assert.equal(pause.state, "paused");
  assert.ok(pause.at > 5 && pause.at < 5.1, `paused at ${pause.at.toFixed(2)} s`);
  assert.equal(resume.state, "running");
  assert.ok(resume.at > 7 && resume.at < 7.2, `resumed at ${resume.at.toFixed(2)} s`);
});

test("with nobody in frame the keyboard runs the game undisturbed", () => {
  const model = new RunnerModel();
  model.start(1);
  model.command("left");
  const { log } = session(4, () => [], { model });
  assert.deepEqual(log, []);
  assert.equal(model.state, "running");
  assert.equal(model.lane, 0);
});

test("a passer-by mid-run changes nothing", () => {
  const person = body(),
    stranger = body({ scale: FAR, seed: 9 });
  const { log, model } = session(8, (t) => [
    ...(t > 4 ? [landmarks({ side: 2 - (t - 4) }, stranger)] : []),
    landmarks({ arms: raise(t, 1.5, 0.8) }, person),
  ]);
  assert.deepEqual(log.map((e) => e.action), ["start"]);
  assert.equal(model.lane, 1);
});

test("game over recalibrates, and raising both hands again restarts", () => {
  const person = body();
  const model = new RunnerModel();
  const { log } = session(
    9,
    (t, m) => {
      if (t > 3.5 && t < 3.6 && m.state === "running") m.state = "over";
      return [landmarks({ arms: raise(t, 1.5, 0.8) + raise(t, 6, 0.8) }, person)];
    },
    { model },
  );
  assert.deepEqual(log.map((e) => e.action), ["start", "start"]);
  assert.equal(model.state, "running");
});

test("the prompt asks the player to stand in frame, then to raise both hands", () => {
  const pilot = new BodyPilot({ aspect: ASPECT });
  const person = body();
  const game = { state: "ready", lane: 1 };
  pilot.update({ t: 0, poses: [], game });
  assert.equal(pilot.prompt.cue, "stand");
  let t = 0;
  for (; t < 1500; t += FRAME) pilot.update({ t, poses: [landmarks({}, person)], game });
  assert.equal(pilot.prompt.cue, "hands");
  pilot.update({ t, poses: [landmarks({}, person)], game: { state: "running", lane: 1 } });
  assert.equal(pilot.prompt, null);
});

test("a player who steps aside before raising their hands starts in the centre lane", () => {
  const person = body();
  const { log, model } = session(6, (t) => [
    landmarks({ side: step(t - 1.5).side, arms: raise(t, 3.5, 0.8) }, person),
  ]);
  assert.deepEqual(log.map((e) => e.action), ["start"]);
  assert.equal(model.lane, 1);
});

test("a player replaced mid-run pauses until the new player calibrates", () => {
  const person = body(),
    next = body({ scale: 0.5, seed: 4 });
  const { log } = session(7, (t) =>
    t < 4
      ? [landmarks({ side: 2 }, next), landmarks({ arms: raise(t, 1.5, 0.8) }, person)]
      : [landmarks({ side: 2 }, next)],
  );
  assert.deepEqual(log.map((e) => e.action), ["start", "pause", "pause"]);
  assert.equal(log[1].state, "paused");
  assert.ok(log[1].at > 4.9 && log[1].at < 5.1, `paused at ${log[1].at.toFixed(2)} s`);
  assert.ok(log[2].at > 6, `resumed at ${log[2].at.toFixed(2)} s`);
});
