// The next stop: a ring on the street that fills while the crew loads and pulses to be seen, and a thin beacon above
// the rooftops that fades as the truck arrives. The course's barriers and chevrons show the way there; nothing
// floats over the cab.
import * as THREE from "three/webgpu";
import { float, positionLocal, smoothstep, uniform } from "three/tsl";
import { RULES } from "./run.js";

const COLOURS = { pickup: "#8ed53f", transfer: "#f2a23a" };
const SEGMENTS = 72;
const BEACON_H = 150; // m

export function createMarkers(scene, world) {
  const ringGeometry = new THREE.BufferGeometry();
  ringGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array((SEGMENTS + 1) * 2 * 3), 3));
  const index = [];
  for (let i = 0; i < SEGMENTS; i++) index.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
  ringGeometry.setIndex(index);
  const up = (n) => new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3);
  ringGeometry.setAttribute("normal", up((SEGMENTS + 1) * 2));
  const ringMaterial = new THREE.MeshBasicMaterial({ color: COLOURS.pickup, side: THREE.DoubleSide, fog: false });
  const ring = new THREE.Mesh(ringGeometry, ringMaterial);
  // The pulse: a copy of the ring that grows and fades every 1.2 s.
  const pulseMaterial = new THREE.MeshBasicMaterial({ color: COLOURS.pickup, side: THREE.DoubleSide, fog: false, transparent: true, depthWrite: false });
  const pulse = new THREE.Mesh(ringGeometry, pulseMaterial);

  const discGeometry = new THREE.BufferGeometry();
  discGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array((SEGMENTS + 2) * 3), 3));
  const fan = [];
  for (let i = 0; i < SEGMENTS; i++) fan.push(0, i + 2, i + 1);
  discGeometry.setIndex(fan);
  discGeometry.setAttribute("normal", up(SEGMENTS + 2));
  const discMaterial = new THREE.MeshBasicMaterial({ color: COLOURS.pickup, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false });
  const disc = new THREE.Mesh(discGeometry, discMaterial);

  // The beacon: a thin additive column, clear at its foot, brightest 20 m up and gone by 150 m.
  const beaconLevel = uniform(1);
  const beaconMaterial = new THREE.MeshBasicNodeMaterial({ color: COLOURS.pickup, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
  const h = positionLocal.y;
  beaconMaterial.opacityNode = smoothstep(float(0), float(20), h).mul(float(1).sub(smoothstep(float(20), float(BEACON_H), h))).mul(0.45).mul(beaconLevel);
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, BEACON_H, 16, 1, true).translate(0, BEACON_H / 2, 0), beaconMaterial);
  beacon.frustumCulled = false;

  scene.add(ring, pulse, disc, beacon);
  let placed = null;

  function place(stop) {
    const pos = ringGeometry.attributes.position;
    const r = RULES.ring;
    // A pickup's ring stops at the curb rather than climbing it.
    const curb = stop.kind === "pickup" && stop.curb ? stop : null;
    const clip = (x, z) => {
      if (!curb) return [x, z];
      const o = (x - curb.curb.x) * curb.out.x + (z - curb.curb.z) * curb.out.z + 0.15;
      return o > 0 ? [x - curb.out.x * o, z - curb.out.z * o] : [x, z];
    };
    for (let i = 0; i <= SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2;
      for (const [k, rad] of [[0, r - 0.6], [1, r]]) {
        const [x, z] = clip(stop.x + Math.cos(a) * rad, stop.z + Math.sin(a) * rad);
        pos.setXYZ(2 * i + k, x, world.heightAt(x, z) + 0.12, z);
      }
    }
    pos.needsUpdate = true;
    ringGeometry.computeBoundingSphere();
    const dpos = discGeometry.attributes.position;
    dpos.setXYZ(0, stop.x, world.heightAt(stop.x, stop.z) + 0.1, stop.z);
    for (let i = 0; i <= SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2;
      const [x, z] = clip(stop.x + Math.cos(a) * (r - 0.6), stop.z + Math.sin(a) * (r - 0.6));
      dpos.setXYZ(i + 1, x, world.heightAt(x, z) + 0.1, z);
    }
    dpos.needsUpdate = true;
    discGeometry.computeBoundingSphere();
    beacon.position.set(stop.x, world.heightAt(stop.x, stop.z), stop.z);
    for (const m of [ringMaterial, discMaterial, beaconMaterial, pulseMaterial]) m.color.set(COLOURS[stop.kind]);
    placed = stop;
  }

  return {
    update(run, truck, time) {
      if (placed !== run.target) place(run.target);
      const d = Math.hypot(run.target.x - truck.x, run.target.z - truck.z);
      discMaterial.opacity = 0.26 + 0.55 * run.progress + (run.inRing === "out" ? 0 : 0.08);
      beaconLevel.value = 0.05 + 0.95 * Math.min(1, Math.max(0, (d - 30) / 30));
      const p = (time % 1.2) / 1.2;
      pulse.scale.set(1 + 0.15 * p, 1, 1 + 0.15 * p);
      pulse.position.set(run.target.x * -0.15 * p, 0.02, run.target.z * -0.15 * p);
      pulseMaterial.opacity = 0.6 * (1 - p);
      pulse.visible = run.progress === 0;
    },
  };
}
