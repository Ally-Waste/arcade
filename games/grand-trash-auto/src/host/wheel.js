// The steering wheel as arithmetic: pose landmarks in, a steering value out.
// No camera and no page, so it runs under test with made-up hands (see
// tests/wheel.test.js) exactly as it runs behind the webcam.

const FULL_LOCK = 1.0; // radians of (boosted) wheel turn for full lock: about 50 degrees of real turn
const MID_BOOST = 4 / 3; // how much quicker the middle of the range responds
const DEADZONE = 0.09;
// One Euro filter settings: steady hands are smoothed hard (the pose model
// jitters a few degrees frame to frame), fast turns pass straight through.
const MIN_CUTOFF = 0.9; // Hz
const SPEED_GAIN = 1.6;
const MAX_TRIM = 0.25; // how far off level calibration may set the centre
const LEFT_ELBOW = 13;
const RIGHT_ELBOW = 14;
const LEFT_WRIST = 15;
const RIGHT_WRIST = 16;
const ACQUIRE_FRAMES = 5; // good frames in a row before hands count as up
const LOSE_MS = 600;
const MAX_TURN = 2.4; // radians the wheel can be wound either way
const SURE = 0.6; // how visible a wrist must be for the pose model's word to be taken on it
const ONE_HAND_FROM = 0.9; // radians of turn past which one clear hand is enough

// The steering a wheel angle (radians clockwise from level) should give.
// The response is quicker through the middle of the range than a straight
// line to full lock: a 30 degree turn of the wheel counts as about 37.
export function steerFor(angle, trim = 0) {
  const a = angle - trim;
  const quick = Math.abs(a) < Math.PI / 2 ? Math.atan(MID_BOOST * Math.tan(a)) : a;
  let v = Math.max(-1, Math.min(1, quick / FULL_LOCK));
  v = Math.abs(v) < DEADZONE ? 0 : Math.sign(v) * ((Math.abs(v) - DEADZONE) / (1 - DEADZONE));
  return Math.sign(v) * Math.abs(v) ** 1.4;
}

export class WheelTracker {
  constructor() {
    this.status = "off"; // off | loading | searching | tracking | error
    this.steer = 0;
    this.angle = 0; // the wheel as the driver holds it, for drawing
    this.trim = 0; // wheel angle that counts as straight, set by calibrate()
    this.lastSeen = 0;
    this.filter = null; // { angle, rate, at }
    this.good = 0; // consecutive frames with both hands clearly up
    this.seenAt = 0; // when the hands were last tracked, for fading the wheel out
    this.wheel = null; // where the drawn wheel sits: { x, y, r }, eased
    this.turn = null; // the wheel angle followed continuously, so it can pass a quarter turn
    this.aspect = 4 / 3; // the camera picture's width over its height
  }

  // People rarely hold an invisible wheel perfectly level; take their resting
  // angle as straight, within reason.
  calibrate() {
    if (this.status === "tracking") this.trim = Math.max(-MAX_TRIM, Math.min(MAX_TRIM, this.angle));
  }

  // The pose model always guesses where the wrists are, even when they are
  // out of shot, and those guesses jump about. Hands only count when both
  // wrists are confidently seen, well inside the frame and raised (not below
  // the elbows or resting at the bottom edge). That is the test for taking
  // hold of the wheel. Once holding it, a hard turn puts one hand low, below
  // its elbow and half hidden by the other arm, so the test eases off: both
  // wrists only have to stay in shot.
  handsUp(lm, holding = false) {
    if (!lm) return false;
    return [[LEFT_WRIST, LEFT_ELBOW], [RIGHT_WRIST, RIGHT_ELBOW]].every(([w, e]) => {
      const p = lm[w];
      if (holding) return (p.visibility ?? 1) > 0.35 && p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.99;
      return (p.visibility ?? 1) > 0.75 && p.x > 0.04 && p.x < 0.96 && p.y > 0.03 && p.y < 0.88 && p.y < lm[e].y + 0.03;
    });
  }

