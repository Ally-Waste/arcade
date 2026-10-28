// Arcade handling for a cab-over box truck. One pure step function over a plain state object, run at a fixed rate.
//
// Frame: x east, z south, y up, metres. heading is the turn about +y, so the nose points along (sin h, cos h) and
// steering right lowers heading. The body rides above the ground with its own vertical velocity: it follows the road
// up a hill and keeps going when the road falls away faster than gravity pulls it down, which is how a crest
// launches it.

export const STEP = 1 / 120;

export const TUNING = {
  maxSpeed: 33, // m/s, about 74 mph
  reverseSpeed: 9,
  accel: 8, // m/s² from rest, fading to nothing at maxSpeed: 0-30 mph in about 2 s, 0-60 in 7
  brake: 26,
  rolling: 0.4, // m/s² coasting loss
  drag: 0.0012, // per metre: aero loss is drag * v²
  slopeGravity: 9.8, // m/s² pulled down a 1:1 grade along the truck
  // Gravity is weaker while the wheels touch, so the road lets go over a crest sooner (launch when v² × curvature
  // beats it), and lighter than real in the air, so a crest gives hang time: off the steep blocks of Mason, Jones and
  // Taylor St, 0.4 to 0.7 s of air at 35 mph and up to a second at 45; Powell, the gentlest, 0.35 to 0.5 s at 40
  // (tests/air.test.js). The flats stay on the ground.
  groundGravity: 3,
  gravity: 7.5,
  grip: 9, // per second: lateral slip decays this fast
  driftGrip: 1.4, // with the handbrake held
  gripCarry: 0.55, // share of the slip lost to grip that turns back into forward speed
  yawLow: 1.55, // rad/s full steer at low speed
  yawHigh: 0.85, // rad/s full steer at maxSpeed
  yawDrift: 2.3, // rad/s full steer on the handbrake
  yawResponse: 9, // per second toward the steering target; a bump's spin decays at this rate too
  contact: 0.12, // m: wheels count as on the ground within this gap
  restitution: 0.35,
  scrape: 0.3, // wall friction: tangential impulse up to this share of the normal one
  circles: [2.45, 0, -2.45], // m along the truck's length, nose positive
  radius: 1.25,
};

export function createTruck({ x, z, heading }, world) {
  const y = world.heightAt(x, z);
  return { x, z, y, heading, vx: 0, vz: 0, vy: 0, yawRate: 0, groundY: y, grounded: true, airTime: 0, impact: 0, bump: 0 };
}

export const speedOf = (t) => Math.hypot(t.vx, t.vz);
export const forwardSpeed = (t) => t.vx * Math.sin(t.heading) + t.vz * Math.cos(t.heading);

const approach = (value, target, rate, dt) => value + (target - value) * (1 - Math.exp(-rate * dt));
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const grad = { x: 0, z: 0 };
const push = { x: 0, z: 0, nx: 0, nz: 0, depth: 0 };

