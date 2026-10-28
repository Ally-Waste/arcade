import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createMarkers } from "../src/markers.js";

// A chase camera 13 m behind and 6 m above the truck, as chase-camera.js places it.
function setup(heading) {
  const scene = new THREE.Scene();
  const markers = createMarkers(scene, { heightAt: () => 0 });
  const truck = { x: 0, y: 0, z: 0, heading };
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 1000);
  camera.position.set(-Math.sin(heading) * 13, 6, -Math.cos(heading) * 13);
  camera.lookAt(Math.sin(heading) * 24, 1.6, Math.cos(heading) * 24);
  camera.updateMatrixWorld();
  return { markers, truck, camera };
}
const BEARINGS = Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2);
const HEADINGS = [0, Math.PI / 2, Math.PI, -Math.PI / 3];
const stopAt = (heading, bearing) => ({ kind: "pickup", x: Math.sin(heading + bearing) * 80, z: Math.cos(heading + bearing) * 80 });

function aim(markers, truck, camera, stop) {
  markers.update({ target: stop, progress: 0, inRing: "out", phase: "driving" }, truck, 0, camera);
  const arrow = markers.arrow;
  arrow.updateMatrixWorld(true);
  const centre = new THREE.Vector3().setFromMatrixPosition(arrow.matrixWorld);
  const tip = new THREE.Vector3(0, 1, 0).transformDirection(arrow.matrixWorld);
  const face = new THREE.Vector3(0, 0, 1).transformDirection(arrow.matrixWorld);
  return { centre, tip, face };
}

test("the arrow points at the stop whichever way the truck faces", () => {
  for (const heading of HEADINGS)
    for (const bearing of BEARINGS) {
      const { markers, truck, camera } = setup(heading);
      const stop = stopAt(heading, bearing);
      const { centre, tip } = aim(markers, truck, camera, stop);
      const want = new THREE.Vector3(stop.x - centre.x, 0, stop.z - centre.z).normalize();
      const flat = new THREE.Vector3(tip.x, 0, tip.z).normalize();
      assert.ok(flat.dot(want) > 0.95, `heading ${heading.toFixed(2)}, bearing ${bearing.toFixed(2)}: the tip is ${Math.acos(flat.dot(want)).toFixed(2)} rad off`);
    }
});

test("the arrow shows its face to the chase camera at every bearing, never an edge", () => {
  for (const heading of HEADINGS)
    for (const bearing of BEARINGS) {
      const { markers, truck, camera } = setup(heading);
      const { centre, face } = aim(markers, truck, camera, stopAt(heading, bearing));
      const toCamera = camera.position.clone().sub(centre).normalize();
      assert.ok(Math.abs(face.dot(toCamera)) > 0.5, `bearing ${bearing.toFixed(2)}: the face is ${Math.acos(Math.abs(face.dot(toCamera))).toFixed(2)} rad from the camera`);
    }
});

test("on screen, a stop to the left points left and a stop to the right points right", () => {
  const { markers, truck, camera } = setup(0);
  for (const [bearing, side] of [[Math.PI / 2, -1], [-Math.PI / 2, 1]]) {
    const { centre, tip } = aim(markers, truck, camera, stopAt(0, bearing));
    const a = centre.clone().project(camera);
    const b = centre.clone().add(tip).project(camera);
    assert.ok(Math.sign(b.x - a.x) === side && Math.abs(b.x - a.x) > Math.abs(b.y - a.y), `bearing ${bearing.toFixed(2)}: screen ${(b.x - a.x).toFixed(3)}, ${(b.y - a.y).toFixed(3)}`);
  }
});

test("the arrow is more saturated than the ring and the truck's green (truck-model.js COLOURS.box)", () => {
  const { markers } = setup(0);
  const sat = (c) => {
    const s = new THREE.Color(c).convertLinearToSRGB();
    const max = Math.max(s.r, s.g, s.b), min = Math.min(s.r, s.g, s.b);
    return (max - min) / max;
  };
  const arrow = sat(markers.arrow.material.color);
  assert.ok(arrow > sat("#8ed53f") && arrow > sat("#5f9a2e"), `arrow saturation ${arrow.toFixed(2)}`);
});