  // In a hard turn the arms cross and the lower hand goes behind the other
  // arm or off the bottom of the picture. The pose model then guesses at it,
  // and the guesses jump about. Past a good part of a turn, the hand that can
  // still be seen is enough: it is on the rim of a wheel whose middle and
  // size are known from when both hands were clear. Returns that hand's
  // reading of the wheel angle, or null when both hands should be used.
  oneHand(lm) {
    if (!lm || !this.wheel || Math.abs(this.turn ?? 0) < ONE_HAND_FROM) return null;
    const vis = (i) => lm[i].visibility ?? 1;
    if (Math.min(vis(LEFT_WRIST), vis(RIGHT_WRIST)) >= SURE) return null;
    const right = vis(RIGHT_WRIST) >= vis(LEFT_WRIST);
    const p = lm[right ? RIGHT_WRIST : LEFT_WRIST];
    if (vis(right ? RIGHT_WRIST : LEFT_WRIST) < 0.45 || p.x < 0.01 || p.x > 0.99 || p.y < 0.01 || p.y > 0.99) return null;
    // Work in units of picture height, so angles are true angles.
    const dx = (1 - p.x - this.wheel.x) * this.aspect;
    const dy = p.y - this.wheel.y;
    const far = Math.hypot(dx, dy) / (this.wheel.r * this.aspect);
    if (far < 0.5 || far > 1.7) return null; // not on the rim: not holding the wheel
    return right ? Math.atan2(dy, dx) : Math.atan2(-dy, -dx);
  }

  read(lm, now = performance.now()) {
    const holding = this.status === "tracking";
    const single = holding ? this.oneHand(lm) : null;
    this.good = single !== null || this.handsUp(lm, holding) ? this.good + 1 : 0;
    if (this.good < (this.status === "tracking" ? 1 : ACQUIRE_FRAMES)) {
      if (now - this.lastSeen > LOSE_MS) {
        this.status = "searching";
        this.filter = null;
        this.turn = null;
        this.steer *= 0.9; // drift back to straight while the hands are down
      }
      return;
    }
    this.lastSeen = this.seenAt = now;
    this.status = "tracking";
    const left = { x: 1 - lm[LEFT_WRIST].x, y: lm[LEFT_WRIST].y };
    const right = { x: 1 - lm[RIGHT_WRIST].x, y: lm[RIGHT_WRIST].y };
    // Follow the wheel round continuously: past a quarter turn the hands
    // swap sides, and the angle keeps winding instead of jumping back.
    // (Across the picture is wider than up it; scale so angles are true.)
    const seen = single ?? Math.atan2(right.y - left.y, (right.x - left.x) * this.aspect);
    if (this.turn == null) this.turn = Math.abs(seen) > Math.PI / 2 ? 0 : seen;
    else {
      const step = Math.atan2(Math.sin(seen - this.turn), Math.cos(seen - this.turn));
      this.turn = Math.max(-MAX_TURN, Math.min(MAX_TURN, this.turn + step));
    }
    let angle = this.smooth(this.turn, now / 1000);
    this.angle = angle;
    this.steer = steerFor(angle, this.trim);
    // The drawn wheel glides to sit between the hands, while both are clear.
    if (single !== null) return;
    const target = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2, r: Math.max(0.14, Math.hypot(right.x - left.x, (right.y - left.y) / this.aspect) / 2) };
    this.wheel ??= target;
    const sure = Math.min(lm[LEFT_WRIST].visibility ?? 1, lm[RIGHT_WRIST].visibility ?? 1) >= SURE;
    if (sure) for (const k of ["x", "y", "r"]) this.wheel[k] += (target[k] - this.wheel[k]) * 0.25;
  }

  smooth(angle, now) {
    const f = this.filter;
    if (!f || now - f.at > 0.5) {
      this.filter = { angle, rate: 0, at: now };
      return angle;
    }
    const dt = Math.max(1 / 120, now - f.at);
    const alpha = (cutoff) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    f.rate += ((angle - f.angle) / dt - f.rate) * alpha(1);
    f.angle += (angle - f.angle) * alpha(MIN_CUTOFF + SPEED_GAIN * Math.abs(f.rate));
    f.at = now;
    return f.angle;
  }
}
