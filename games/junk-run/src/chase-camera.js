// A chase camera set high and back for an 11.5 ft truck, aimed at the road 80 ft (24 m) ahead so a crest shows the
// street beyond it. It lags on turns, swings toward a drift's direction of travel, widens with speed and dips on a
// landing. A wall between it and the truck pulls it in. A hit shakes it and punches the field of view out.
import * as THREE from "three";
import { TUNING, speedOf } from "./truck.js";

const AHEAD = 24;

export function createChaseCamera(camera, world) {
  let yaw = null;
  let dip = 0;
  let dipVelocity = 0;
  let reach = 1;
  let roll = 0;
  const pos = new THREE.Vector3();
  const look = new THREE.Vector3();
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  return {
    snap() {
      yaw = null;
    },
    // shake: 0..1 from the impact effects; swing: rad to turn the view by, eased in and out (toward the curb while
    // the crew loads).
    update(truck, dt, shake = 0, swing = 0) {
      const speed = speedOf(truck);
      const travel = speed > 4 ? Math.atan2(truck.vx, truck.vz) : truck.heading;
      const forwardish = Math.cos(wrap(travel - truck.heading)) > 0;
      const target = (forwardish ? truck.heading + wrap(travel - truck.heading) * 0.4 : truck.heading) + swing;
      if (yaw === null) yaw = target;
      yaw += wrap(target - yaw) * (1 - Math.exp(-3.2 * dt));

      if (truck.impact > 1.5) dipVelocity -= Math.min(truck.impact, 10) * 0.3;
      dipVelocity += (-dip * 60 - dipVelocity * 11) * dt;
      dip += dipVelocity * dt;

      const t = Math.min(1, speed / TUNING.maxSpeed);
      const height = 4.8 + t * 1.2;
      let dist = 10.5 + t * 3;
      const sx = Math.sin(yaw), sz = Math.cos(yaw);
      const hit = world.walls.raycast(truck.x, truck.z, truck.x - sx * dist, truck.z - sz * dist, truck.y + height);
      reach += (Math.max(0.3, hit * 0.92) - reach) * (1 - Math.exp(-(hit < reach ? 14 : 2.5) * dt));
      dist *= reach;
      const cx = truck.x - sx * dist;
      const cz = truck.z - sz * dist;
      const cy = Math.max(truck.y + height, world.heightAt(cx, cz) + 2.2) + dip;
      pos.set(cx, cy, cz);
      const time = performance.now() / 1000;
      const jitter = shake * shake * 0.45;
      pos.x += Math.sin(time * 53) * jitter;
      pos.y += Math.sin(time * 61 + 1) * jitter * 0.7;
      pos.z += Math.sin(time * 47 + 2) * jitter;
      if (camera.userData.placed) camera.position.lerp(pos, 1 - Math.exp(-14 * dt));
      else camera.position.copy(pos);
      camera.userData.placed = true;

      const lx = truck.x + sx * AHEAD;
      const lz = truck.z + sz * AHEAD;
      const ly = (truck.y + 1.6) * 0.35 + (world.heightAt(lx, lz) + 1.6) * 0.65;
      look.set(lx, Math.max(ly, truck.y - 6), lz);
      camera.lookAt(look);
      // A little lean into the turn.
      roll += (Math.max(-0.026, Math.min(0.026, -truck.yawRate * 0.02)) - roll) * (1 - Math.exp(-4 * dt));
      camera.rotateZ(roll);
      camera.fov = 56 + 18 * t * t + 7 * shake * shake;
      camera.updateProjectionMatrix();
    },
  };
}
