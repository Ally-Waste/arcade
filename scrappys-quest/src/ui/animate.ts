import type { Actor } from '../engine/types';
import type { Pose } from './rig-sprite';

// Procedural animation: every pose comes from the actor's state and action timing, so the
// art always matches the simulation. Poses are written for right-facing art.

const sin = Math.sin;
const ease = (t: number) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;

// The townspeople at HQ: they breathe, look about, blink and fidget, each to its own rhythm (seed).
// Parts a drawing doesn't have are skipped, so one pose serves them all.
export function staffPose(t: number, seed: number): Pose {
  const at = t + seed * 2.3;
  const breath = sin(at * 2.4);
  const lift = -1.6 * breath;
  const torso = { sy: 1 + breath * 0.018 };
  // A short burst every so often: a wave, an ear twitch, a tap on the counter.
  const burst = (every: number, offset: number, length: number) => {
    const p = (at + offset) % every;
    return p < length ? sin((p / length) * Math.PI) : 0;
  };
  const wave = burst(7, 0, 1.4);
  const sip = burst(9, 4, 1.8);
  const twitch = burst(5, 2, 0.5);
  const tap = burst(6, 1, 0.9);
  const eyes = (at * 1.1) % 3.7 < 0.13 ? 1 : 0;
  const head = { rot: sin(at * 0.9) * 2.5, dy: lift };
  const sparkle = (n: number) => ({ sx: 0.75 + 0.25 * sin(at * 3 + n * 2), sy: 0.75 + 0.25 * sin(at * 3 + n * 2) });
  return {
    parts: {
      body: torso,
      chest: torso,
      head,
      blink: { ...head, sx: eyes, sy: eyes },
      armBack: { dy: lift, rot: sin(at * 1.7) * 2 + wave * sin(at * 11) * 9 },
      armFront: { dy: lift, rot: sin(at * 1.4 + 1) * 2 - sip * 7 },
      tail: { rot: sin(at * 3.1) * 7 },
      earBack: { dy: lift, rot: sin(at * 0.9) * 2.5 - twitch * 9 },
      earFront: { dy: lift, rot: sin(at * 0.9) * 2.5 + twitch * 6 },
      paws: { dy: -4 * tap * Math.abs(sin(at * 9)) },
      sparkle1: sparkle(1),
      sparkle2: sparkle(2),
      sparkle3: sparkle(3),
    },
  };
}

function idle(t: number): Pose {
  const b = sin(t * 3.2);
  return {
    root: { sy: 1 + b * 0.015, sx: 1 - b * 0.008 },
    parts: {
      head: { rot: b * 2 },
      headHurt: { rot: b * 2 },
      face: { dy: b * 1.5 },
      faceHurt: { dy: b * 1.5 },
      armFront: { rot: -4 + b * 3 },
      armBack: { rot: 4 - b * 3 },
      tail: { rot: sin(t * 2.1) * 6 },
      lid: { rot: sin(t * 2.6) * 2 },
    },
  };
}

function walk(t: number, rate: number): Pose {
  const p = t * rate;
  const s = sin(p);
  return {
    root: { dy: -Math.abs(sin(p)) * 10, rot: s * 2 },
    parts: {
      legFront: { rot: s * 30 },
      legBack: { rot: -s * 30 },
      armFront: { rot: -s * 24 },
      armBack: { rot: s * 24 },
      head: { rot: s * 2 },
      headHurt: { rot: s * 2 },
      tail: { rot: sin(p * 0.5) * 12 },
      lid: { rot: Math.abs(s) * -6 },
      extra: { rot: s * 6 },
    },
  };
}

