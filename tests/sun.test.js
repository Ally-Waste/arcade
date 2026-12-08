import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { SUN_RIG, SUN_RIGS, SHADOW_TIERS, fitSunShadow } from "../src/game/sun.js";
import { LANES, PLAYER_Z } from "../src/game/model.js";

function fitted(rig, tier, maxTextureSize) {
  const light = new THREE.DirectionalLight();
  fitSunShadow(light, rig, tier, maxTextureSize);
  light.updateMatrixWorld();
  light.target.updateMatrixWorld();
  light.shadow.updateMatrices(light);
  return light;
}
// The world point where the sun drops the shadow of `point` onto the ground.
function groundShadow(rig, point) {
  const toward = new THREE.Vector3(...rig.toward).normalize();
  return point.clone().addScaledVector(toward, -point.y / toward.y);
}
function inBox(light, point) {
  const camera = light.shadow.camera,
    p = point.clone().applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
  return [p.x, p.y, p.z].every((v) => v >= -1 && v <= 1);
}

for (const [rigName, rig] of Object.entries(SUN_RIGS))
  for (const [tierName, tier] of Object.entries(SHADOW_TIERS))
    test(`${rigName} sun on ${tierName} shadows its ground, the valet and tall casters`, () => {
      const light = fitted(rig, tier);
      for (const x of tier.x)
        for (const z of tier.z)
          assert.ok(inBox(light, new THREE.Vector3(x, 0, z)), `ground corner ${x}, ${z}`);
      for (const lane of LANES) {
        // The title pose scales the valet up and steps him toward the camera.
        const head = new THREE.Vector3(lane, 2.4, PLAYER_Z + 0.6);
        assert.ok(inBox(light, head), `valet in lane ${lane} casts`);
        assert.ok(inBox(light, groundShadow(rig, head)), `valet's shadow in lane ${lane} lands in the box`);
      }
      const toward = new THREE.Vector3(...rig.toward).normalize(),
        tallCaster = toward.multiplyScalar(20 / toward.y);
      assert.ok(inBox(light, tallCaster), "a 20 m caster shading the walkway is not clipped");
      const { x: w, y: h } = light.shadow.mapSize;
      assert.ok(w * h <= tier.texels * 1.01, "map stays inside the tier's texel count");
      const texelX = (light.shadow.camera.right - light.shadow.camera.left) / w,
        texelY = (light.shadow.camera.top - light.shadow.camera.bottom) / h;
      assert.ok(Math.abs(texelX / texelY - 1) < 0.02, "texels are square");
    });

test("the map never exceeds the GPU's texture size", () => {
  const { x, y } = fitted(SUN_RIG, SHADOW_TIERS.high, 4096).shadow.mapSize;
  assert.ok(Math.max(x, y) <= 4096);
});

test("the default sun drops the valet's shadow ahead and to his left", () => {
  const head = new THREE.Vector3(0, 1.8, PLAYER_Z),
    shadow = groundShadow(SUN_RIG, head);
  assert.ok(shadow.z < PLAYER_Z - 1, "ahead of him, where the player is looking");
  assert.ok(shadow.x < -0.5, "to his left");
});
