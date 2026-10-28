// Late-afternoon light: a low warm sun from the west-northwest, image-based sky light from the same sky the
// player sees, peach haze, and a sky dome with the marine layer banked on the western horizon. The sun's shadow box
// rides ahead of the camera, larger and finer on the high tier.
import * as THREE from "three/webgpu";
import { gpu } from "./gpu.js";
import { FILL, FOG, SKY, SUN } from "./look.js";

const SHADOWS = {
  high: { half: 150, ahead: 95, map: 4096 },
  low: { half: 95, ahead: 55, map: 2048 },
};
const SUN_DISTANCE = 800;
const SKY_RADIUS = 1800;

export function createLighting(scene) {
  scene.fog = new THREE.Fog(FOG.colour, FOG.near, FOG.far);
  const toward = new THREE.Vector3(...SUN.toward);
  scene.environment = environment(toward);
  scene.environmentIntensity = FILL.environment;
  scene.add(new THREE.HemisphereLight(FILL.sky, FILL.ground, FILL.intensity));
  const sun = new THREE.DirectionalLight(SUN.colour, SUN.intensity);
  sun.castShadow = true;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  let shadow;
  const fit = () => {
    shadow = SHADOWS[gpu.tier];
    sun.shadow.mapSize.set(shadow.map, shadow.map);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    Object.assign(sun.shadow.camera, { left: -shadow.half, right: shadow.half, top: shadow.half, bottom: -shadow.half, near: 1, far: SUN_DISTANCE * 2 });
    sun.shadow.camera.updateProjectionMatrix();
  };
  fit();
  gpu.onTier(fit);

  // The shadow camera's axes, for snapping its centre to whole texels so shadows do not crawl as it moves.
  const back = toward.clone().negate();
  const right = new THREE.Vector3().crossVectors(back, new THREE.Vector3(0, 1, 0)).normalize();
  const up = new THREE.Vector3().crossVectors(right, back);
  const centre = new THREE.Vector3();
  const forward = new THREE.Vector3();

  const sky = skyDome(toward, SKY_RADIUS);
  const disc = sunDisc();
  scene.add(sky, disc);

  return {
    update(camera, groundAt) {
      camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();
      centre.copy(camera.position).addScaledVector(forward, shadow.ahead);
      centre.y = groundAt(centre.x, centre.z);
      const texel = (shadow.half * 2) / shadow.map;
      const r = centre.dot(right);
      const u = centre.dot(up);
      centre.addScaledVector(right, Math.round(r / texel) * texel - r).addScaledVector(up, Math.round(u / texel) * texel - u);
      sun.target.position.copy(centre);
      sun.position.copy(centre).addScaledVector(toward, SUN_DISTANCE);
      sky.position.copy(camera.position);
      disc.position.copy(camera.position).addScaledVector(toward, SKY_RADIUS * 0.9);
    },
  };
}

// Vertex colours on a dense sphere: haze at the horizon matching the fog, blue overhead, a warm glow around the
// sun, and a lumpy bank of marine layer low in the west.
const SKY_COLOURS = [FOG.colour, SKY.horizon, SKY.mid, SKY.zenith, SKY.glow, SKY.bank].map((c) => new THREE.Color(c));
function skyColour(dir, toward, c) {
  const [fog, horizon, mid, zenith, glow, bank] = SKY_COLOURS;
  const e = dir.y;
  if (e < 0.02) c.copy(fog).lerp(horizon, Math.max(0, e / 0.02));
  else if (e < 0.25) c.copy(horizon).lerp(mid, (e - 0.02) / 0.23);
  else c.copy(mid).lerp(zenith, Math.min(1, (e - 0.25) / 0.6));
  const az = Math.atan2(dir.z, dir.x);
  const west = Math.max(0, -dir.x / (Math.hypot(dir.x, dir.z) || 1));
  const crest = 0.045 + 0.03 * Math.sin(az * 9) + 0.018 * Math.sin(az * 23 + 1) + 0.012 * Math.sin(az * 41);
  const inBank = Math.pow(west, 1.5) * (1 - THREE.MathUtils.smoothstep(e, crest * 0.6, crest + 0.03));
  c.lerp(bank, inBank * 0.85);
  const sun = Math.max(0, dir.dot(toward));
  return c.lerp(glow, Math.pow(sun, 5) * 0.55 + Math.pow(sun, 40) * 0.35);
}

function skyDome(toward, radius) {
  const geometry = new THREE.SphereGeometry(radius, 96, 48);
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  const dir = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) skyColour(dir.fromBufferAttribute(pos, i).normalize(), toward, c).toArray(colors, i * 3);
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const sky = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  sky.frustumCulled = false;
  return sky;
}

function sunDisc() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,250,232,1)");
  g.addColorStop(0.12, "rgba(255,240,205,1)");
  g.addColorStop(0.2, "rgba(255,214,150,0.45)");
  g.addColorStop(1, "rgba(255,200,140,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, fog: false, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true }));
  sprite.scale.setScalar(260);
  sprite.renderOrder = -0.5;
  sprite.frustumCulled = false;
  return sprite;
}

// The same sky as an equirectangular image, with a warm city floor below the horizon, prefiltered for image-based
// light and reflections.
function environment(toward) {
  const W = 256;
  const H = 128;
  const data = new Float32Array(W * H * 4);
  const c = new THREE.Color();
  const floor = new THREE.Color(FILL.floor);
  const dir = new THREE.Vector3();
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const phi = ((i + 0.5) / W) * Math.PI * 2;
      const theta = ((j + 0.5) / H) * Math.PI;
      dir.set(-Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta));
      skyColour(dir, toward, c);
      if (dir.y < -0.02) c.lerp(floor, Math.min(1, (-dir.y - 0.02) * 6));
      const k = ((H - 1 - j) * W + i) * 4;
      data[k] = c.r;
      data[k + 1] = c.g;
      data[k + 2] = c.b;
      data[k + 3] = 1;
    }
  const texture = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(gpu.renderer);
  const target = pmrem.fromEquirectangular(texture);
  pmrem.dispose();
  texture.dispose();
  return target.texture;
}
