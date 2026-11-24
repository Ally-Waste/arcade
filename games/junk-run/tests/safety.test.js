import test from "node:test";
import assert from "node:assert/strict";
import { district, setup } from "../tools/simulate.mjs";
import { INFRACTIONS, SAFETY, createSafety } from "../src/safety.js";
import { createBlockLookup } from "../src/streets.js";
import { MIN_BLOCK_AREA, ringArea } from "../src/dispatch.js";
import { pointOn, signalAt } from "../src/traffic.js";

const STEP = 1 / 120;
const { traffic, roads } = setup();
const net = traffic.net;
const sidewalk = createBlockLookup(district.blocks.filter((r) => ringArea(r) >= MIN_BLOCK_AREA).map((ring) => ({ ring })));
const examiner = () => createSafety({ links: district.roads.links, index: roads, sidewalkAt: (x, z) => Boolean(sidewalk(x, z)) });
const quiet = { vehicles: [], honks: [], time: 0 };

// A truck at s along edge e, `offset` m right of its centreline, driving its way (or against it) at `speed`.
function on(e, s, { offset = e.lanes.at(-1), speed = 10, against = false } = {}) {
  const p = pointOn(e, s, offset, {});
  const heading = p.heading + (against ? Math.PI : 0);
  return { x: p.x, z: p.z, y: 0, heading, vx: Math.sin(heading) * speed, vz: Math.cos(heading) * speed, grounded: true, airTime: 0, yawRate: 0 };
}
// Steps the examiner `seconds` with the truck held by `pose(t)` (or fixed); returns every kind found.
function drive(safety, pose, seconds, extra = {}) {
  const found = [];
  for (let t = 0; t < seconds; t += STEP) found.push(...safety.step(typeof pose === "function" ? pose(t) : pose, STEP, { traffic: quiet, ...extra }));
  return found;
}
const named = (name, pred = () => true) => net.edges.find((e) => e.name === name && !e.alley && e.len > 80 && pred(e));
const oneWay = named("MONTGOMERY ST", (e) => district.roads.links[e.link].oneway !== 0);
const twoWay = named("CALIFORNIA ST", (e) => district.roads.links[e.link].oneway === 0 && e.width > 12);

test("every infraction has a ticket's words and costs safety points; the worst are a collision and a red light", () => {
  for (const [kind, f] of Object.entries(INFRACTIONS)) {
    assert.ok(f.label.length > 2 && f.label === f.label.toUpperCase(), kind);
    assert.ok(f.points > 0 && f.points <= 20, kind);
  }
  assert.deepEqual(Object.keys(INFRACTIONS).filter((k) => INFRACTIONS[k].major).sort(), ["collision", "redLight"]);
});

test("driving the limit in your lane, on the green, is clean", () => {
  const safety = examiner();
  assert.deepEqual(drive(safety, (t) => on(oneWay, 15 + t * SAFETY.limit, { speed: SAFETY.limit }), 3), []);
  assert.deepEqual(drive(examiner(), (t) => on(twoWay, 15 + t * SAFETY.limit, { speed: SAFETY.limit }), 3), []);
});

test("speeding counts after a moment over the grace, and again every few seconds it goes on", () => {
  const fast = SAFETY.grace + 2;
  const found = drive(examiner(), (t) => on(twoWay, 10 + ((t * fast) % 60), { speed: fast }), SAFETY.speedHold + SAFETY.repeat * 2 + 0.1);
  assert.deepEqual(found, ["speeding", "speeding", "speeding"]);
  assert.deepEqual(drive(examiner(), on(twoWay, 30, { speed: SAFETY.limit + 1 }), 5), [], "over the posted limit but inside the grace");
});

test("wrong way: against a one-way street, or over the centreline of a two-way one, away from junctions", () => {
  assert.deepEqual(drive(examiner(), (t) => on(oneWay, oneWay.len - 15 - t * 8, { speed: 8, against: true, offset: 0 }), 1.2), ["wrongWay"]);
  assert.deepEqual(drive(examiner(), (t) => on(twoWay, 15 + t * 8, { speed: 8, offset: -2.5 }), 1.2), ["wrongWay"]);
  assert.deepEqual(drive(examiner(), (t) => on(twoWay, 15 + t * 8, { speed: 8, offset: 2.5 }), 1.2), [], "its own side");
});