// input: { throttle 0..1, brake 0..1, steer -1..1 (right positive), handbrake boolean }
// world: { heightAt(x, z), gradientAt(x, z, out), walls: { pushCircle } }
export function stepTruck(t, input, dt, world, k = TUNING) {
  t.impact = 0;
  t.bump = 0;
  t.hit = null;
  let fx = Math.sin(t.heading);
  let fz = Math.cos(t.heading);
  if (t.grounded) {
    let vf = t.vx * fx + t.vz * fz;
    let vl = t.vz * fx - t.vx * fz; // along the truck's right side (-cos h, sin h)
    if (input.throttle > 0) {
      if (vf < -0.3) vf = Math.min(0, vf + k.brake * input.throttle * dt);
      else vf += input.throttle * k.accel * Math.max(0.12, 1 - vf / k.maxSpeed) * dt;
    }
    if (input.brake > 0) {
      if (vf > 0.3) vf = Math.max(0, vf - k.brake * input.brake * dt);
      else vf = Math.max(-k.reverseSpeed, vf - k.accel * 0.6 * input.brake * dt);
    }
    const loss = (k.rolling + k.drag * vf * vf + (input.handbrake ? 2.5 : 0)) * dt;
    vf -= Math.sign(vf) * Math.min(Math.abs(vf), loss);
    world.gradientAt(t.x, t.z, grad);
    vf -= k.slopeGravity * (grad.x * fx + grad.z * fz) * dt;

    const speed = Math.abs(vf);
    const yawMax = input.handbrake ? k.yawDrift : k.yawLow + (k.yawHigh - k.yawLow) * clamp01(speed / k.maxSpeed);
    const target = -input.steer * yawMax * clamp01(speed / 4) * Math.sign(vf || 1);
    t.yawRate = approach(t.yawRate, target, k.yawResponse, dt);

    // Velocity stays in the world while the truck turns under it; grip then pulls the slip back into line.
    const wx = fx * vf - fz * vl;
    const wz = fz * vf + fx * vl;
    t.heading += t.yawRate * dt;
    fx = Math.sin(t.heading);
    fz = Math.cos(t.heading);
    vf = wx * fx + wz * fz;
    vl = wz * fx - wx * fz;
    const kept = vl * Math.exp(-(input.handbrake ? k.driftGrip : k.grip) * dt);
    vf += Math.sign(vf) * Math.abs(vl - kept) * k.gripCarry;
    vl = kept;
    t.vx = fx * vf - fz * vl;
    t.vz = fz * vf + fx * vl;
  } else {
    t.yawRate = approach(t.yawRate, -input.steer * 0.6, 2, dt);
    t.heading += t.yawRate * dt;
  }

  // Sub-steps keep each move under half a collision radius, so no speed carries the truck through a wall.
  const steps = Math.max(1, Math.ceil((speedOf(t) * dt) / (k.radius * 0.5)));
  const h = dt / steps;
  for (let s = 0; s < steps; s++) {
    t.x += t.vx * h;
    t.z += t.vz * h;
    collide(t, world.walls, k);
  }

  const groundY = world.heightAt(t.x, t.z);
  const groundVy = (groundY - t.groundY) / dt;
  t.groundY = groundY;
  t.vy -= (t.grounded ? k.groundGravity : k.gravity) * dt;
  t.y += t.vy * dt;
  if (t.y <= groundY) {
    t.impact = Math.max(0, groundVy - t.vy);
    t.y = groundY;
    t.vy = Math.max(t.vy, groundVy);
  }
  t.grounded = t.y - groundY < k.contact;
  t.airTime = t.grounded ? 0 : t.airTime + dt;
}

function collide(t, walls, k) {
  const fx = Math.sin(t.heading);
  const fz = Math.cos(t.heading);
  for (const off of k.circles) {
    walls.pushCircle(t.x + fx * off, t.z + fz * off, k.radius, t.y + 0.5, push);
    if (push.depth === 0) continue;
    t.x += push.x;
    t.z += push.z;
    // Contact point velocity includes the spin; an impulse along the normal bounces it and twists the truck.
    const ox = fx * off;
    const oz = fz * off;
    const px = oz;
    const pz = -ox; // d(offset)/d(heading)
    const vn = (t.vx + t.yawRate * px) * push.nx + (t.vz + t.yawRate * pz) * push.nz;
    if (vn >= 0) continue;
    const arm = px * push.nx + pz * push.nz;
    const inertia = 6; // m², about a 7 m box's length² / 8
    const j = (-(1 + k.restitution) * vn) / (1 + (arm * arm) / inertia);
    t.vx += j * push.nx;
    t.vz += j * push.nz;
    t.yawRate += (j * arm) / inertia;
    const vt = t.vx * -push.nz + t.vz * push.nx;
    const dvt = Math.sign(vt) * Math.min(Math.abs(vt), j * k.scrape);
    t.vx += push.nz * dvt;
    t.vz -= push.nx * dvt;
    if (-vn > t.bump) {
      t.bump = -vn;
      // Where it hit and which way the wall faces, for the sparks.
      t.hit = { x: t.x + ox - push.nx * k.radius, z: t.z + oz - push.nz * k.radius, nx: push.nx, nz: push.nz, speed: -vn };
    }
  }
}
