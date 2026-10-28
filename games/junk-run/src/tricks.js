// Tricks and the multiplier. A trick is airtime off a crest, a drift held for a second, or a near miss: passing
// close to an obstacle at speed without touching it. Each trick raises the multiplier one step, up to ×4. Four
// seconds without a trick drops it a step; a collision drops it to ×1. Both are pure steps over plain state.

export const TRICKS = {
  air: 0.3, // s off the ground, counted on landing
  driftAngle: 0.25, // rad between the nose and the travel; steady cornering on grip peaks at yawLow / grip, 0.17
  driftSpeed: 7, // m/s
  driftHold: 1, // s
  driftGrace: 0.25, // s the slide may straighten, as it does when it swings the other way
  nearSpeed: 9, // m/s
  nearGap: 0.8, // m between the truck's side and the obstacle
  nearCooldown: 3, // s before the same obstacle counts again
  decay: 4, // s without a trick before the multiplier drops a step
  max: 4,
  crash: 3, // m/s into a wall resets the multiplier; a lighter scrape does not
  circles: [2.45, 0, -2.45], // the truck's collision circles along its length, as in truck.js
  radius: 1.25,
};

export const createCombo = () => ({ level: 1, idle: 0, best: 1 });
export const createSense = () => ({ air: 0, drift: 0, lapse: 0, drifted: false, close: new Map(), cool: new Map(), time: 0 });

const slipAngle = (t) => {
  const fx = Math.sin(t.heading);
  const fz = Math.cos(t.heading);
  return Math.atan2(Math.abs(t.vz * fx - t.vx * fz), Math.abs(t.vx * fx + t.vz * fz));
};

// The tricks finished during this step. `obstacles` are the circles {id, x, z, r} near the truck this step: street
// furniture and, later, traffic. None exist yet, so the game passes an empty list.
export function detectTricks(sense, truck, dt, obstacles = [], k = TRICKS) {
  const found = [];
  sense.time += dt;
  if (!truck.grounded) sense.air = truck.airTime;
  else if (sense.air > 0) {
    if (sense.air >= k.air) found.push("air");
    sense.air = 0;
  }
  const speed = Math.hypot(truck.vx, truck.vz);
  if (slipAngle(truck) > k.driftAngle && speed > k.driftSpeed) {
    sense.drift += dt;
    sense.lapse = 0;
    if (sense.drift >= k.driftHold && !sense.drifted) {
      sense.drifted = true;
      found.push("drift");
    }
  } else if ((sense.lapse += dt) > k.driftGrace) {
    sense.drift = 0;
    sense.drifted = false;
  }
  // An obstacle counts once the truck has passed it: close at speed, then out of reach, never touched.
  const fx = Math.sin(truck.heading);
  const fz = Math.cos(truck.heading);
  const near = new Set();
  for (const o of obstacles) {
    let gap = Infinity;
    for (const off of k.circles) gap = Math.min(gap, Math.hypot(truck.x + fx * off - o.x, truck.z + fz * off - o.z) - k.radius - o.r);
    if (gap >= k.nearGap || !(speed > k.nearSpeed || sense.close.has(o.id))) continue;
    near.add(o.id);
    sense.close.set(o.id, sense.close.get(o.id) || gap <= 0);
  }
  for (const [id, touched] of sense.close) {
    if (near.has(id)) continue;
    sense.close.delete(id);
    if (touched || sense.cool.get(id) > sense.time) continue;
    sense.cool.set(id, sense.time + k.nearCooldown);
    found.push("near");
  }
  return found;
}

// Returns "up", "down", "lost" or null for what happened to the multiplier this step.
export function stepCombo(combo, dt, tricks, bump, k = TRICKS) {
  if (bump >= k.crash) {
    combo.idle = 0;
    if (combo.level === 1) return null;
    combo.level = 1;
    return "lost";
  }
  if (tricks.length) {
    combo.idle = 0;
    combo.level = Math.min(k.max, combo.level + tricks.length);
    combo.best = Math.max(combo.best, combo.level);
    return "up";
  }
  if (combo.level === 1) return null;
  combo.idle += dt;
  if (combo.idle < k.decay) return null;
  combo.idle = 0;
  combo.level--;
  return "down";
}
