// Made-up hands for testing the wheel without a camera. Positions are as the
// driver sees them in the mirror (x 0 left, 1 right; y 0 top, 1 bottom);
// landmarks come out the way the pose model reports them, unmirrored.

const POINTS = 33;
const [LEFT_ELBOW, RIGHT_ELBOW, LEFT_WRIST, RIGHT_WRIST] = [13, 14, 15, 16];

// Clock positions for the right hand: 3 is level, 6 is a quarter turn right
// (clockwise), 12 a quarter turn left. The left hand is always opposite.
export const clock = (hour) => ((hour - 3) * Math.PI) / 6;

// Both hands on a wheel turned `angle` radians clockwise from level.
// `lost` is a hand the model has lost sight of: "left" or "right". It is
// reported unsure, and somewhere it is not.
export function hands(angle, { cx = 0.5, cy = 0.45, r = 0.16, visibility = 0.95, jitter = 0, rand = Math.random, aspect = 4 / 3, lost = null } = {}) {
  const lm = Array.from({ length: POINTS }, () => ({ x: 0.5, y: 0.5, visibility: 0.9 }));
  const n = () => (rand() * 2 - 1) * jitter;
  const put = (i, x, y, v = visibility) => (lm[i] = { x: 1 - (x + n()), y: y + n(), visibility: v });
  const dx = Math.cos(angle) * r;
  const dy = Math.sin(angle) * r * aspect; // the picture is wider than it is tall
  const stray = () => (rand() - 0.5) * 0.3;
  if (lost === "left") put(LEFT_WRIST, cx - dx + stray(), cy - dy + stray(), 0.38);
  else put(LEFT_WRIST, cx - dx, cy - dy);
  if (lost === "right") put(RIGHT_WRIST, cx + dx + stray(), cy + dy + stray(), 0.38);
  else put(RIGHT_WRIST, cx + dx, cy + dy, lost ? 0.56 : visibility);
  // Elbows hang below and outside the shoulders, wherever the wrists are.
  put(LEFT_ELBOW, cx - 0.2, cy + 0.2, 0.9);
  put(RIGHT_ELBOW, cx + 0.2, cy + 0.2, 0.9);
  return lm;
}

// Arms at the driver's sides: the model still guesses wrists, low and unsure.
export function handsDown() {
  const lm = hands(0, { cy: 0.93, r: 0.22, visibility: 0.3 });
  return lm;
}

// Play a script of [seconds, angleAt(t) | null for hands down] through a
// tracker at the camera's 30 frames a second. Returns one sample per frame.
export function play(tracker, script, { fps = 30, start = 1000, ...opts } = {}) {
  const out = [];
  let now = start;
  for (const [seconds, pose] of script) {
    const frames = Math.round(seconds * fps);
    for (let i = 0; i < frames; i++) {
      const u = frames > 1 ? i / (frames - 1) : 1;
      const angle = typeof pose === "function" ? pose(u) : pose;
      const o = typeof opts.lost === "function" ? { ...opts, lost: opts.lost(angle) } : opts;
      tracker.read(angle === null ? handsDown() : hands(angle, o), now);
      out.push({ t: (now - start) / 1000, steer: tracker.steer, status: tracker.status, angle: tracker.angle });
      now += 1000 / fps;
    }
  }
  return out;
}

export const sweep = (from, to) => (u) => from + (to - from) * u;