// Wind-up until the hit lands, then strike and follow through.
function swing(a: Actor, windupRot: number, strikeRot: number, lean: number): Pose {
  const act = a.action;
  if (!act) return idle(a.stateTime);
  const t = a.stateTime;
  const hit = Math.max(0.05, act.impactAt);
  let rot: number;
  let body: number;
  if (t < hit * 0.75) {
    const k = ease(t / (hit * 0.75));
    rot = windupRot * k;
    body = -lean * 0.4 * k;
  } else if (t < hit + 0.06) {
    const k = ease((t - hit * 0.75) / (hit * 0.25 + 0.06));
    rot = windupRot + (strikeRot - windupRot) * k;
    body = lean * k;
  } else {
    const k = ease((t - hit - 0.06) / Math.max(0.05, act.duration - hit - 0.06));
    rot = strikeRot * (1 - k);
    body = lean * (1 - k);
  }
  return {
    root: { rot: body },
    parts: {
      armFront: { rot },
      armBack: { rot: -rot * 0.3 + 10 },
      legFront: { rot: -8 },
      legBack: { rot: 10 },
      tail: { rot: -body * 2 },
      lid: { rot: rot * 0.15 },
      extra: { dx: Math.max(0, -rot / Math.abs(strikeRot || 1)) * 120 },
    },
  };
}

// Casting: both arms rise, then thrust toward the target.
function cast(a: Actor): Pose {
  const act = a.action;
  if (!act) return idle(a.stateTime);
  const t = a.stateTime;
  const hit = Math.max(0.05, act.impactAt);
  const up = t < hit ? ease(t / hit) : 1 - ease((t - hit) / Math.max(0.05, act.duration - hit));
  const thrust = t >= hit ? 1 - ease((t - hit) / 0.2) : 0;
  return {
    root: { rot: -3 * up + 4 * thrust, dy: -6 * up },
    parts: {
      armFront: { rot: -130 * up + 40 * thrust },
      armBack: { rot: -110 * up },
      tail: { rot: 15 * up },
      legFront: { rot: -6 * up },
      legBack: { rot: 8 * up },
    },
  };
}

// A skill's beats: wind-up until the hit lands, a quick snap just after, then recovery.
function beats(a: Actor) {
  const act = a.action;
  const t = a.stateTime;
  const hit = Math.max(0.05, act?.impactAt ?? 0.3);
  const dur = Math.max(hit + 0.05, act?.duration ?? 0.6);
  return {
    t,
    wind: t < hit ? ease(t / hit) : 1,
    snap: t >= hit ? 1 - ease((t - hit) / 0.2) : 0,
    rest: t >= hit ? ease((t - hit) / (dur - hit)) : 0,
    after: t >= hit,
  };
}

