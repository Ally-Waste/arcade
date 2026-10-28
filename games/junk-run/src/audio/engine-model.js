// The truck's drivetrain as the ear hears it: a turbo diesel behind a five-speed automatic. The physics in truck.js
// has no engine, only road speed, so this works backwards from what the truck is doing to what the engine would be
// doing: its revs, how hard it is working, the gear, and the turbo's boost. One pure step over a plain state object.

export const DRIVETRAIN = {
  idle: 650, // rpm
  redline: 2900,
  stall: 1550, // rpm the torque converter lets the engine reach with the truck held still
  // rpm per m/s of road speed in each gear: first runs to about 6 m/s at the shift point, fifth to the top speed.
  gears: [420, 235, 150, 108, 86],
  reverse: 220,
  upAt: { light: 1650, full: 2450 }, // rpm to shift up off and on the throttle
  hold: 300, // extra rpm before an upshift while climbing
  downAt: 1050, // rpm to shift down
  kickdown: 1400, // rpm to shift down while the truck strains up a hill on the throttle
  shiftTime: 0.28, // s the power is cut while a gear changes
  settle: 0.7, // s after a shift before another
  climb: 3.5, // strain per unit of grade: a 20% climb on the throttle strains 0.7
};

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const approach = (value, target, tau, dt) => value + (target - value) * (1 - Math.exp(-dt / tau));

export const createEngine = (k = DRIVETRAIN) => ({ rpm: k.idle, gear: 1, load: 0, strain: 0, boost: 0, shifting: 0, settle: 0, blewOff: false });

// input: { throttle 0..1, speed: forward m/s (negative backing up), grade: rise per metre along the nose,
// grounded }. Returns "up", "down" or "blowoff" when one happens this step, else null.
export function stepEngine(e, { throttle, speed, grade = 0, grounded = true }, dt, k = DRIVETRAIN) {
  let happened = null;
  const reversing = speed < -0.3;
  const ratio = reversing ? k.reverse : k.gears[e.gear - 1];
  const wheel = Math.abs(speed) * ratio;
  e.strain = grounded ? clamp01(grade * k.climb) * throttle : 0;
  e.shifting = Math.max(0, e.shifting - dt);
  e.settle = Math.max(0, e.settle - dt);

  let target;
  if (!grounded) target = throttle ? k.redline * 0.96 : k.idle + 250; // wheels free: the engine flares
  else {
    // The converter lets the revs run ahead of the wheels at low speed and locks up as they catch up.
    const slip = throttle * (k.stall - k.idle) * (1 - clamp01(wheel / k.stall));
    target = Math.max(k.idle, wheel, k.idle + slip);
  }
  target = Math.min(target, k.redline);
  e.rpm = approach(e.rpm, target, e.shifting ? 0.07 : target > e.rpm ? 0.12 : 0.22, dt);

  if (grounded && !reversing && !e.shifting && !e.settle) {
    const upAt = (throttle ? k.upAt.full : k.upAt.light) + (e.strain > 0.3 ? k.hold : 0);
    if (e.gear < k.gears.length && wheel > upAt) happened = shift(e, 1, k);
    else if (e.gear > 1 && (wheel < k.downAt || (e.strain > 0.5 && wheel < k.kickdown))) happened = shift(e, -1, k);
  }
  if (Math.abs(speed) < 1.5) e.gear = 1; // standing or backing up: first

  const wasBoost = e.boost;
  const power = e.shifting ? 0.15 : throttle;
  e.load = approach(e.load, clamp01(power * (0.75 + 0.25 * (e.rpm / k.redline)) + e.strain * 0.25), 0.08, dt);
  const spool = e.load * clamp01((e.rpm - 1100) / 1300);
  e.boost = approach(e.boost, spool, spool > e.boost ? 0.7 : 0.25, dt);
  if (!happened && wasBoost > 0.45 && throttle < 0.2 && e.boost < wasBoost - 0.004 && !e.blewOff) happened = "blowoff";
  if (happened === "blowoff") e.blewOff = true;
  if (throttle > 0.5) e.blewOff = false;
  return happened;
}

function shift(e, by, k) {
  e.gear += by;
  e.shifting = k.shiftTime;
  e.settle = k.settle;
  return by > 0 ? "up" : "down";
}
