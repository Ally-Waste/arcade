export const BODY_CONFIG = {
  // Image width / height. Landmark x and y are normalized separately, so x is
  // scaled by this before any distance is taken.
  aspect: 16 / 9,
  minVisibility: 0.5,
  calibrationMs: 1000,
  calibrationStillness: 0.04,
  laneEnter: 0.9,
  laneExit: 0.55,
  jumpVelocity: 2,
  jumpMinLift: -0.25,
  jumpAirLift: 0.12,
  jumpRefractoryMs: 500,
  duckEnter: 0.45,
  duckExit: 0.2,
  duckRecoveryMs: 300,
  velocityWindowMs: 66,
  smoothing: true,
  minCutoff: 2,
  beta: 3,
  dCutoff: 3,
  laneOnset: 0.15,
  jumpOnset: 0.6,
  duckOnset: 0.08,
  restSpeed: 0.3,
  lostResetMs: 400,
  handsUpLift: 0.45,
  handsUpMs: 500,
  lockRadius: 1,
  lockSize: 1.3,
  awayMs: 1000,
};

const L_SHOULDER = 11,
  R_SHOULDER = 12,
  L_WRIST = 15,
  R_WRIST = 16,
  L_HIP = 23,
  R_HIP = 24;

export function measurePose(landmarks, { aspect, minVisibility }) {
  if (!landmarks) return null;
  const ls = landmarks[L_SHOULDER],
    rs = landmarks[R_SHOULDER],
    lh = landmarks[L_HIP],
    rh = landmarks[R_HIP];
  if (
    [ls, rs, lh, rh].some(
      (p) => !p || (p.visibility ?? 1) < minVisibility,
    )
  )
    return null;
  const shoulderX = ((ls.x + rs.x) / 2) * aspect,
    shoulderY = (ls.y + rs.y) / 2,
    hipX = ((lh.x + rh.x) / 2) * aspect,
    hipY = (lh.y + rh.y) / 2;
  return {
    hipX,
    hipY,
    shoulderY,
    shoulderWidth: Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y),
    torso: Math.hypot(shoulderX - hipX, shoulderY - hipY),
  };
}

export class OneEuroFilter {
  constructor({ minCutoff, beta, dCutoff }) {
    Object.assign(this, { minCutoff, beta, dCutoff });
    this.reset();
  }
  reset() {
    this.x = this.dx = this.t = null;
  }
  filter(value, t) {
    if (this.t === null) {
      this.x = value;
      this.dx = 0;
      this.t = t;
      return value;
    }
    const dt = Math.max(1e-3, (t - this.t) / 1000);
    this.t = t;
    const alpha = (cutoff) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    const rawDx = (value - this.x) / dt;
    this.dx += alpha(this.dCutoff) * (rawDx - this.dx);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dx);
    this.x += alpha(cutoff) * (value - this.x);
    return this.x;
  }
}

class Channel {
  constructor(config) {
    this.config = config;
    this.filter = new OneEuroFilter(config);
    this.reset();
  }
  reset() {
    this.filter.reset();
    this.history = [];
    this.rawHistory = [];
    this.value = this.velocity = this.rawVelocity = 0;
  }
  push(raw, t) {
    const { smoothing, velocityWindowMs } = this.config;
    this.value = smoothing ? this.filter.filter(raw, t) : raw;
    this.velocity = slope(this.history, this.value, t, velocityWindowMs);
    this.rawVelocity = slope(this.rawHistory, raw, t, velocityWindowMs);
    this.raw = raw;
  }
}

function slope(history, value, t, windowMs) {
  history.push({ value, t });
  while (history.length > 2 && t - history[1].t >= windowMs) history.shift();
  const first = history[0];
  return t > first.t ? ((value - first.value) / (t - first.t)) * 1000 : 0;
}

class Onset {
  constructor() {
    this.t = null;
  }
  update(active, t) {
    if (!active) this.t = null;
    else if (this.t === null) this.t = t;
  }
  lag(t) {
    return t - (this.t ?? t);
  }
}

const laneOf = (offset, lane, { laneEnter, laneExit }) => {
  const leftEdge = lane === 0 ? -laneExit : -laneEnter;
  const rightEdge = lane === 2 ? laneExit : laneEnter;
  if (offset < leftEdge) return 0;
  if (offset > rightEdge) return 2;
  return 1;
};

