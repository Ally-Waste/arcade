// Tricks and the multiplier. Tricks are skills that involve nobody else: airtime off a crest or a drift held for a
// second, found here, and a perfect line through a corner or a shortcut down an alley, found by run.js. Each raises
// the multiplier one step, up to ×4, and it holds until the next stop banks it (run.js) or a hit drops it to ×1.
// Passing close to traffic is deliberately not a trick: an Ally truck is never rewarded for crowding people.
// Both are pure steps over plain state.

export const TRICKS = {
  air: 0.3, // s off the ground, counted on landing
  driftAngle: 0.25, // rad between the nose and the travel; steady cornering on grip peaks at yawLow / grip, 0.17
  driftSpeed: 7, // m/s
  driftHold: 1, // s
  driftGrace: 0.25, // s the slide may straighten, as it does when it swings the other way
  max: 4,
  crash: 2, // m/s into a wall or a vehicle is a hit: it resets the multiplier and the clean streak; a scrape does not
};

export const createCombo = () => ({ level: 1, best: 1 });
export const createSense = () => ({ air: 0, drift: 0, lapse: 0, drifted: false });

export const slipAngle = (t) => {
  const fx = Math.sin(t.heading);
  const fz = Math.cos(t.heading);
  return Math.atan2(Math.abs(t.vz * fx - t.vx * fz), Math.abs(t.vx * fx + t.vz * fz));
};

// The air and drift tricks finished during this step.
export function detectTricks(sense, truck, dt, k = TRICKS) {
  const found = [];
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
  return found;
}

// Returns "up", "lost" or null for what happened to the multiplier this step.
export function stepCombo(combo, dt, tricks, bump, k = TRICKS) {
  if (bump >= k.crash) {
    if (combo.level === 1) return null;
    combo.level = 1;
    return "lost";
  }
  if (!tricks.length) return null;
  combo.level = Math.min(k.max, combo.level + tricks.length);
  combo.best = Math.max(combo.best, combo.level);
  return "up";
}
