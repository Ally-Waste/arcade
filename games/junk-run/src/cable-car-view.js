// The cable cars as meshes: one instanced draw of the cable car ported from slop-sanfrancisco js/sf-transit.js (MIT,
// see NOTICE.md), each car tilted to the ground under its trucks.
import * as THREE from "three/webgpu";
import { Fn, attribute, color, float, mix, step } from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// The cable car, from slop-sanfrancisco js/sf-transit.js: an enclosed cabin in the middle, open ends with outward
// benches and corner posts under one long roof, running boards along the sides, the grip lever in the open ends.
// Maroon with cream panels; x across, y up from the rail, z along (front +z).
const CABLE_CAR = { length: 8.4, width: 2.45 };
const ROLE = { paintA: 0, paintB: 1, glass: 2, dark: 3, wood: 4 };

function railPart(w, h, d, x, y, z, role, rx = 0) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  if (rx) g.rotateX(rx);
  g.translate(x, y, z);
  g.setAttribute("role", new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(role), 1));
  g.deleteAttribute("uv");
  return g;
}

function buildCableCarGeometry() {
  const L = CABLE_CAR.length, W = CABLE_CAR.width;
  const parts = [
    railPart(W, 0.3, L, 0, 0.75, 0, ROLE.paintA), // deck and side sills
    railPart(W + 0.5, 0.06, L - 1.2, 0, 0.5, 0, ROLE.wood), // running boards
    railPart(W, 1.0, 3.6, 0, 1.4, 0, ROLE.paintB), // cabin: lower panels
    railPart(W + 0.02, 0.9, 3.4, 0, 2.35, 0, ROLE.glass), // cabin windows
    railPart(W, 0.22, 3.6, 0, 2.9, 0, ROLE.paintA), // cabin letterboard
    railPart(W + 0.2, 0.14, L + 0.2, 0, 3.08, 0, ROLE.paintB), // roof
    railPart(1.4, 0.24, L - 1.6, 0, 3.27, 0, ROLE.paintB), // clerestory
    railPart(W + 0.24, 0.1, L + 0.24, 0, 2.98, 0, ROLE.wood), // trim under the roof
  ];
  for (const sz of [-1, 1]) {
    const zEnd = sz * (L / 2 - 0.1), zMid = sz * 2.95;
    for (const sx of [-1, 1]) {
      parts.push(railPart(0.1, 2.2, 0.1, sx * (W / 2 - 0.08), 2.0, zEnd, ROLE.paintA)); // corner posts
      parts.push(railPart(0.1, 2.2, 0.1, sx * (W / 2 - 0.08), 2.0, sz * 1.85, ROLE.paintA));
      parts.push(railPart(0.45, 0.45, 2.0, sx * (W / 2 - 0.3), 1.12, zMid, ROLE.wood)); // outward benches
    }
    parts.push(railPart(W - 0.2, 0.75, 0.1, 0, 1.28, zEnd, ROLE.paintA)); // dash panel
    parts.push(railPart(0.06, 1.2, 0.06, 0.3, 1.5, sz * 2.0, ROLE.dark)); // grip lever
  }
  for (const z of [-L * 0.3, L * 0.3]) parts.push(railPart(W - 0.4, 0.5, 1.4, 0, 0.35, z, ROLE.dark)); // trucks
  return mergeGeometries(parts);
}

function createCableCarMaterial() {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.5, metalness: 0.2 });
  const role = attribute("role", "float");
  const is = (r) => step(r - 0.5, role).mul(step(role, r + 0.5));
  const glass = is(ROLE.glass);
  mat.colorNode = Fn(() => {
    let c = mix(color(0x7b1e2a), color(0xece2c6), is(ROLE.paintB));
    c = mix(c, color(0x1a2430), glass);
    c = mix(c, color(0x1c1e21), is(ROLE.dark));
    c = mix(c, color(0x6b4a2e), is(ROLE.wood));
    return c;
  })();
  mat.roughnessNode = mix(float(0.55), float(0.12), glass);
  return mat;
}


export function createCableCarView(scene, cableCars) {
  const mesh = new THREE.InstancedMesh(buildCableCarGeometry(), createCableCarMaterial(), Math.max(1, cableCars.cars.length));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  const dummy = new THREE.Object3D();
  const half = CABLE_CAR.length * 0.38;
  return {
    update(heightAt) {
      cableCars.cars.forEach((c, i) => {
        const fx = Math.sin(c.heading), fz = Math.cos(c.heading);
        const yf = heightAt(c.x + fx * half, c.z + fz * half);
        const yr = heightAt(c.x - fx * half, c.z - fz * half);
        dummy.position.set(c.x, (yf + yr) / 2, c.z);
        dummy.rotation.set(-Math.atan2(yf - yr, 2 * half), c.heading, 0, "YXZ");
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