// Each of the hero's skills moves differently.
function heroSkill(a: Actor): Pose | null {
  const b = beats(a);
  const { t, wind, snap, rest, after } = b;
  const hold = after ? 1 - rest : wind;
  switch (a.action?.skill) {
    // Valet, Pitch In.
    case 'bagToss': {
      // Overhand throw: arm cocks back, then whips through.
      const arm = after ? -120 * (1 - rest) + 10 * rest : 75 * wind;
      return { root: { rot: after ? 8 * snap : -6 * wind }, parts: { armFront: { rot: arm }, armBack: { rot: -35 * hold }, legFront: { rot: -10 * hold }, legBack: { rot: 10 * hold }, tail: { rot: 10 * hold } } };
    }
    case 'cardboardBreakdown': {
      // Two-handed underhand lob: crouch with the box low, then heave it up and over.
      const arms = after ? -150 * (1 - rest) : 45 * wind;
      return { root: { dy: after ? -12 * snap : 8 * wind, sy: after ? 1 + 0.05 * snap : 1 - 0.06 * wind }, parts: { armFront: { rot: arms }, armBack: { rot: arms * 0.9 }, legFront: { rot: -12 * hold }, legBack: { rot: 14 * hold }, tail: { rot: 18 * hold } } };
    }
    case 'rollingTote': {
      // Bowling: wind back, then a deep lunge with the arm sweeping low and forward.
      const lunge = after ? 1 - rest : 0;
      return {
        root: { rot: after ? 14 * lunge : -5 * wind, dy: 8 * lunge },
        parts: { armFront: { rot: after ? -70 * lunge : 85 * wind }, armBack: { rot: 30 * lunge }, legFront: { rot: -32 * lunge }, legBack: { rot: 28 * lunge }, tail: { rot: -20 * lunge } },
      };
    }
    case 'fullRoute': {
      // Calling every door at once: both arms up and waving, with little hops.
      const wave = Math.sin(t * 18) * 14 * hold;
      return { root: { dy: -12 * Math.abs(Math.sin(t * 9)) * hold }, parts: { armFront: { rot: -160 * hold + wave }, armBack: { rot: -150 * hold - wave }, tail: { rot: 20 * hold }, head: { rot: -6 * hold }, headHurt: { rot: -6 * hold } } };
    }
    // Valet, Cart Crew.
    case 'valetCart': {
      // Waving a cart over: one arm up, waving side to side.
      const wave = Math.sin(t * 15) * 24 * hold;
      return { root: { rot: -3 * hold }, parts: { armFront: { rot: -150 * hold + wave }, armBack: { rot: 18 * hold }, head: { rot: 6 * hold }, headHurt: { rot: 6 * hold }, tail: { rot: Math.sin(t * 8) * 10 } } };
    }
    case 'beepBeep': {
      // Point at the target and honk: arm thrust out, a bounce on the beep.
      const bounce = after ? Math.abs(Math.sin((t - (a.action?.impactAt ?? 0)) * 22)) * snap : 0;
      return { root: { rot: 6 * hold, sy: 1 + 0.06 * bounce, dy: -6 * bounce }, parts: { armFront: { rot: -95 * hold }, armBack: { rot: 20 * hold }, head: { rot: -8 * hold }, headHurt: { rot: -8 * hold }, tail: { rot: 14 * bounce } } };
    }
    // Tech, Heavy Lifting.
    case 'heavyLift': {
      // Lift with your legs: squat with the tool high overhead, then a full-body slam.
      const slam = after ? 1 - rest : 0;
      return {
        root: { dy: after ? -4 * snap : 14 * wind, sy: after ? 1 + 0.08 * snap : 1 - 0.1 * wind, rot: after ? 18 * slam : -6 * wind },
        parts: { armFront: { rot: after ? 50 * slam : -175 * wind }, armBack: { rot: after ? 35 * slam : -160 * wind }, legFront: { rot: -22 * hold }, legBack: { rot: 22 * hold }, tail: { rot: after ? -24 * slam : 16 * wind } },
      };
    }
    case 'sweep': {
      // A low, wide push-broom arc with the whole body turning into it.
      const arm = after ? -70 * (1 - rest) : 100 * wind;
      return { root: { rot: after ? 9 * snap : -7 * wind, sx: after ? 1 : 1 - 0.1 * wind, dy: 4 * hold }, parts: { armFront: { rot: arm }, armBack: { rot: arm * 0.8 }, legFront: { rot: -18 * hold }, legBack: { rot: 16 * hold }, tail: { rot: after ? 28 * snap : -14 * wind } } };
    }
    case 'breakItDown': {
      // Steel-toe stomp: knee up high, then down hard with a squash.
      const up = after ? 0 : wind;
      const squash = after ? snap : 0;
      return { root: { dy: -18 * up + 6 * squash, sy: 1 - 0.12 * squash, sx: 1 + 0.06 * squash }, parts: { legFront: { rot: -75 * up }, legBack: { rot: 8 * up }, armFront: { rot: -60 * up + 35 * squash }, armBack: { rot: -45 * up + 30 * squash }, tail: { rot: 22 * up - 10 * squash } } };
    }
    case 'binToss': {
      // Two-handed heave: lean back with the bin overhead, then hurl it forward.
      const heave = after ? 1 - rest : 0;
      return { root: { rot: after ? 12 * heave : -10 * wind }, parts: { armFront: { rot: after ? -60 * heave : -200 * wind }, armBack: { rot: after ? -50 * heave : -190 * wind }, legFront: { rot: -16 * hold }, legBack: { rot: 18 * hold }, tail: { rot: 18 * hold } } };
    }
    case 'dollyDash': {
      // Charging behind a hand truck: low and forward, legs pumping, then a shove.
      const run = Math.sin(t * 38) * 34 * (after ? 0 : 1);
      return { root: { rot: after ? 18 * (1 - rest) : 16, dy: -Math.abs(Math.sin(t * 38)) * 6 }, parts: { armFront: { rot: after ? -110 * (1 - rest) : -75 }, armBack: { rot: after ? -95 * (1 - rest) : -65 }, legFront: { rot: run }, legBack: { rot: -run }, tail: { rot: -25 * hold } } };
    }
    // Tech, Safety First.
    case 'toolboxTalk': {
      // A safety talk: megaphone up to the mouth, chest puffed, a little shake on the words.
      const talk = after ? Math.sin(t * 40) * 2 * (1 - rest) : 0;
      return { root: { dx: talk, sx: 1 + 0.05 * hold, sy: 1 + 0.05 * hold, rot: -3 * hold }, parts: { armFront: { rot: -120 * hold }, armBack: { rot: 22 * hold }, head: { rot: -5 * hold }, headHurt: { rot: -5 * hold } } };
    }
    case 'allStop': {
      // "All stop!": lean back, then thrust a flat hand out with a shake.
      const shake = after ? Math.sin(t * 50) * 3 * snap : 0;
      return { root: { rot: after ? 8 * (1 - rest) : -9 * wind, dx: shake }, parts: { armFront: { rot: after ? -92 * (1 - rest) : 35 * wind }, armBack: { rot: 25 * hold }, legFront: { rot: -14 * hold }, legBack: { rot: 14 * hold } } };
    }
    default:
      return null;
  }
}

