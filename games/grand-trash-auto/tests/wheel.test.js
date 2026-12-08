import assert from "node:assert/strict";
import { test } from "node:test";
import { WheelTracker } from "../src/host/wheel.js";
import { clock, play, sweep } from "./lib/hands.js";

const last = (trace) => trace.at(-1);
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

test("hands held level are picked up and steer straight", () => {
  const w = new WheelTracker();
  const trace = play(w, [[1, 0]]);
  assert.notEqual(trace[3].status, "tracking", "not on the first few frames");
  assert.equal(last(trace).status, "tracking");
  assert.equal(last(trace).steer, 0);
});

test("turning the wheel right steers right, left steers left", () => {
  const right = last(play(new WheelTracker(), [[0.5, 0], [0.5, sweep(0, 0.6)], [0.5, 0.6]]));
  const left = last(play(new WheelTracker(), [[0.5, 0], [0.5, sweep(0, -0.6)], [0.5, -0.6]]));
  assert.ok(right.steer > 0.3 && right.steer < 1, `right ${right.steer}`);
  assert.ok(left.steer < -0.3 && left.steer > -1, `left ${left.steer}`);
  assert.ok(Math.abs(right.steer + left.steer) < 0.02, "the same either way");
});

test("9-and-3 to 6-and-12 and on to 5-and-11 holds full left lock without dropping", () => {
  const w = new WheelTracker();
  // The right hand climbs from 3 o'clock to 12, then past it to 11.
  const trace = play(w, [[0.5, clock(3)], [0.8, sweep(clock(3), clock(0))], [0.5, clock(0)], [0.5, sweep(clock(0), clock(-1))], [1, clock(-1)]]);
  const after = trace.filter((f) => f.t > 1.4);
  assert.ok(after.every((f) => f.status === "tracking"), "stays tracking the whole way");
  assert.ok(after.every((f) => f.steer < -0.95), `full left throughout, worst ${Math.max(...after.map((f) => f.steer))}`);
});

test("the same hard turn to the right: 9-and-3 to 12-and-6 and beyond", () => {
  const trace = play(new WheelTracker(), [[0.5, 0], [0.8, sweep(0, Math.PI / 2)], [0.5, sweep(Math.PI / 2, 2.1)], [1, 2.1]]);
  const after = trace.filter((f) => f.t > 1.4);
  assert.ok(after.every((f) => f.status === "tracking" && f.steer > 0.95));
});

test("winding back from a hard turn comes back to straight, not past it", () => {
  const w = new WheelTracker();
  const trace = play(w, [[0.5, 0], [0.8, sweep(0, -2.1)], [0.5, -2.1], [0.9, sweep(-2.1, 0)], [1, 0]]);
  assert.ok(Math.abs(last(trace).steer) < 0.02, `ends at ${last(trace).steer}`);
  assert.ok(trace.filter((f) => f.t > 2).every((f) => f.steer <= 0.02), "never swings out to the right on the way back");
});

test("the pose model's jitter does not wobble a level wheel", () => {
  const w = new WheelTracker();
  const trace = play(w, [[4, 0]], { jitter: 0.006, rand: seeded(5) });
  const steady = trace.filter((f) => f.t > 0.5);
  assert.ok(steady.every((f) => f.status === "tracking"));
  assert.ok(steady.every((f) => Math.abs(f.steer) < 0.03), `worst ${Math.max(...steady.map((f) => Math.abs(f.steer)))}`);
});

test("a held turn is steady: holding the wheel does not wind the steering up", () => {
  const w = new WheelTracker();
  const trace = play(w, [[0.5, 0], [0.4, sweep(0, 0.45)], [5, 0.45]], { jitter: 0.004, rand: seeded(9) });
  const held = trace.filter((f) => f.t > 1.6).map((f) => f.steer);
  assert.ok(Math.max(...held) - Math.min(...held) < 0.08, `drifts by ${Math.max(...held) - Math.min(...held)}`);
});

test("a couple of lost frames mid-turn are ridden out", () => {
  const w = new WheelTracker();
  const trace = play(w, [[0.5, 0], [0.5, sweep(0, 0.8)], [0.2, null], [0.5, 0.8]]);
  assert.ok(trace.filter((f) => f.t > 0.4).every((f) => f.status === "tracking"));
  assert.ok(last(trace).steer > 0.5);
});

test("dropping the hands lets go of the wheel and it centres", () => {
  const w = new WheelTracker();
  const trace = play(w, [[0.5, 0], [0.5, sweep(0, 0.8)], [2.5, null]]);
  assert.equal(last(trace).status, "searching");
  assert.ok(Math.abs(last(trace).steer) < 0.02, `steer ${last(trace).steer}`);
});

test("hands resting low are not taken for hands on the wheel", () => {
  const w = new WheelTracker();
  const trace = play(w, [[2, null]]);
  assert.ok(trace.every((f) => f.status !== "tracking"));
});

test("calibrating takes a slightly tilted resting grip as straight", () => {
  const w = new WheelTracker();
  play(w, [[1, 0.12]]);
  w.calibrate();
  const trace = play(w, [[1, 0.12]], { start: 3000 });
  assert.equal(last(trace).steer, 0);
});

test("past vertical the lower hand is lost and guessed at; the wheel follows the hand still in view", () => {
  const w = new WheelTracker();
  const rand = seeded(3);
  // Hard left: from a quarter turn on, the left (lower) hand is behind the arm.
  const lost = (angle) => (angle < -1.5 ? "left" : null);
  const trace = play(w, [[0.5, 0], [1, sweep(0, -1.5)], [0.8, sweep(-1.5, -2.1)], [2, -2.1]], { rand, lost });
  const held = trace.filter((f) => f.t > 2.8);
  assert.ok(held.every((f) => f.status === "tracking"), "keeps hold");
  const angles = held.map((f) => f.angle);
  assert.ok(Math.max(...angles) - Math.min(...angles) < 0.12, `wheel wanders by ${Math.max(...angles) - Math.min(...angles)} rad`);
  assert.ok(Math.abs(angles.at(-1) + 2.1) < 0.15, `reads ${angles.at(-1)} for a wheel at -2.1`);
});

test("one hand dropped from a level wheel is not taken for a turn", () => {
  const w = new WheelTracker();
  const trace = play(w, [[1, 0], [2, 0]], { lost: () => "left", rand: seeded(4) }).filter((f) => f.t > 1.8);
  assert.ok(trace.every((f) => Math.abs(f.steer) < 0.6 || f.status !== "tracking"), "no full-lock from a stray hand");
});
