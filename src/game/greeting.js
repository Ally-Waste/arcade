// The title screen's greeting: a periodic Wave clip and eye contact with the
// camera. Both are pure so the timing and the clamp are testable without a
// renderer.
export const WAVE = {
  first: 2.5,
  gapMin: 7,
  gapMax: 10,
  fadeIn: 0.2,
  fadeOut: 0.25,
  cancel: 0.15,
};

// Seconds between wave starts are jittered in [gapMin, gapMax). step() answers
// whether the wave should hold full weight this frame; it lets go fadeOut
// before the clip ends so the crossfade back to Idle finishes on the clip's
// last frame, which matches Idle's first.
export function waveTimer(length, random = Math.random) {
  let clock = 0,
    start = WAVE.first;
  return {
    step(dt, greeting) {
      if (!greeting) {
        clock = 0;
        start = WAVE.first;
        return false;
      }
      clock += dt;
      if (clock >= start + length)
        start += WAVE.gapMin + random() * (WAVE.gapMax - WAVE.gapMin);
      return clock >= start && clock < start + length - WAVE.fadeOut;
    },
    now() {
      start = clock;
    },
  };
}

// Past 15 degrees the pupil meets the socket rim.
export const EYE_LIMIT = {
  yaw: (10 * Math.PI) / 180,
  pitch: (8 * Math.PI) / 180,
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

// The title camera sits well above the head's resting line, and on a phone
// it is centred while the body stays angled for the wide-screen camera, so
// the eyes cannot reach it alone. The head turns for everything beyond the
// first few degrees and the eyes cover the rest.
export const HEAD_TURN = {
  lead: (4 * Math.PI) / 180,
  yaw: (30 * Math.PI) / 180,
  pitch: (24 * Math.PI) / 180,
};

// Angles of the target in an eye bone's rest frame, where the bone points
// down +Y and +Z is up: the yaw about +Z, then pitch about +X, that turn +Y
// toward it. Unclamped; headTurn() and eyeTurn() split them.
export function eyeAngles({ x, y, z }) {
  return { yaw: Math.atan2(-x, y), pitch: Math.atan2(z, Math.hypot(x, y)) };
}

const beyondLead = (angle, limit) =>
  clamp(angle - clamp(angle, -HEAD_TURN.lead, HEAD_TURN.lead), -limit, limit);
export const headTurn = ({ yaw, pitch }) => ({
  yaw: beyondLead(yaw, HEAD_TURN.yaw),
  pitch: beyondLead(pitch, HEAD_TURN.pitch),
});

// The eyes' turn given the head's turn already applied. Each eye's yaw and
// pitch axes match the head's, so a head turn subtracts from both; the
// parallax from the eyes sitting off the neck pivot is about a degree at
// title-camera distance.
export const eyeTurn = (angles, head) => ({
  yaw: clamp(angles.yaw - head.yaw, -EYE_LIMIT.yaw, EYE_LIMIT.yaw),
  pitch: clamp(angles.pitch - head.pitch, -EYE_LIMIT.pitch, EYE_LIMIT.pitch),
});