function spin(t: number): Pose {
  return { root: { sx: Math.cos(t * 30), dy: -8 }, parts: { armFront: { rot: -95 }, armBack: { rot: -80 }, legFront: { rot: -12 }, legBack: { rot: 12 } } };
}

function hurt(t: number): Pose {
  const k = 1 - ease(t / 0.3);
  return { hurt: true, root: { rot: 10 * k + 2, dx: -6 * k }, parts: { armFront: { rot: 45 * k }, armBack: { rot: 35 * k }, head: { rot: 8 }, headHurt: { rot: 8 }, tail: { rot: 12 * k } } };
}

function stunned(t: number): Pose {
  const w = sin(t * 9);
  return { hurt: true, root: { rot: w * 6 }, parts: { head: { rot: w * 8 }, headHurt: { rot: w * 8 }, armFront: { rot: 30 }, armBack: { rot: 25 } } };
}

function down(t: number): Pose {
  const k = ease(t / 0.35);
  return { hurt: true, root: { rot: -88 * k, dy: -18 * k }, parts: { armFront: { rot: -60 * k }, armBack: { rot: -40 * k }, legFront: { rot: -20 }, legBack: { rot: 15 }, tail: { rot: 20 } } };
}

// Monster moves: a shaky wind-up tell, then the move.
function monsterMove(a: Actor): Pose {
  const act = a.action;
  if (!act) return idle(a.stateTime);
  const t = a.stateTime;
  if (!act.impacted && t < act.impactAt) {
    const k = t / Math.max(0.05, act.impactAt);
    return {
      root: { dx: sin(t * 60) * 4 * k, rot: -6 * k, sy: 1 - 0.05 * k },
      parts: { lid: { rot: -35 * k }, armFront: { rot: 50 * k }, armBack: { rot: 30 * k }, extra: { dx: -20 * k }, head: { rot: -10 * k }, headHurt: { rot: -10 * k } },
    };
  }
  return swing(a, 45, -100, 7);
}

export function poseFor(a: Actor, isHero: boolean): Pose {
  const t = a.stateTime;
  switch (a.state) {
    case 'walk':
      return walk(t + a.id * 0.4, isHero ? 13 : 10);
    case 'attack':
      if (!isHero) return a.ai?.mode === 'charge' ? walk(t, 26) : monsterMove(a);
      return heroSkill(a) ?? swing(a, 50, -110, 7);
    case 'cast':
      return (isHero && heroSkill(a)) || cast(a);
    case 'channel':
      return isHero ? spin(t) : walk(t, 26);
    case 'hurt':
      return hurt(t);
    case 'stunned':
      return stunned(t);
    case 'dead':
      return down(t);
    case 'idle':
    default:
      return idle(t + a.id * 0.7);
  }
}
