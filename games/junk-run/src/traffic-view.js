// The traffic as meshes: one instanced draw per body type (the ported lofted cars, the Muni bus, the cable car) and
// one per side for the spinning wheels. Each frame writes the live vehicles the camera may see, tilted to the ground
// under their axles, with per-instance paint and the brake lamps the car material reads.
import * as THREE from "three/webgpu";
import { gpu } from "./gpu.js";
import {
  BODY_SPECS,
  BUS_SPEC,
  CABLE_CAR,
  buildBusSignGeometry,
  buildBusWheelGeo,
  buildCableCarGeometry,
  buildCarGeometry,
  buildLoftedBusBodyGeometry,
  buildSteerableWheelGeo,
  createBusWheelMaterial,
  createCableCarMaterial,
  createLoftedBusMaterial,
  createLoftedCarMaterial,
} from "./sf/vehicle-models.js";

// San Francisco's mix, after the source: white, black, silver and grey sedans with a few colours, white vans,
// dark SUVs, and the white robotaxi.
const PAINT = {
  sedan: [0xe9ecef, 0x1c2026, 0xcfd6de, 0x52575e, 0x1d3b6c, 0x8a8f96, 0x6e1f24],
  suv: [0x16191e, 0xf0f3f7, 0x3a434d, 0x28382e, 0xbec6cf],
  van: [0xf2f3f4, 0xf2f3f4, 0xd8dcdf, 0x2b4a6e],
  robotaxi: [0xf1f3f5],
};
const CAR_KINDS = Object.keys(PAINT);
const REACH = { high: 420, low: 260 }; // m: past this a vehicle is fog

function busSignTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#0c0f14";
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = "#c22d22";
  ctx.fillRect(6, 8, 62, 48);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 28px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("14", 37, 33);
  ctx.fillStyle = "#ffb43a";
  ctx.font = "800 24px monospace";
  ctx.textAlign = "left";
  ctx.fillText("MISSION", 80, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTrafficView(scene, traffic) {
  const counts = {};
  for (const v of traffic.vehicles) counts[v.kind] = (counts[v.kind] ?? 0) + 1;
  const meshes = [];
  const instanced = (geometry, material, n, attrs = {}) => {
    for (const [name, size] of Object.entries(attrs)) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(n * size), size));
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, n));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
    meshes.push(mesh);
    return mesh;
  };
  const cars = Object.fromEntries(
    CAR_KINDS.filter((k) => counts[k]).map((k) => [k, instanced(buildCarGeometry(BODY_SPECS[k], false), createLoftedCarMaterial(BODY_SPECS[k]), counts[k], { paintColor: 3, carState: 4 })]),
  );
  const carCount = CAR_KINDS.reduce((n, k) => n + (counts[k] ?? 0), 0);
  const wheelMat = createLoftedCarMaterial(BODY_SPECS.sedan, 0x1b1e21);
  const carWheels = [-1, 1].map((side) => instanced(buildSteerableWheelGeo(BODY_SPECS.sedan, side), wheelMat, carCount * 2));
  const nBus = counts.bus ?? 0;
  const bus = instanced(buildLoftedBusBodyGeometry(), createLoftedBusMaterial(), nBus, { busState: 4 });
  const busSign = instanced(buildBusSignGeometry(), new THREE.MeshBasicMaterial({ map: busSignTexture() }), nBus);
  busSign.castShadow = false;
  const busWheelMat = createBusWheelMaterial();
  const busWheels = [-1, 1].map((side) => instanced(buildBusWheelGeo(side), busWheelMat, nBus * 2));
  const cable = instanced(buildCableCarGeometry(), createCableCarMaterial(), counts.cable ?? 0);

  // Each vehicle's paint, picked once from its kind's palette.
  const colour = new THREE.Color();
  const paintOf = new Map();
  for (const v of traffic.vehicles) {
    const list = PAINT[v.kind];
    if (list) paintOf.set(v.id, colour.setHex(list[v.paint % list.length]).toArray([]));
  }

  const dummy = new THREE.Object3D();
  const spin = new Map();
  const seen = new THREE.Frustum();
  const m4 = new THREE.Matrix4();
  const sphere = new THREE.Sphere();

  function poseOf(v, heightAt, half) {
    const h = v.heading + v.yaw;
    const fx = Math.sin(h), fz = Math.cos(h);
    const x = v.x + v.offX, z = v.z + v.offZ;
    const yf = heightAt(x + fx * half, z + fz * half);
    const yr = heightAt(x - fx * half, z - fz * half);
    dummy.position.set(x, (yf + yr) / 2, z);
    dummy.rotation.set(-Math.atan2(yf - yr, 2 * half), h, 0, "YXZ");
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    return { h, fx, fz, x, z, yf, yr };
  }

  function wheels(v, p, i, spec, pair, dt, base = 0.35) {
    const r = spec.wheelRadius;
    const turn = (spin.get(v.id) ?? 0) + (v.v * dt) / r;
    spin.set(v.id, turn % (Math.PI * 2));
    const scale = r / base;
    const cos = Math.cos(p.h), sin = Math.sin(p.h);
    for (const [k, side] of [[0, -1], [1, 1]]) {
      for (let w = 0; w < 2; w++) {
        const wz = w === 0 ? spec.wheelZ : -spec.wheelZ;
        const y = (w === 0 ? p.yf : p.yr) + r;
        dummy.position.set(p.x + side * spec.wheelX * cos + wz * sin, y, p.z - side * spec.wheelX * sin + wz * cos);
        dummy.rotation.set(turn + w * 0.55, p.h, 0, "YXZ");
        dummy.scale.set(scale, scale, scale);
        dummy.updateMatrix();
        pair[k].setMatrixAt(i * 2 + w, dummy.matrix);
      }
    }
  }

  return {
    meshes,
    update(camera, heightAt, dt) {
      m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      seen.setFromProjectionMatrix(m4);
      const reach = REACH[gpu.tier] ?? REACH.high;
      for (const m of meshes) m.count = 0;
      let wheelSlot = 0;
      let busSlot = 0;
      for (const v of traffic.vehicles) {
        if (!v.live) continue;
        const d = Math.hypot(v.x - camera.position.x, v.z - camera.position.z);
        sphere.center.set(v.x, v.y + 1.5, v.z);
        sphere.radius = v.half + 2;
        // Out of the view but near enough to throw a shadow into it still draws.
        if (d > reach || (d > 40 && !seen.intersectsSphere(sphere))) continue;
        if (v.kind === "cable") {
          poseOf(v, heightAt, CABLE_CAR.length * 0.38);
          cable.setMatrixAt(cable.count++, dummy.matrix);
          continue;
        }
        if (v.kind === "bus") {
          const p = poseOf(v, heightAt, BUS_SPEC.wheelZ);
          const slot = busSlot++;
          bus.setMatrixAt(slot, dummy.matrix);
          busSign.setMatrixAt(slot, dummy.matrix);
          bus.geometry.attributes.busState.array[slot * 4] = v.brake;
          wheels(v, p, slot, BUS_SPEC, busWheels, dt, BUS_SPEC.wheelRadius);
          bus.count = busSign.count = busSlot;
          busWheels[0].count = busWheels[1].count = busSlot * 2;
          continue;
        }
        const mesh = cars[v.kind];
        const spec = BODY_SPECS[v.kind];
        const p = poseOf(v, heightAt, spec.wheelZ);
        const slot = mesh.count++;
        mesh.setMatrixAt(slot, dummy.matrix);
        mesh.geometry.attributes.paintColor.array.set(paintOf.get(v.id), slot * 3);
        mesh.geometry.attributes.carState.array[slot * 4] = v.brake;
        wheels(v, p, wheelSlot++, spec, carWheels, dt);
      }
      carWheels[0].count = carWheels[1].count = wheelSlot * 2;
      for (const m of meshes) {
        m.instanceMatrix.needsUpdate = true;
        for (const name of ["paintColor", "carState", "busState"]) if (m.geometry.attributes[name]) m.geometry.attributes[name].needsUpdate = true;
      }
    },
  };
}
