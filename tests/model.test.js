import test from "node:test";
import assert from "node:assert/strict";
import { RunnerModel, STEP, PLAYER_Z } from "../src/game/model.js";

const tick = (model, seconds) => {
  for (let i = 0; i < Math.round(seconds / STEP); i++) model.update(STEP);
};
const fresh = () => {
  const m = new RunnerModel();
  m.start(42);
  m.items = [];
  m.spawning = false;
  return m;
};
const obstacle = (m, type = "box", lane = 1, z = PLAYER_Z - 0.05) => {
  m.items.push({ id: "test", type, lane, z, done: false });
};

test("lane changes are bounded and converge quickly", () => {
  const m = fresh();
  for (let i = 0; i < 10; i++) m.command("left");
  assert.equal(m.lane, 0);
  tick(m, 0.3);
  assert.ok(Math.abs(m.x + 2.25) < 0.02);
  for (let i = 0; i < 10; i++) m.command("right");
  assert.equal(m.lane, 2);
});
test("jump clears boxes and landing resets gravity", () => {
  const m = fresh();
  m.command("jump");
  tick(m, 0.2);
  assert.ok(m.y > 1);
  obstacle(m);
  tick(m, 0.02);
  assert.equal(m.lives, 3);
  tick(m, 1);
  assert.equal(m.y, 0);
  assert.equal(m.vy, 0);
});
test("sliding clears overhead bars but not furniture", () => {
  const m = fresh();
  m.command("slide");
  obstacle(m, "bar");
  tick(m, 0.02);
  assert.equal(m.lives, 3);
  m.items = [];
  obstacle(m, "cart");
  tick(m, 0.02);
  assert.equal(m.lives, 2);
});
test("jumping cannot bypass a full-height sofa", () => {
  const m = fresh();
  m.command("jump");
  tick(m, 0.2);
  obstacle(m, "cart");
  tick(m, 0.02);
  assert.equal(m.lives, 2);
});
test("collisions reset streak, grant grace period, and end the third hit", () => {
  const m = fresh();
  m.combo = 23;
  for (let i = 0; i < 3; i++) {
    obstacle(m);
    tick(m, 0.02);
    assert.equal(m.combo, 0);
    assert.equal(m.lives, 2 - i);
    if (i < 2) {
      obstacle(m);
      tick(m, 0.02);
      assert.equal(m.lives, 2 - i);
      tick(m, 2.1);
    }
  }
  assert.equal(m.state, "over");
  const d = m.distance;
  tick(m, 2);
  assert.equal(m.distance, d);
});
test("pause freezes the entire simulation and ignores movement", () => {
  const m = fresh();
  tick(m, 1);
  m.command("pause");
  const snapshot = JSON.stringify(m);
  m.command("left");
  tick(m, 10);
  assert.equal(JSON.stringify(m), snapshot);
  m.command("pause");
  tick(m, 0.1);
  assert.ok(m.distance > 11);
});
test("magnet collects from other lanes and expires", () => {
  const m = fresh();
  m.magnet = 1;
  obstacle(m, "bag", 0, 0);
  tick(m, 0.02);
  assert.equal(m.bags, 1);
  assert.ok(m.score >= 25);
  tick(m, 1.1);
  assert.equal(m.magnet, 0);
});
test("pickup scores once and multiplier caps at five", () => {
  const m = fresh();
  m.combo = 40;
  obstacle(m, "bag");
  tick(m, 0.1);
  assert.equal(m.bags, 1);
  assert.equal(m.score, 125);
  assert.equal(m.multiplier, 5);
});
test("restart clears effects and supplies the welcoming pickup trail", () => {
  const m = fresh();
  m.magnet = 9;
  m.combo = 20;
  m.lives = 1;
  m.score = 99;
  m.command("slide");
  m.start(42);
  assert.equal(m.magnet, 0);
  assert.equal(m.combo, 0);
  assert.equal(m.lives, 3);
  assert.equal(m.score, 0);
  assert.equal(m.slide, 0);
  assert.equal(m.items.length, 6);
  assert.ok(m.items.every((i) => i.type === "bag" && i.lane === 1 && i.z < 0));
});
test("speed is capped and object count stays bounded on a long run", () => {
  const m = new RunnerModel();
  m.start(42);
  for (let i = 0; i < 120 * 600; i++) {
    m.invincible = 10;
    m.update(STEP);
  }
  assert.equal(m.speed, 25);
  assert.ok(m.items.length < 40);
  assert.equal(m.state, "running");
});

test("a late lane change past a cart is a close call worth 25", () => {
  const events = [];
  const m = new RunnerModel((e) => events.push(e.type));
  m.start(7);
  m.items = [];
  m.spawning = false;
  m.servicesEnabled = false;
  tick(m, 0.5);
  m.items.push({ id: "cart", type: "cart", lane: 1, z: PLAYER_Z - 1.6, done: false });
  m.command("left");
  tick(m, 0.25);
  assert.equal(m.lives, 3);
  assert.ok(events.includes("near"), "near event after a late dodge");
  assert.equal(m.score, 25);
});
test("a leisurely lane change is not a close call", () => {
  const events = [];
  const m = new RunnerModel((e) => events.push(e.type));
  m.start(7);
  m.items = [];
  m.spawning = false;
  m.servicesEnabled = false;
  m.command("left");
  tick(m, 0.6);
  m.items.push({ id: "cart", type: "cart", lane: 1, z: PLAYER_Z - 0.3, done: false });
  tick(m, 0.2);
  assert.equal(m.lives, 3);
  assert.ok(!events.includes("near"));
});
test("a low jump over a box is a close call, a high one is a plain dodge", () => {
  const low = [];
  const m = new RunnerModel((e) => low.push(e.type));
  m.start(7);
  m.items = [];
  m.spawning = false;
  m.servicesEnabled = false;
  m.command("jump");
  tick(m, 0.13);
  assert.ok(m.y > 0.95 && m.y < 1.2, `y at crossing ${m.y}`);
  obstacle(m, "box");
  tick(m, 0.02);
  assert.ok(low.includes("dodge") && low.includes("near"));
  const high = [];
  const h = new RunnerModel((e) => high.push(e.type));
  h.start(7);
  h.items = [];
  h.spawning = false;
  h.servicesEnabled = false;
  h.command("jump");
  tick(h, 0.3);
  assert.ok(h.y > 1.2, `apex region ${h.y}`);
  obstacle(h, "box");
  tick(h, 0.02);
  assert.ok(high.includes("dodge") && !high.includes("near"));
});
test("no close calls during damage protection", () => {
  const events = [];
  const m = new RunnerModel((e) => events.push(e.type));
  m.start(7);
  m.items = [];
  m.spawning = false;
  m.servicesEnabled = false;
  m.invincible = 2;
  m.command("jump");
  tick(m, 0.13);
  obstacle(m, "box");
  tick(m, 0.02);
  assert.ok(!events.includes("near"));
});
