// What a hit looks like, scaled by how hard it was: sparks and paint chips thrown off the contact point (two pooled
// instanced draws), a warm flash at the edges of the screen, and the strength of the camera shake and the body's
// jolt, which the chase camera and the truck pose read. Never words: a hit costs speed and the multiplier, and the
// game does not scold.
import * as THREE from "three";

const SPARKS = 160;
const CHIPS = 48;
const GRAVITY = 9.8;
const MIN = 0.6; // m/s: softer touches show nothing
const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function createImpactFx(scene, root) {
  const spark = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 0.32), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.7, 0.45) }), SPARKS);
  const chip = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.03, 0.09), new THREE.MeshStandardMaterial({ color: "#5f9a2e", roughness: 0.6 }), CHIPS);
  for (const m of [spark, chip]) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.count = 0;
    scene.add(m);
  }
  chip.castShadow = true;
  const pool = (n) => Array.from({ length: n }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 }));
  const sparks = pool(SPARKS);
  const chips = pool(CHIPS);
  let nextSpark = 0;
  let nextChip = 0;

  const flash = document.createElement("div");
  flash.className = "hit-flash";
  root.append(flash);
  let flashLevel = 0;
  let shake = 0;
  let cool = 0; // s before another hit gets the full show; a scrape along a wall trickles sparks meanwhile
  let lastSpeed = 0;

  const dummy = new THREE.Object3D();
  const rand = (a, b) => a + Math.random() * (b - a);

  return {
    // The camera shake and body jolt left, 0..1, decaying.
    get shake() {
      return shake;
    },
    // hit: { x, z, nx, nz, speed } from the truck; y: the height of the contact.
    hit(hit, y) {
      if (!hit || hit.speed < MIN) return;
      const scrape = cool > 0 && hit.speed <= lastSpeed * 1.3;
      if (!scrape) {
        cool = 0.25;
        lastSpeed = hit.speed;
      }
      const k = scrape ? 0 : Math.min(1, (hit.speed - MIN) / 9);
      if (!scrape) {
        shake = Math.max(shake, 0.25 + 0.75 * k);
        flashLevel = Math.max(flashLevel, (reduced ? 0.25 : 0.55) * k);
      }
      // Sparks spray off the surface, away from it and along it.
      const tx = -hit.nz, tz = hit.nx;
      for (let i = 0, n = scrape ? 1 : Math.round(6 + 50 * k); i < n; i++) {
        const p = sparks[nextSpark];
        nextSpark = (nextSpark + 1) % SPARKS;
        const out = rand(0.5, 1) * (3 + 7 * k), along = rand(-1, 1) * (3 + 6 * k);
        Object.assign(p, { life: rand(0.25, 0.6), x: hit.x, y: y + rand(0.3, 1.6), z: hit.z, vx: hit.nx * out + tx * along, vy: rand(1, 4 + 4 * k), vz: hit.nz * out + tz * along });
      }
      if (scrape || hit.speed < 3) return;
      for (let i = 0, n = Math.round(4 + 16 * k); i < n; i++) {
        const p = chips[nextChip];
        nextChip = (nextChip + 1) % CHIPS;
        Object.assign(p, { life: rand(0.8, 1.6), x: hit.x, y: y + rand(0.5, 1.8), z: hit.z, vx: hit.nx * rand(1, 4) + tx * rand(-3, 3), vy: rand(2, 5), vz: hit.nz * rand(1, 4) + tz * rand(-3, 3), spin: rand(-14, 14) });
      }
    },
    update(dt, groundAt) {
      shake = Math.max(0, shake - dt * 2.4);
      cool -= dt;
      flashLevel = Math.max(0, flashLevel - dt * 3);
      flash.style.opacity = flashLevel.toFixed(3);
      let n = 0;
      for (const p of sparks) {
        if (p.life <= 0) continue;
        p.life -= dt;
        p.vy -= GRAVITY * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        dummy.position.set(p.x, p.y, p.z);
        dummy.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
        dummy.scale.setScalar(Math.min(1, p.life * 4));
        dummy.updateMatrix();
        spark.setMatrixAt(n++, dummy.matrix);
      }
      spark.count = n;
      n = 0;
      for (const p of chips) {
        if (p.life <= 0) continue;
        p.life -= dt;
        p.vy -= GRAVITY * dt;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.y = Math.max(groundAt(p.x, p.z) + 0.02, p.y + p.vy * dt);
        if (p.y <= groundAt(p.x, p.z) + 0.03) {
          p.vx *= 0.8;
          p.vz *= 0.8;
          p.vy = Math.abs(p.vy) * 0.25;
          p.spin *= 0.6;
        }
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.life * p.spin, p.life * p.spin * 0.7, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        chip.setMatrixAt(n++, dummy.matrix);
      }
      chip.count = n;
      spark.instanceMatrix.needsUpdate = true;
      chip.instanceMatrix.needsUpdate = true;
    },
  };
}