export class BodyDetector {
  constructor(overrides = {}) {
    this.config = { ...BODY_CONFIG, ...overrides };
    this.lateral = new Channel(this.config);
    this.lift = new Channel(this.config);
    this.drop = new Channel(this.config);
    this.handsSince = null;
    this.handsFired = false;
    this.calibrate();
  }
  calibrate() {
    this.phase = "calibrating";
    this.calibration = null;
    this.samples = [];
    this.lane = 1;
    this.ducked = false;
    this.lastJumpT = this.duckEndT = -Infinity;
    this.lastSeenT = null;
    this.restOffset = 0;
    this.onsets = { lane: new Onset(), jump: new Onset(), duck: new Onset() };
    for (const channel of [this.lateral, this.lift, this.drop]) channel.reset();
  }
  syncLane(lane) {
    this.lane = lane;
  }
  get calibrationProgress() {
    if (this.phase !== "calibrating") return 1;
    const s = this.samples;
    return s.length < 2
      ? 0
      : Math.min(1, (s.at(-1).t - s[0].t) / this.config.calibrationMs);
  }
  get handsUpProgress() {
    return this.handsSince === null || this.handsFired
      ? 0
      : Math.min(1, (this.lastT - this.handsSince) / this.config.handsUpMs);
  }
  update({ t, landmarks }) {
    const pose = measurePose(landmarks, this.config);
    this.visible = Boolean(pose);
    this.lastT = t;
    if (!pose) {
      if (this.phase === "calibrating") this.samples = [];
      this.handsSince = null;
      this.handsFired = false;
      return [];
    }
    let events = [];
    if (this.phase === "calibrating") this.collect(pose, t);
    else {
      if (this.lastSeenT !== null && t - this.lastSeenT > this.config.lostResetMs)
        for (const channel of [this.lateral, this.lift, this.drop]) channel.reset();
      this.lastSeenT = t;
      events = this.track(pose, t);
    }
    return [...events, ...this.watchHands(landmarks, pose, t)];
  }
  watchHands(landmarks, pose, t) {
    const { handsUpLift, handsUpMs, minVisibility } = this.config;
    const up = [landmarks[L_WRIST], landmarks[R_WRIST]].every(
      (w) =>
        w &&
        (w.visibility ?? 1) >= minVisibility &&
        (pose.shoulderY - w.y) / pose.torso > handsUpLift,
    );
    if (!up) {
      this.handsSince = null;
      this.handsFired = false;
      return [];
    }
    this.handsSince ??= t;
    if (this.handsFired || this.phase !== "tracking" || t - this.handsSince < handsUpMs)
      return [];
    this.handsFired = true;
    return [{ type: "start", t, lag: t - this.handsSince }];
  }
  collect(pose, t) {
    const { calibrationMs, calibrationStillness } = this.config;
    this.samples.push({ ...pose, t });
    const s = this.samples;
    const torso = mean(s, "torso");
    const spread = (key) => {
      const m = mean(s, key);
      return Math.sqrt(s.reduce((sum, p) => sum + (p[key] - m) ** 2, 0) / s.length);
    };
    if (Math.max(spread("hipX"), spread("hipY")) > calibrationStillness * torso) {
      this.samples = [{ ...pose, t }];
      return;
    }
    if (t - s[0].t < calibrationMs) return;
    this.calibration = {
      hipX: mean(s, "hipX"),
      hipY: mean(s, "hipY"),
      shoulderY: mean(s, "shoulderY"),
      shoulderWidth: mean(s, "shoulderWidth"),
      torso,
      t,
    };
    this.phase = "tracking";
    this.samples = [];
  }
  track(pose, t) {
    const c = this.config,
      cal = this.calibration;
    // Mirrored: the camera sees the player's left on the image's right.
    this.lateral.push((cal.hipX - pose.hipX) / cal.shoulderWidth, t);
    this.lift.push((cal.hipY - pose.hipY) / cal.torso, t);
    this.drop.push((pose.shoulderY - cal.shoulderY) / cal.torso, t);
    const events = [];
    const emit = (type, onset, extra) =>
      events.push({ type, t, lag: onset.lag(t), ...extra });

    const offset = this.lateral.value;
    if (Math.abs(this.lateral.rawVelocity) < c.restSpeed)
      this.restOffset = this.lateral.raw;
    this.onsets.lane.update(
      Math.abs(this.lateral.raw - this.restOffset) > c.laneOnset,
      t,
    );
    const target = laneOf(offset, this.lane, c);
    while (this.lane !== target) {
      const type = target < this.lane ? "left" : "right";
      this.lane += type === "left" ? -1 : 1;
      emit(type, this.onsets.lane, { lane: this.lane, offset });
    }

    const drop = this.drop.value;
    this.onsets.duck.update(this.drop.raw > c.duckOnset, t);
    if (this.ducked && drop < c.duckExit) {
      this.ducked = false;
      this.duckEndT = t;
    }
    if (
      !this.ducked &&
      drop > c.duckEnter &&
      t - this.lastJumpT > c.jumpRefractoryMs
    ) {
      this.ducked = true;
      emit("slide", this.onsets.duck, { drop });
    }

    const lift = this.lift.value,
      rising = this.lift.velocity;
    this.onsets.jump.update(this.lift.rawVelocity > c.jumpOnset, t);
    const standingUpFromDuck = this.ducked || t - this.duckEndT < c.duckRecoveryMs;
    const liftNeeded = standingUpFromDuck ? c.jumpAirLift : c.jumpMinLift;
    if (
      rising > c.jumpVelocity &&
      lift > liftNeeded &&
      t - this.lastJumpT > c.jumpRefractoryMs
    ) {
      this.lastJumpT = t;
      emit("jump", this.onsets.jump, { velocity: rising, lift });
    }
    return events;
  }
  get signals() {
    return {
      offset: this.lateral.value,
      lift: this.lift.value,
      drop: this.drop.value,
      rising: this.lift.velocity,
    };
  }
}

