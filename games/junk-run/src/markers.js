// The assigned stop and the way to it: a green ring on the street that fills while the crew loads, a beacon above
// the rooftops, and an arrow over the truck that points at the stop. No route line.
import * as THREE from "three";
import { RULES } from "./run.js";

const COLOURS = { pickup: "#8ed53f", transfer: "#f2a23a" };
const SEGMENTS = 72;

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

  const discGeometry = new THREE.BufferGeometry();
  discGeometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array((SEGMENTS + 2) * 3), 3));
  const fan = [];
  for (let i = 0; i < SEGMENTS; i++) fan.push(0, i + 2, i + 1);
  discGeometry.setIndex(fan);
  discGeometry.setAttribute("normal", up(SEGMENTS + 2));
  const discMaterial = new THREE.MeshBasicMaterial({ color: COLOURS.pickup, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
  const disc = new THREE.Mesh(discGeometry, discMaterial);

  const beaconMaterial = new THREE.MeshBasicMaterial({
    color: COLOURS.pickup,
    transparent: true,
    opacity: 0.5,
    fog: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beacon = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 400, 20, 1, true), beaconMaterial);

  const shape = new THREE.Shape();
  shape.moveTo(0, 1.6);
  shape.lineTo(1.25, 0);
  shape.lineTo(0.45, 0);
  shape.lineTo(0.45, -1.3);
  shape.lineTo(-0.45, -1.3);
  shape.lineTo(-0.45, 0);
  shape.lineTo(-1.25, 0);
  shape.closePath();
  const arrowGeometry = new THREE.ExtrudeGeometry(shape, { depth: 0.45, bevelEnabled: false }).rotateX(Math.PI / 2);
  const arrowMaterial = new THREE.MeshLambertMaterial({ color: COLOURS.pickup, emissive: COLOURS.pickup, emissiveIntensity: 0.35 });
  const arrow = new THREE.Mesh(arrowGeometry, arrowMaterial);

  scene.add(ring, disc, beacon, arrow);
  let placed = null;

  function place(stop) {
    const pos = ringGeometry.attributes.position;
    const r = RULES.ring;
    for (let i = 0; i <= SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2;
      for (const [k, rad] of [[0, r - 0.6], [1, r]]) {
        const x = stop.x + Math.cos(a) * rad;
        const z = stop.z + Math.sin(a) * rad;
        pos.setXYZ(2 * i + k, x, world.heightAt(x, z) + 0.12, z);
      }
    }
    pos.needsUpdate = true;
    ringGeometry.computeBoundingSphere();
    const dpos = discGeometry.attributes.position;
    dpos.setXYZ(0, stop.x, world.heightAt(stop.x, stop.z) + 0.1, stop.z);
    for (let i = 0; i <= SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2;
      const x = stop.x + Math.cos(a) * (r - 0.6);
      const z = stop.z + Math.sin(a) * (r - 0.6);
      dpos.setXYZ(i + 1, x, world.heightAt(x, z) + 0.1, z);
    }
    dpos.needsUpdate = true;
    discGeometry.computeBoundingSphere();
    beacon.position.set(stop.x, world.heightAt(stop.x, stop.z) + 200, stop.z);
    for (const m of [ringMaterial, discMaterial, beaconMaterial, arrowMaterial]) m.color.set(COLOURS[stop.kind]);
    arrowMaterial.emissive.set(COLOURS[stop.kind]);
    placed = stop;
  }

  return {
    update(run, truck, time) {
      if (placed !== run.target) place(run.target);
      discMaterial.opacity = 0.16 + 0.6 * run.progress + (run.inRing === "out" ? 0 : 0.08);
      const yaw = Math.atan2(run.target.x - truck.x, run.target.z - truck.z);
      // Above the cab, tipped toward the camera behind so it reads as a shape, not an edge.
      arrow.position.set(truck.x + Math.sin(truck.heading) * 2, truck.y + 4.7 + Math.sin(time * 3) * 0.1, truck.z + Math.cos(truck.heading) * 2);
      arrow.rotation.set(-0.35, yaw, 0, "YXZ");
      arrow.visible = run.phase === "driving" || run.phase === "countdown" || run.phase === "paused";
    },
  };
}
