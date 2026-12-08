import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { CollectionEffects } from "../src/game/magnet-effects.js";
const state = { x: 0, y: 0, slide: 0, magnet: 9 };
const mesh = () => {
  const m = new THREE.Group();
  m.position.set(-2.25, 0, -5);
  return m;
};

test("collection transfers mesh ownership and releases each flight exactly once", () => {
  const scene = new THREE.Scene(),
    released = [],
    arrived = [];
  const fx = new CollectionEffects(scene, {
    onArrival: (e) => arrived.push(e.id),
  });
  for (let i = 0; i < 30; i++)
    fx.collect(mesh(), { id: i, magnetic: true }, (m) => released.push(m));
  assert.equal(fx.flights.length, 24);
  assert.equal(released.length, 6);
  for (let i = 0; i < 120; i++)
    fx.update(1 / 120, state, false, new THREE.Vector3(0.8, 1.3, 2));
  assert.equal(fx.flights.length, 0);
  assert.equal(released.length, 30);
  assert.equal(new Set(released).size, 30);
  assert.equal(arrived.length, 24);
  fx.reset();
  assert.equal(released.length, 30);
  fx.dispose();
  assert.equal(scene.children.length, 0);
});
test("reset cancels pending arrivals and restores pooled transforms", () => {
  const released = [];
  let arrivals = 0;
  const fx = new CollectionEffects(new THREE.Scene(), {
    onArrival: () => arrivals++,
  });
  const bag = mesh();
  fx.collect(bag, { magnetic: true }, (m) => released.push(m));
  fx.update(0.25, state);
  fx.reset();
  assert.equal(arrivals, 0);
  assert.equal(released.length, 1);
  assert.deepEqual(bag.scale.toArray(), [1, 1, 1]);
  assert.equal(fx.trailGeometry.drawRange.count, 0);
  assert.equal(fx.sparks.count, 0);
  assert.equal(fx.root.visible, false);
  fx.dispose();
});
test("repeated magnet waves keep trail and spark storage bounded and field fades on expiry", () => {
  const fx = new CollectionEffects(new THREE.Scene());
  for (let round = 0; round < 50; round++) {
    for (let i = 0; i < 3; i++)
      fx.collect(mesh(), { magnetic: true }, () => {});
    for (let i = 0; i < 45; i++) fx.update(1 / 60, state);
    assert.ok(fx.flights.length <= 24);
    assert.ok(fx.flashes.length <= 128);
    assert.ok(fx.trailGeometry.drawRange.count <= fx.trailPoints.length / 3);
  }
  for (let i = 0; i < 180; i++) fx.update(1 / 60, { ...state, magnet: 0 });
  assert.equal(fx.root.visible, false);
  assert.equal(fx.flights.length, 0);
  assert.equal(fx.sparks.count, 0);
  fx.dispose();
});