test("running a red counts when the nose crosses the line on red; on green or amber it does not", () => {
  const e = net.edges.find((x) => x.signal && x.len - x.setback > 40 && !x.alley);
  const line = e.len - e.setback - SAFETY.truckHalf + SAFETY.overLine;
  const at = (state) => {
    for (let t = 0; t < 40; t += 0.05) if (signalAt(e, t) === state && signalAt(e, t - 1) === state) return t;
    throw new Error(state);
  };
  const cross = (time) => {
    const safety = examiner();
    return drive(safety, (t) => on(e, line - 3 + t * 6, { speed: 6 }), 1, { traffic: { ...quiet, time } });
  };
  assert.deepEqual(cross(at("red")), ["redLight"]);
  assert.deepEqual(cross(at("green")), []);
  assert.deepEqual(cross(at("amber")), []);
});

test("contacts: a vehicle at 1.5 m/s is a collision, a nudge is not; a wall at 2.5 m/s is a building", () => {
  assert.deepEqual(drive(examiner(), on(twoWay, 30, { speed: 0 }), STEP, { hits: [{ id: 1, kind: "sedan", speed: 1 }] }), []);
  assert.deepEqual(drive(examiner(), on(twoWay, 30, { speed: 3 }), STEP, { hits: [{ id: 1, kind: "sedan", speed: 3 }] }), ["collision"]);
  assert.deepEqual(drive(examiner(), on(twoWay, 30, { speed: 3 }), STEP, { wallBump: 3 }), ["building"]);
  assert.deepEqual(drive(examiner(), on(twoWay, 30, { speed: 3 }), STEP, { wallBump: 1 }), [], "a scrape");
});

test("air off a crest counts once per jump; a held slide is a skid", () => {
  const safety = examiner();
  const flying = (t) => ({ ...on(twoWay, 30), grounded: t > 0.6, airTime: t > 0.6 ? 0 : t });
  assert.deepEqual(drive(safety, flying, 1), ["airborne"]);
  const slide = (t) => {
    const p = on(twoWay, 20 + t * 9, { speed: 9 });
    const v = p.heading + 0.5;
    return { ...p, vx: Math.sin(v) * 9, vz: Math.cos(v) * 9 };
  };
  assert.deepEqual(drive(examiner(), slide, SAFETY.skidHold + 0.1), ["skid"]);
});

test("following too close behind a car going the same way counts; at a crawl it is just traffic", () => {
  const close = (speed) => {
    const truck = on(twoWay, 30, { speed });
    const car = { live: true, x: truck.x + Math.sin(truck.heading) * 8, z: truck.z + Math.cos(truck.heading) * 8, heading: truck.heading, half: 2.3, v: speed };
    return drive(examiner(), truck, SAFETY.closeHold + 0.05, { traffic: { ...quiet, vehicles: [car] } });
  };
  assert.deepEqual(close(12), ["tailgating"]);
  assert.deepEqual(close(3), []);
});

test("a cut-off is a driver behind, going the same way, honking as the truck pulls in across them", () => {
  const truck = on(twoWay, 40, { speed: 6 });
  const honk = (dHeading, behind = 8) => ({
    x: truck.x - Math.sin(truck.heading) * behind,
    z: truck.z - Math.cos(truck.heading) * behind,
    heading: truck.heading + dHeading,
  });
  const pulled = { ...truck, heading: truck.heading + 0.4 };
  assert.deepEqual(drive(examiner(), pulled, STEP, { traffic: { ...quiet, honks: [honk(0)] } }), ["cutOff"]);
  assert.deepEqual(drive(examiner(), truck, STEP, { traffic: { ...quiet, honks: [honk(0)] } }), [], "straight ahead of them: braking, not cutting in");
  assert.deepEqual(drive(examiner(), pulled, STEP, { traffic: { ...quiet, honks: [honk(Math.PI / 2)] } }), [], "a crossing driver giving way");
});
