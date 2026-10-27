import * as THREE from "three";

// One light rig per sun position. `toward` points from the scene to the sun.
// The rim light sits low across the valet from the sun so he keeps an edge
// against the background. `disc` is where the sky draws the sun, or null when
// the sun is behind the camera. With the sun behind, it is the key on the
// valet's visible side, so the softbox, sky fill and environment drop until
// the sun outweighs them and shadows read.
export const SUN_RIGS = {
  behind: {
    toward: [16, 26, 40],
    color: "#ffd29a",
    intensity: 4.2,
    fill: 0.45,
    environment: 0.3,
    softbox: 0.6,
    rim: { position: [-8, 2.5, -16], intensity: 1.5 },
    disc: null,
  },
  ahead: {
    toward: [-17, 24, -8],
    color: "#ffda9f",
    intensity: 3.7,
    fill: 1,
    environment: 0.45,
    softbox: 3.5,
    rim: { position: [8, 10, 7], intensity: 1.2 },
    disc: [-25, 24, -115],
  },
};
export const SUN_RIG = SUN_RIGS.behind;

// The nearest ground any camera sees, behind the title-screen pose.
export const NEAREST_GROUND_Z = 8;
// The ground each tier shadows, out to where fog hides the far edge, and the
// shadow-map texel count it may spend.
export const SHADOW_TIERS = {
  high: { x: [-12, 16], z: [-100, NEAREST_GROUND_Z], texels: 4096 * 4096 },
  auto: { x: [-12, 16], z: [-100, NEAREST_GROUND_Z], texels: 2048 * 2048 },
  low: { x: [-10, 10], z: [-48, NEAREST_GROUND_Z], texels: 1024 * 1024 },
};
// How far along z the sun moves the shadow of a point this high: negative
// is forward, along the run, when the sun is behind the camera.
export const shadowShiftZ = (rig, height) =>
  (-height * rig.toward[2]) / rig.toward[1];
const CASTER_HEIGHT = 21;

// Places the sun and sizes its shadow box to cover the tier's ground plus
// anything up to CASTER_HEIGHT that shades it. The shadow camera's up is the
// run direction, so the box's long sides run parallel to the walkway and
// scenery never scrolls in through a side edge. The map takes the box's
// aspect so texels stay square.
export function fitSunShadow(light, rig, tier, maxTextureSize = 4096) {
  const toward = new THREE.Vector3(...rig.toward).normalize(),
    camera = light.shadow.camera;
  camera.up.set(0, 0, -1);
  camera.position.set(0, 0, 0);
  camera.lookAt(toward.clone().negate());
  camera.updateMatrixWorld();
  const toLight = camera.matrixWorld.clone().invert(),
    min = new THREE.Vector3(Infinity, Infinity, Infinity),
    max = new THREE.Vector3(-Infinity, -Infinity, -Infinity),
    p = new THREE.Vector3();
  for (const x of tier.x)
    for (const z of tier.z) {
      p.set(x, 0, z).applyMatrix4(toLight);
      min.min(p);
      max.max(p);
      max.z = Math.max(max.z, p.z + CASTER_HEIGHT / toward.y);
    }
  const margin = 1,
    halfX = (max.x - min.x) / 2 + margin / 2,
    halfY = (max.y - min.y) / 2 + margin / 2;
  light.position
    .set((min.x + max.x) / 2, (min.y + max.y) / 2, max.z + margin)
    .applyMatrix4(camera.matrixWorld);
  light.target.position.copy(light.position).sub(toward);
  Object.assign(camera, {
    left: -halfX,
    right: halfX,
    bottom: -halfY,
    top: halfY,
    near: margin / 2,
    far: max.z - min.z + 2 * margin,
  });
  camera.updateProjectionMatrix();
  let width = Math.sqrt((tier.texels * halfX) / halfY),
    height = tier.texels / width;
  const fit = Math.min(1, maxTextureSize / Math.max(width, height));
  width = Math.round(width * fit);
  height = Math.round(height * fit);
  if (light.shadow.mapSize.x !== width || light.shadow.mapSize.y !== height) {
    light.shadow.mapSize.set(width, height);
    light.shadow.map?.dispose();
    light.shadow.map = null;
  }
}