const mean = (items, key) =>
  items.reduce((sum, item) => sum + item[key], 0) / items.length;

export function lockPlayer(lock, poses, t, config) {
  const people = poses
    .map((landmarks) => ({ landmarks, pose: measurePose(landmarks, config) }))
    .filter((p) => p.pose);
  const follow = (p, isNew) => ({ lock: { ...p.pose, t }, landmarks: p.landmarks, isNew });
  if (lock) {
    const { lockRadius, lockSize, awayMs } = config;
    const distance = (p) => Math.hypot(p.pose.hipX - lock.hipX, p.pose.hipY - lock.hipY);
    const sameSize = (p) =>
      Math.max(
        p.pose.shoulderWidth / lock.shoulderWidth,
        lock.shoulderWidth / p.pose.shoulderWidth,
      ) <= lockSize;
    const same = people
      .filter((p) => distance(p) <= lockRadius * lock.shoulderWidth && sameSize(p))
      .sort((a, b) => distance(a) - distance(b))[0];
    if (same) return follow(same, false);
    if (t - lock.t <= awayMs) return { lock, landmarks: null, isNew: false };
  }
  const nearest = people.sort((a, b) => b.pose.torso - a.pose.torso)[0];
  return nearest ? follow(nearest, true) : { lock: null, landmarks: null, isNew: false };
}

export class BodyPilot {
  constructor(overrides = {}) {
    this.detector = new BodyDetector(overrides);
    this.config = this.detector.config;
    this.lock = null;
    this.player = null;
    this.state = null;
    this.awaySince = null;
    this.pausedAway = false;
    this.wasTracked = false;
  }
  update({ t, poses, game }) {
    const d = this.detector;
    const found = lockPlayer(this.lock, poses, t, this.config);
    const newPlayer = found.isNew;
    this.lock = found.lock;
    this.player = found.landmarks;
    const entering = game.state !== this.state;
    this.state = game.state;
    const between = game.state === "ready" || game.state === "over";
    if (newPlayer || (entering && between)) d.calibrate();
    const events = d.update({ t, landmarks: this.player });
    this.awaySince = d.visible ? null : (this.awaySince ?? t);

    if (between) {
      if (d.phase === "tracking" && d.lane !== 1) d.calibrate();
      return events.some((e) => e.type === "start") ? ["start"] : [];
    }
    if (game.state === "paused") {
      if (!this.pausedAway || d.phase !== "tracking" || !d.visible) return [];
      this.pausedAway = false;
      return ["pause"];
    }
    if (game.state !== "running") return [];
    if (entering) this.wasTracked = false;
    this.pausedAway = false;
    const tracking = d.phase === "tracking" && d.visible;
    if (tracking) this.wasTracked = true;
    const away = this.awaySince !== null && t - this.awaySince > this.config.awayMs;
    if (this.wasTracked && (away || newPlayer)) {
      this.pausedAway = true;
      d.calibrate();
      return ["pause"];
    }
    if (!tracking) return [];
    const actions = events
      .filter((e) => e.type === "jump" || e.type === "slide")
      .map((e) => e.type);
    for (let lane = game.lane; lane !== d.lane; lane += Math.sign(d.lane - lane))
      actions.push(d.lane < lane ? "left" : "right");
    return actions;
  }
  get prompt() {
    const d = this.detector,
      waiting = this.state === "ready" || this.state === "over";
    if (!waiting && !(this.state === "paused" && this.pausedAway)) return null;
    if (!d.visible || d.phase === "calibrating")
      return { cue: "stand", progress: d.visible ? d.calibrationProgress : 0 };
    return { cue: "hands", progress: d.handsUpProgress };
  }
}
