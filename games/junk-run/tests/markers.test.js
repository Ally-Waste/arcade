import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createMarkers } from "../src/markers.js";

test("the arrow points at the stop whichever way the truck faces", () => {
  const scene = new THREE.Scene();
  const markers = createMarkers(scene, { heightAt: () => 0 });
  const arrow = scene.children.find((m) => m.geometry?.type === "ExtrudeGeometry");
  for (const [tx, tz] of [[60, 0], [-60, 0], [0, 60], [0, -60], [40, -40]]) {
    for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 3]) {
      const truck = { x: 0, y: 0, z: 0, heading };
      markers.update({ target: { kind: "pickup", x: tx, z: tz }, progress: 0, inRing: "out", phase: "driving" }, truck, 0);
      arrow.updateMatrixWorld();
      // The tip is the only vertex on the arrow's centre line (x = 0 in the shape) away from its middle.
      const pos = arrow.geometry.attributes.position;
      let tip = null;
      for (let i = 0; i < pos.count; i++) {
        const local = new THREE.Vector3().fromBufferAttribute(pos, i);
        if (Math.abs(local.x) < 1e-6 && Math.hypot(local.y, local.z) > 1) tip = local.applyMatrix4(arrow.matrixWorld);
      }
      const toward = Math.hypot(tx, tz);
      const dx = tip.x - arrow.position.x;
      const dz = tip.z - arrow.position.z;
      const cos = (dx * tx + dz * tz) / (Math.hypot(dx, dz) * toward);
      assert.ok(cos > 0.95, `stop at ${tx},${tz}, heading ${heading.toFixed(2)}: tip is off by ${Math.acos(cos)} rad`);
    }
  }
});
