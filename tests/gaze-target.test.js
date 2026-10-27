import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { CURSOR_GAZE, cursorGaze, cursorPoint, cursorWeight } from "../src/game/gaze-target.js";

const near = (actual, expected, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

// The desktop title camera and the squirrel's title spot.
function titleCamera() {
  const camera = new THREE.PerspectiveCamera(53, 1440 / 900, 0.15, 170);
  camera.position.set(-2.25, 3.3, 9.7);
  camera.lookAt(-1.9, 1.65, -15);
  camera.updateMatrixWorld();
  return camera;
}
const character = new THREE.Vector3(0, 0, 0.6);
const eyes = new THREE.Vector3(0, 1.9, 0.75);
const ndcOf = (point, camera) => {
  const p = point.clone().project(camera);
  return new THREE.Vector2(p.x, p.y);
};

test("a cursor over the eyes holds eye contact, on the plane reach metres out", () => {
  const camera = titleCamera();
  const point = cursorPoint(camera, ndcOf(eyes, camera), character, new THREE.Vector3());
  const toCamera = camera.position.clone().sub(eyes).normalize();
  const toPoint = point.clone().sub(eyes).normalize();
  near(toPoint.dot(toCamera), 1);
  const facing = camera.position.clone().sub(character).setY(0).normalize();
  near(point.clone().sub(character).dot(facing), CURSOR_GAZE.reach);
});

test("the gaze point follows the cursor across and up the screen", () => {
  const camera = titleCamera();
  const at = (x, y) => cursorPoint(camera, new THREE.Vector2(x, y), character, new THREE.Vector3());
  const centre = ndcOf(eyes, camera);
  const right = at(centre.x + 0.3, centre.y),
    left = at(centre.x - 0.3, centre.y),
    up = at(centre.x, centre.y + 0.3),
    down = at(centre.x, centre.y - 0.3);
  const side = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  assert.ok(right.clone().sub(eyes).dot(side) > 0.5);
  assert.ok(left.clone().sub(eyes).dot(side) < -0.5);
  assert.ok(up.y > eyes.y + 0.5);
  assert.ok(down.y < eyes.y - 0.5);
});

test("the target eases between camera and cursor over 0.6 s", () => {
  let weight = 0;
  for (let i = 0; i < 18; i++) weight = cursorWeight(weight, 1 / 60, true);
  near(weight, 0.5);
  for (let i = 0; i < 18; i++) weight = cursorWeight(weight, 1 / 60, true);
  near(weight, 1);
  weight = cursorWeight(weight, 1, true);
  assert.equal(weight, 1);
  for (let i = 0; i < 36; i++) weight = cursorWeight(weight, 1 / 60, false);
  near(weight, 0);
  assert.equal(cursorWeight(0, 1, false), 0);
});

function fakeStage() {
  const stage = new EventTarget();
  stage.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1440, height: 900 });
  stage.move = (clientX, clientY, pointerType = "mouse") =>
    stage.dispatchEvent(Object.assign(new Event("pointermove"), { clientX, clientY, pointerType }));
  stage.leave = () => stage.dispatchEvent(new Event("pointerleave"));
  return stage;
}
function withPointer(fine, fn) {
  const saved = globalThis.matchMedia;
  globalThis.matchMedia = () => ({ matches: fine });
  try {
    fn();
  } finally {
    globalThis.matchMedia = saved;
  }
}
const run = (gaze, camera, seconds) => {
  let target;
  for (let t = 0; t < seconds - 1e-9; t += 1 / 60) target = gaze.target(1 / 60, camera, character);
  return target;
};

test("a touch-first screen keeps the camera target", () =>
  withPointer(false, () => assert.equal(cursorGaze(fakeStage()), null)));

test("the target follows a moving mouse, then returns to the camera when it leaves or rests", () =>
  withPointer(true, () => {
    const camera = titleCamera(),
      stage = fakeStage(),
      gaze = cursorGaze(stage);
    const atCamera = (target) => target.distanceTo(camera.position) < 1e-6;
    assert.ok(atCamera(run(gaze, camera, 1)), "no cursor yet");

    stage.move(1300, 120);
    const followed = run(gaze, camera, 1).clone();
    assert.ok(followed.distanceTo(camera.position) > 3, "follows the cursor");

    stage.leave();
    assert.ok(!atCamera(run(gaze, camera, 0.3)), "still easing back");
    assert.ok(atCamera(run(gaze, camera, 0.3)), "back on the camera 0.6 s after leaving");

    stage.move(1300, 120);
    assert.ok(!atCamera(run(gaze, camera, 3.9)), "a resting cursor holds for 4 s");
    assert.ok(atCamera(run(gaze, camera, 0.75)), "then the gaze returns to the camera");

    stage.move(100, 800, "touch");
    assert.ok(atCamera(run(gaze, camera, 1)), "a touch never steers the gaze");
  }));
