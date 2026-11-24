// The next stop: a ring on the street that fills while the crew loads and pulses to be seen, a thin beacon above
// the rooftops that fades as the truck arrives, and an arrow over the cab that points the way: down the shortest
// legal route (guide.js), straight at the stop once it is near.
//
// The arrow is a thick extruded shape with a dark rim. It turns its face to the camera whatever the bearing (its
// tip along the bearing, its face as square to the camera as that allows), so a turn to the side shows a whole
// arrow pointing sideways, not an edge. It is the HUD's yellow-green, the brightest thing on screen, and shrinks a
// little as the stop nears.
import * as THREE from "three/webgpu";
import { float, positionLocal, smoothstep, uniform } from "three/tsl";
import { RULES } from "./run.js";
import { turnReach } from "./guide.js";

const COLOURS = { pickup: "#8ed53f", transfer: "#f2a23a" };
const ARROW = "#d6e21e";
const SEGMENTS = 72;
const BEACON_H = 150; // m

// The arrow's outline in its own plane: the tip at +y. Centred so it turns about its middle.
function arrowShape() {
  const s = new THREE.Shape();
  s.moveTo(0, 1.45);
  s.lineTo(1.3, -0.15);
  s.lineTo(0.48, -0.15);
  s.lineTo(0.48, -1.45);
  s.lineTo(-0.48, -1.45);
  s.lineTo(-0.48, -0.15);
  s.lineTo(-1.3, -0.15);
  s.closePath();
  return s;
}

// The basis that points the arrow's tip along the bearing (a horizontal unit vector) with its face to the camera:
// x across, y along the tip, z out of the face. With the stop dead ahead or behind, a flat arrow would lie edge-on
// to a chase camera, so the tip tilts: up for ahead, down for behind, which on screen reads as go on or turn round.
export function arrowBasis(bearing, toCamera, out = new THREE.Matrix4()) {
  const tip = bearing.clone();
  const along = -(toCamera.x * bearing.x + toCamera.z * bearing.z) / (Math.hypot(toCamera.x, toCamera.z) || 1); // 1 ahead, -1 behind
  tip.y += 1.1 * along * Math.abs(along);
  tip.normalize();
  const face = toCamera.clone().addScaledVector(tip, -toCamera.dot(tip)).normalize();
  const across = new THREE.Vector3().crossVectors(tip, face);
  return out.makeBasis(across, tip, face);
}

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

  const arrowGeometry = new THREE.ExtrudeGeometry(arrowShape(), { depth: 0.5, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2 }).translate(0, 0, -0.25);
  const arrowMaterial = new THREE.MeshStandardMaterial({ color: ARROW, emissive: ARROW, emissiveIntensity: 0.55, roughness: 0.4 });
  const arrow = new THREE.Mesh(arrowGeometry, arrowMaterial);
  arrow.matrixAutoUpdate = false;
  // A charcoal rim: the same shape a little larger, drawn from the inside.
  const rim = new THREE.Mesh(arrowGeometry, new THREE.MeshBasicMaterial({ color: "#1d201f", side: THREE.BackSide }));
  rim.scale.setScalar(1.08);
  arrow.add(rim);

  scene.add(ring, pulse, disc, beacon, arrow);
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

  const at = new THREE.Vector3();
  const bearing = new THREE.Vector3(0, 0, 1);
  const want = new THREE.Vector3();
  const toCamera = new THREE.Vector3();
  const basis = new THREE.Matrix4();
  const scale = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  let lastTime = null;
  return {
    arrow,
    // way: guide.js route() from the truck to the target; camera: where the arrow turns its face to.
    update(run, truck, time, camera, way) {
      if (placed !== run.target) place(run.target);
      const d = Math.hypot(run.target.x - truck.x, run.target.z - truck.z);
      discMaterial.opacity = 0.26 + 0.55 * run.progress + (run.inRing === "out" ? 0 : 0.08);
      beaconLevel.value = 0.05 + 0.95 * Math.min(1, Math.max(0, (d - 30) / 30));
      const p = (time % 1.2) / 1.2;
      pulse.scale.set(1 + 0.15 * p, 1, 1 + 0.15 * p);
      pulse.position.set(run.target.x * -0.15 * p, 0.02, run.target.z * -0.15 * p);
      pulseMaterial.opacity = 0.6 * (1 - p);
      pulse.visible = run.progress === 0;

      // Over the cab, a little ahead of it, easing round to the route's bearing so a junction's choice of way does
      // not flick it. Once the next turn is within reach (guide.js turnReach), it points down the street to turn
      // into, so the turn is called in time to brake for it rather than as the truck reaches the corner.
      const dt = lastTime === null ? 1 : Math.min(0.1, Math.max(0, time - lastTime));
      lastTime = time;
      at.set(truck.x + Math.sin(truck.heading) * 1.6, truck.y + 3.9 + Math.sin(time * 3) * 0.08, truck.z + Math.cos(truck.heading) * 1.6);
      const turning = way.turn && way.turn.metres <= turnReach(Math.hypot(truck.vx, truck.vz));
      if (turning) want.set(way.turn.exit.x, 0, way.turn.exit.z);
      else want.set(way.bearing.x, 0, way.bearing.z);
      bearing.lerp(want, 1 - Math.exp(-8 * dt)).normalize();
      toCamera.copy(camera.position).sub(at).normalize();
      arrowBasis(bearing, toCamera, basis);
      quat.setFromRotationMatrix(basis);
      scale.setScalar(0.7 + 0.3 * Math.min(1, Math.max(0, (way.metres - 60) / 140)));
      arrow.matrix.compose(at, quat, scale);
      arrow.matrixWorldNeedsUpdate = true;
      arrow.visible = run.phase === "driving" || run.phase === "countdown" || run.phase === "paused";
    },
  };
}
