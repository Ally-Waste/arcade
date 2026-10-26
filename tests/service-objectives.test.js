import test from "node:test";
import assert from "node:assert/strict";
import {
  ServiceObjectives,
  SERVICE_BONUS,
} from "../src/game/service-objectives.js";
import { RunnerModel, STEP, PLAYER_Z } from "../src/game/model.js";
import { composeSequence, SEQUENCES } from "../src/game/sequences.js";
const stretch = { id: "s", start: 10, end: 40, bagIds: ["a", "b", "c"] };
const advance = (m, distance) => {
  while (m.distance < distance && m.state === "running") m.update(STEP);
};

test("a full marked stretch awards once, rejects duplicate/foreign bags, and waits for every bag", () => {
  const s = new ServiceObjectives();
  s.register(stretch);
  s.collect("s", "a");
  s.collect("s", "a");
  s.collect("s", "not-a-target");
  assert.equal(s.view(15, 1).sweep.count, 1);
  assert.deepEqual(s.update(25, 2), []);
  s.collect("s", "b");
  s.collect("s", "c");
  assert.equal(s.update(39, 3)[0].points, SERVICE_BONUS.sweep);
  assert.equal(s.cleanSweeps, 1);
  assert.equal(s.view(39, 3).sweep.state, "complete");
  assert.deepEqual(s.update(45, 4), []);
  assert.equal(s.bonus, 250);
  assert.equal(s.stretches.size, 0);
});

test("missed bags fail only their stretch; an untouched next stretch can succeed", () => {
  const s = new ServiceObjectives();
  s.register(stretch);
  s.collect("s", "a");
  s.miss("s", "b");
  s.collect("s", "b");
  s.collect("s", "c");
  assert.equal(s.view(39, 3).sweep.state, "missed");
  assert.deepEqual(s.update(42, 4), []);
  s.register({ id: "next", start: 50, end: 70, bagIds: ["d"] });
  s.collect("next", "d");
  assert.equal(s.update(70, 6).length, 1);
  assert.equal(s.cleanSweeps, 1);
});

test("unfinished stretches expire without awarding or retaining memory", () => {
  const s = new ServiceObjectives();
  for (let i = 0; i < 1000; i++) {
    s.register({
      id: String(i),
      start: i * 80,
      end: i * 80 + 40,
      bagIds: ["a"],
    });
    s.update(i * 80 + 42, i * 5);
    assert.equal(s.stretches.size, 0);
  }
  assert.equal(s.cleanSweeps, 0);
});

test("safe service awards at completed community boundaries and resets after a collision", () => {
  const s = new ServiceObjectives();
  assert.deepEqual(s.update(279.9, 20), []);
  assert.equal(s.update(280, 21)[0].kind, "safety");
  assert.deepEqual(s.update(280.1, 22), []);
  s.collide(300);
  assert.equal(s.view(350, 25).safety.state, "missed");
  assert.deepEqual(s.update(560, 40), []);
  assert.equal(s.view(560, 40).safety.state, "active");
  assert.equal(s.update(840, 60)[0].communityIndex, 2);
  assert.equal(s.safeCommunities, 2);
  assert.equal(s.bonus, 1000);
  assert.equal(s.dirtyCommunities.size, 0);
});

test("boundary contacts invalidate the correct community before awards are resolved", () => {
  const old = new ServiceObjectives();
  old.collide(279.999);
  assert.deepEqual(old.update(280.05, 20), []);
  const next = new ServiceObjectives();
  next.collide(280);
  assert.equal(next.update(280.05, 20)[0].communityIndex, 0);
  assert.deepEqual(next.update(560, 40), []);
});

test("intro objective is playable, scored, paused, and reset by the actual model", () => {
  const events = [];
  const m = new RunnerModel((e) => events.push(e));
  m.start(42);
  advance(m, 48);
  assert.equal(m.bags, 6);
  assert.equal(m.services.cleanSweeps, 1);
  assert.equal(m.score, 6 * 25 + SERVICE_BONUS.sweep);
  assert.equal(events.filter((e) => e.type === "service").length, 1);
  m.command("pause");
  const before = JSON.stringify(m.services.view(m.distance, m.time));
  for (let i = 0; i < 200; i++) m.update(STEP);
  assert.equal(JSON.stringify(m.services.view(m.distance, m.time)), before);
  m.start(43);
  assert.equal(m.services.cleanSweeps, 0);
  assert.equal(m.services.bonus, 0);
  assert.equal(m.services.view(0, 0).sweep.count, 0);
});

test("missing a bag in the actual pickup window prevents Clean Sweep", () => {
  const m = new RunnerModel();
  m.start(42);
  m.command("right");
  advance(m, 19);
  m.command("left");
  advance(m, 48);
  assert.equal(m.bags, 5);
  assert.equal(m.services.cleanSweeps, 0);
  assert.equal(m.services.bonus, 0);
});

test("magnet collection counts marked targets exactly once; recovery fan is not part of the goal", () => {
  const p = composeSequence(SEQUENCES[2], 343, 2);
  assert.equal(p.service.bagIds.length, p.beats.length * 3);
  assert.ok(
    p.events
      .filter((e) => e.distance > p.service.end)
      .every((e) => !e.serviceId),
  );
  const m = new RunnerModel();
  m.start(42);
  m.spawning = false;
  m.services.register({
    id: "magnet-test",
    start: 0,
    end: 5,
    bagIds: ["target"],
  });
  m.items = [
    {
      id: "target",
      type: "bag",
      serviceId: "magnet-test",
      lane: 0,
      z: 0,
      done: false,
    },
  ];
  m.magnet = 9;
  m.update(STEP);
  m.update(STEP);
  assert.equal(m.bags, 1);
  assert.equal(m.services.cleanSweeps, 1);
  assert.equal(m.services.bonus, 250);
});

test("grace-period collisions still invalidate safety and crossing contacts have exact attribution", () => {
  const m = new RunnerModel();
  m.start(42);
  m.spawning = false;
  m.items = [];
  m.distance = 279.95;
  m.invincible = 2;
  m.items.push({
    id: "impact",
    type: "cart",
    lane: 1,
    z: PLAYER_Z - 0.02,
    routeDistance: 279.97,
    done: false,
  });
  m.update(STEP);
  assert.equal(m.lives, 3);
  assert.equal(m.services.safeCommunities, 0);
  const n = new RunnerModel();
  n.start(42);
  n.spawning = false;
  n.items = [];
  n.distance = 279.95;
  n.items.push({
    id: "impact",
    type: "cart",
    lane: 1,
    z: PLAYER_Z - 0.05,
    routeDistance: 280,
    done: false,
  });
  n.update(STEP);
  assert.equal(n.services.safeCommunities, 1);
  assert.ok(n.services.dirtyCommunities.has(1));
});
