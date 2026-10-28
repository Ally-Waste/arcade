// Moves worth a comic call-out, found as the truck does them: airtime off a crest and a drift held for a second.
// They score nothing; a good line pays in time. Passing close to anything is deliberately not one. A pure step.

export const TRICKS = {
  air: 0.3, // s off the ground, counted on landing
  driftAngle: 0.25, // rad between the nose and the travel; steady cornering on grip peaks at yawLow / grip, 0.17
  driftSpeed: 7, // m/s
  driftHold: 1, // s
  driftGrace: 0.25, // s the slide may straighten, as it does when it swings the other way
};

export const createSense = () => ({ air: 0, drift: 0, lapse: 0, drifted: false });

export const slipAngle = (t) => {
  const fx = Math.sin(t.heading);
  const fz = Math.cos(t.heading);
  return Math.atan2(Math.abs(t.vz * fx - t.vx * fz), Math.abs(t.vx * fx + t.vz * fz));
};

// The air and drift moves finished during this step.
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
