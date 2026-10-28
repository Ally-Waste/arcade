// The sound effects, synthesized in code: every one is a function from a seed to samples. The page renders the
// whole bank once after it loads (about 60 ms), and node renders the same samples for the tests. Nothing here is
// recorded or sampled.
//
// SOUNDS is the mix sheet as well as the registry: `peak` is the level each sound is normalized to before the cue's
// gain, `duck` marks the sounds the engine and music dip under, and `loop` would mark a sustained sound with its loop.

import { SVF, TAU, rng } from "./dsp.js";

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const samples = (sr, seconds) => new Float32Array(Math.round(sr * seconds));

// A struck or dropped body: decaying sines at its modes. partials: [[Hz, decay seconds, gain], ...].
function modal(out, sr, rand, { at = 0, partials, gain = 1, pitch = 1 }) {
  const s0 = Math.round(at * sr);
  for (const [f, decay, g] of partials) {
    const phase = rand() * TAU;
    const w = (TAU * f * pitch) / sr;
    const n = Math.min(out.length - s0, Math.round(decay * 6 * sr));
    const k = Math.exp(-1 / (decay * sr));
    let amp = g * gain;
    for (let i = 0; i < n; i++) {
      const a = i < 48 ? i / 48 : 1;
      out[s0 + i] += Math.sin(phase + w * i) * amp * a;
      amp *= k;
    }
  }
}

// Filtered noise with an attack and an exponential decay, its centre optionally sweeping to `to` Hz.
function noise(out, sr, rand, { at = 0, fc, to = fc, q = 0.7, mode = "bp", attack = 0.002, decay, hold = 0, gain = 1, len }) {
  const s0 = Math.round(at * sr);
  const n = Math.min(out.length - s0, Math.round((len ?? attack + hold + decay * 6) * sr));
  const f = new SVF(sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    if (i % 16 === 0) f.set(fc * (to / fc) ** clamp01(t / (attack + hold + decay * 3)), q);
    f.tick(rand() * 2 - 1);
    const env = t < attack ? t / attack : t < attack + hold ? 1 : Math.exp(-(t - attack - hold) / decay);
    out[s0 + i] += f[mode] * env * gain;
  }
}

// A pitched thud: a sine falling from `from` to `to` Hz, the body of anything heavy landing.
function thud(out, sr, { at = 0, from, to, decay, gain = 1, drive = 1.4 }) {
  const s0 = Math.round(at * sr);
  const n = Math.min(out.length - s0, Math.round(decay * 6 * sr));
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    phase += (to + (from - to) * Math.exp(-t * 28)) / sr;
    const env = Math.min(1, t / 0.0015) * Math.exp(-t / decay);
    out[s0 + i] += Math.tanh(drive * Math.sin(TAU * phase)) * env * gain;
  }
}

// A small hard knock: wood, metal or cardboard, for rattles and debris.
const KNOCK = {
  wood: (out, sr, rand, at, g) => {
    const f = 500 + 700 * rand();
    noise(out, sr, rand, { at, fc: f, q: 5, decay: 0.012, gain: g * 2.2 });
    modal(out, sr, rand, { at, partials: [[f * 0.9, 0.02, g * 0.5]] });
  },
  metal: (out, sr, rand, at, g) => {
    const f = 900 + 1600 * rand();
    modal(out, sr, rand, { at, partials: [[f, 0.06, g * 0.5], [f * 2.31, 0.04, g * 0.3], [f * 3.89, 0.025, g * 0.2]] });
    noise(out, sr, rand, { at, fc: 4000, q: 1, decay: 0.004, gain: g * 0.6 });
  },
  card: (out, sr, rand, at, g) => noise(out, sr, rand, { at, fc: 380 + 260 * rand(), q: 1.2, mode: "lp", decay: 0.014, gain: g * 1.6 }),
};
function knocks(out, sr, rand, { at = 0, count, spread, gain = 1, mix = ["wood", "metal", "card"] }) {
  for (let k = 0; k < count; k++) {
    const kind = mix[Math.floor(rand() * mix.length)];
    KNOCK[kind](out, sr, rand, at + spread * rand() ** 1.6, gain * (0.4 + 0.6 * rand()));
  }
}

// A beep: a soft square through a gentle low-pass, as a dashboard or a back-up alarm makes.
function beep(out, sr, { at = 0, f, len, gain = 1, bright = 3000 }) {
  const s0 = Math.round(at * sr);
  const n = Math.min(out.length - s0, Math.round(len * sr));
  const lp = new SVF(sr).set(bright, 0.7);
  let p = 0;
  for (let i = 0; i < n; i++) {
    p = (p + f / sr) % 1;
    const sq = p < 0.5 ? 1 : -1;
    const env = Math.min(1, i / (0.004 * sr), (n - i) / (0.012 * sr));
    out[s0 + i] += lp.tick(sq * 0.6 + Math.sin(TAU * p) * 0.4) * env * gain;
  }
}

// An FM bell, the house chime (the soundtrack's bell, quieter and shorter).
function bell(out, sr, { at = 0, f, decay = 0.35, gain = 1, index = 2.2 }) {
  const s0 = Math.round(at * sr);
  const n = Math.min(out.length - s0, Math.round(decay * 6 * sr));
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const idx = index * Math.exp(-t * 7);
    out[s0 + i] += Math.sin(TAU * f * t + idx * Math.sin(TAU * f * 3.5 * t)) * Math.min(1, t / 0.001) * Math.exp(-t / decay) * gain;
  }
}

// A dual-tone horn, two square tones a major third apart, buzzy through the horn's bell resonance, sounded in short
// toots: the truck's friendly double toot (420 and 525 Hz) and a car's quick honk (higher, 520 and 650 Hz).
function toots(sr, { tones, beeps }) {
  const end = beeps[beeps.length - 1][1] + 0.05;
  const out = samples(sr, end);
  const bp = new SVF(sr).set(2400, 1.6);
  const lp = new SVF(sr).set(3800, 0.7);
  const body = new SVF(sr).set(600, 1.2);
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const env = beeps.reduce((e, [on, off]) => Math.max(e, Math.min(1, (t - on) / 0.012, (off - t) / 0.025)), 0);
    const a = ((tones[0] * t) % 1) < 0.42 ? 1 : -1;
    const b = ((tones[1] * t) % 1) < 0.38 ? 1 : -1;
    const x = (a * 0.55 + b * 0.45) * Math.max(0, env);
    bp.tick(x);
    body.tick(x);
    out[i] = Math.tanh(lp.tick(bp.bp * 1.4 + body.bp * 0.8) * 1.6);
  }
  return out;
}

// A cable car's bell: a heavy clang, inharmonic partials over 1 kHz ringing long.
function cableBell(out, sr, rand, at) {
  modal(out, sr, rand, { at, partials: [[1047, 0.9, 0.5], [2093, 0.5, 0.25], [2890, 0.35, 0.3], [5650, 0.12, 0.15], [9300, 0.05, 0.08]] });
  noise(out, sr, rand, { at, fc: 3000, q: 1.5, decay: 0.006, gain: 0.5 });
}

export const SOUNDS = {
  // Truck
  thump: {
    variants: 3,
    peak: 0.9,
    render: (sr, rand) => {
      const out = samples(sr, 0.9);
      thud(out, sr, { from: 95, to: 42, decay: 0.16, gain: 1, drive: 2 });
      noise(out, sr, rand, { fc: 240, mode: "lp", decay: 0.06, gain: 1.4 });
      modal(out, sr, rand, { at: 0.004, partials: [[310 + 60 * rand(), 0.12, 0.18], [720 + 90 * rand(), 0.08, 0.12], [1340, 0.05, 0.08]] });
      knocks(out, sr, rand, { at: 0.02, count: 4, spread: 0.2, gain: 0.18, mix: ["metal", "wood"] });
      return out;
    },
  },
  bump: {
    variants: 3,
    peak: 0.7,
    render: (sr, rand) => {
      const out = samples(sr, 0.5);
      thud(out, sr, { from: 160, to: 85, decay: 0.07, gain: 0.8 });
      noise(out, sr, rand, { fc: 1400 + 500 * rand(), to: 700, q: 1.4, decay: 0.05, gain: 0.9 });
      modal(out, sr, rand, { partials: [[520 + 80 * rand(), 0.07, 0.15], [1180, 0.04, 0.1]] });
      return out;
    },
  },
  crunch: {
    variants: 2,
    peak: 0.95,
    render: (sr, rand) => {
      const out = samples(sr, 1.1);
      thud(out, sr, { from: 120, to: 48, decay: 0.2, gain: 1, drive: 2.4 });
      for (let k = 0; k < 9; k++) {
        const at = 0.004 + 0.18 * rand() ** 2;
        noise(out, sr, rand, { at, fc: [900, 2200, 3600][k % 3] * (0.8 + 0.4 * rand()), q: 2.5, decay: 0.02 + 0.03 * rand(), gain: 0.5 + 0.4 * rand() });
      }
      modal(out, sr, rand, { at: 0.005, partials: [[240, 0.25, 0.25], [655, 0.18, 0.2], [1210, 0.12, 0.15], [2730, 0.07, 0.1]] });
      knocks(out, sr, rand, { at: 0.05, count: 7, spread: 0.45, gain: 0.25, mix: ["metal", "wood", "card"] });
      return out;
    },
  },
  // Loose junk in the box. The listener scales its gain by how full the box is.
  rattle: {
    variants: 6,
    peak: 0.5,
    render: (sr, rand) => {
      const out = samples(sr, 0.6);
      knocks(out, sr, rand, { count: 5 + Math.floor(rand() * 5), spread: 0.32, gain: 1 });
      noise(out, sr, rand, { fc: 160, mode: "lp", decay: 0.05, gain: 0.6 });
      return out;
    },
  },
  shift: {
    variants: 2,
    peak: 0.3,
    render: (sr, rand) => {
      const out = samples(sr, 0.35);
      thud(out, sr, { from: 140, to: 70, decay: 0.035, gain: 0.8 });
      KNOCK.metal(out, sr, rand, 0.003, 0.4);
      return out;
    },
  },
  blowoff: {
    variants: 2,
    peak: 0.28,
    render: (sr, rand) => {
      const out = samples(sr, 0.7);
      noise(out, sr, rand, { fc: 3400, to: 1500, q: 1.6, attack: 0.006, decay: 0.11, gain: 1 });
      noise(out, sr, rand, { fc: 7000, mode: "hp", attack: 0.004, decay: 0.05, gain: 0.3 });
      return out;
    },
  },
  airbrake: {
    variants: 2,
    peak: 0.55,
    render: (sr, rand) => {
      const out = samples(sr, 1.4);
      noise(out, sr, rand, { fc: 400, mode: "lp", decay: 0.02, gain: 1.2 });
      noise(out, sr, rand, { at: 0.01, fc: 5200, to: 3600, q: 0.9, attack: 0.004, hold: 0.12, decay: 0.24, gain: 1 });
      noise(out, sr, rand, { at: 0.01, fc: 9000, mode: "hp", attack: 0.004, hold: 0.08, decay: 0.16, gain: 0.35 });
      return out;
    },
  },
  reverse: {
    variants: 1,
    peak: 0.32,
    render: (sr) => {
      const out = samples(sr, 0.5);
      beep(out, sr, { f: 1150, len: 0.42, bright: 4200 });
      return out;
    },
  },
  horn: { variants: 1, peak: 0.6, render: (sr) => toots(sr, { tones: [420, 525], beeps: [[0, 0.11], [0.19, 0.31]] }) },
  honk: { variants: 2, peak: 0.35, render: (sr, rand) => toots(sr, { tones: [520 + 30 * rand(), 650 + 30 * rand()], beeps: [[0, 0.22]] }) },

  // The load. Each kind lands in the box with its own body: a couch is a soft heavy thud, a fridge a metal boom
  // with its shelves rattling, a washer a deeper boom with its drum knocking, a desk a wooden slam. Kinds without
  // their own sound borrow the nearest (cues.js THUNK).
  "load-couch": {
    variants: 2,
    peak: 0.75,
    render: (sr, rand) => {
      const out = samples(sr, 0.9);
      thud(out, sr, { from: 110, to: 58, decay: 0.11, gain: 1, drive: 1.6 });
      noise(out, sr, rand, { fc: 260, mode: "lp", attack: 0.006, decay: 0.07, gain: 1.6 });
      noise(out, sr, rand, { at: 0.05, fc: 320, to: 260, q: 6, attack: 0.03, decay: 0.08, gain: 0.25 });
      knocks(out, sr, rand, { at: 0.03, count: 2, spread: 0.12, gain: 0.25, mix: ["wood"] });
      return out;
    },
  },
  "load-fridge": {
    variants: 2,
    peak: 0.9,
    render: (sr, rand) => {
      const out = samples(sr, 1.4);
      thud(out, sr, { from: 90, to: 50, decay: 0.15, gain: 1, drive: 2.2 });
      modal(out, sr, rand, { partials: [[176, 0.32, 0.35], [412, 0.26, 0.28], [688, 0.2, 0.2], [1131, 0.14, 0.14], [1873, 0.09, 0.1]] });
      noise(out, sr, rand, { fc: 2500, q: 1.2, decay: 0.012, gain: 0.5 });
      knocks(out, sr, rand, { at: 0.05, count: 4, spread: 0.18, gain: 0.25, mix: ["metal"] });
      return out;
    },
  },
  "load-mattress": {
    variants: 2,
    peak: 0.6,
    render: (sr, rand) => {
      const out = samples(sr, 0.8);
      noise(out, sr, rand, { fc: 180, mode: "lp", attack: 0.014, decay: 0.09, gain: 2 });
      thud(out, sr, { from: 80, to: 55, decay: 0.08, gain: 0.5, drive: 1 });
      modal(out, sr, rand, { at: 0.02, partials: [[1180 + 200 * rand(), 0.05, 0.04], [1630, 0.04, 0.03]] });
      return out;
    },
  },
  "load-armchair": {
    variants: 2,
    peak: 0.65,
    render: (sr, rand) => {
      const out = samples(sr, 0.7);
      thud(out, sr, { from: 140, to: 75, decay: 0.08, gain: 1, drive: 1.5 });
      noise(out, sr, rand, { fc: 340, mode: "lp", attack: 0.005, decay: 0.05, gain: 1.2 });
      knocks(out, sr, rand, { at: 0.01, count: 2, spread: 0.08, gain: 0.35, mix: ["wood"] });
      return out;
    },
  },
  "load-dresser": {
    variants: 2,
    peak: 0.75,
    render: (sr, rand) => {
      const out = samples(sr, 0.8);
      thud(out, sr, { from: 170, to: 95, decay: 0.07, gain: 0.9, drive: 1.6 });
      noise(out, sr, rand, { fc: 520, q: 2.8, decay: 0.04, gain: 1.6 });
      modal(out, sr, rand, { partials: [[240, 0.09, 0.25], [530, 0.06, 0.2]] });
      for (const at of [0.045, 0.09, 0.12]) KNOCK.wood(out, sr, rand, at + 0.02 * rand(), 0.4);
      return out;
    },
  },
  "load-tv": {
    variants: 2,
    peak: 0.55,
    render: (sr, rand) => {
      const out = samples(sr, 0.6);
      noise(out, sr, rand, { fc: 1800, q: 4, decay: 0.022, gain: 1.4 });
      thud(out, sr, { from: 220, to: 140, decay: 0.035, gain: 0.5 });
      modal(out, sr, rand, { at: 0.002, partials: [[2650, 0.08, 0.06], [4120, 0.05, 0.04]] });
      return out;
    },
  },
  "load-washer": {
    variants: 2,
    peak: 0.9,
    render: (sr, rand) => {
      const out = samples(sr, 1.3);
      thud(out, sr, { from: 80, to: 46, decay: 0.16, gain: 1, drive: 2.4 });
      modal(out, sr, rand, { partials: [[131, 0.3, 0.4], [297, 0.24, 0.3], [523, 0.16, 0.2], [962, 0.1, 0.12]] });
      noise(out, sr, rand, { fc: 1900, q: 1.4, decay: 0.014, gain: 0.45 });
      knocks(out, sr, rand, { at: 0.06, count: 3, spread: 0.22, gain: 0.3, mix: ["metal"] });
      return out;
    },
  },
  "load-desk": {
    variants: 2,
    peak: 0.75,
    render: (sr, rand) => {
      const out = samples(sr, 0.8);
      thud(out, sr, { from: 150, to: 80, decay: 0.08, gain: 1, drive: 1.7 });
      noise(out, sr, rand, { fc: 440, q: 2.4, decay: 0.045, gain: 1.5 });
      modal(out, sr, rand, { partials: [[205, 0.1, 0.25], [470, 0.07, 0.2]] });
      for (const at of [0.04, 0.1]) KNOCK.wood(out, sr, rand, at + 0.02 * rand(), 0.45);
      return out;
    },
  },
  // The roll-up door rattling up and the bed tipping before the load flies out.
  dump: {
    variants: 1,
    peak: 0.6,
    render: (sr, rand) => {
      const out = samples(sr, 1.4);
      const lp = new SVF(sr).set(900, 1.1);
      let p = 0;
      for (let i = 0; i < Math.round(0.9 * sr); i++) {
        const t = i / sr;
        p = (p + (120 + 60 * Math.min(1, t / 0.6)) / sr) % 1;
        out[i] += lp.tick(2 * p - 1) * Math.min(1, t / 0.05, (0.9 - t) / 0.1) * 0.35;
      }
      for (let k = 0, at = 0; at < 0.7; k++, at += 0.028 + k * 0.0012) KNOCK.metal(out, sr, rand, at, 0.25 * (1 - at));
      noise(out, sr, rand, { at: 0.75, fc: 160, mode: "lp", decay: 0.12, gain: 1 });
      return out;
    },
  },
  // Junk landing on the station floor, one per piece that flies out.
  crash: {
    variants: 4,
    peak: 0.7,
    render: (sr, rand) => {
      const out = samples(sr, 0.9);
      thud(out, sr, { from: 120, to: 55, decay: 0.09, gain: 0.7, drive: 1.8 });
      noise(out, sr, rand, { fc: 1200, to: 500, q: 0.9, decay: 0.06, gain: 1.2 });
      knocks(out, sr, rand, { at: 0.01, count: 6, spread: 0.35, gain: 0.4 });
      return out;
    },
  },

  // Signals. These duck the engine and the music so they are never masked.
  // The last piece of a pile in the box: one bright ding, the stop's payoff.
  ding: {
    variants: 1,
    peak: 0.5,
    render: (sr) => {
      const out = samples(sr, 1.2);
      bell(out, sr, { f: 1567.98, decay: 0.5, gain: 1, index: 1.6 });
      bell(out, sr, { at: 0.004, f: 3135.96, decay: 0.22, gain: 0.25, index: 1.2 });
      return out;
    },
  },
  full: {
    variants: 1,
    peak: 0.55,
    duck: true,
    render: (sr) => {
      const out = samples(sr, 1.6);
      bell(out, sr, { f: 987.77, decay: 0.3, gain: 0.8 });
      bell(out, sr, { at: 0.11, f: 1318.51, decay: 0.45, gain: 1 });
      bell(out, sr, { at: 0.11, f: 1975.53, decay: 0.3, gain: 0.3 });
      return out;
    },
  },
  count: {
    variants: 1,
    peak: 0.45,
    duck: true,
    render: (sr) => {
      const out = samples(sr, 0.3);
      beep(out, sr, { f: 987.77, len: 0.16, bright: 2600 });
      return out;
    },
  },
  go: {
    variants: 1,
    peak: 0.55,
    duck: true,
    render: (sr) => {
      const out = samples(sr, 0.8);
      beep(out, sr, { f: 1318.51, len: 0.5, bright: 3000 });
      beep(out, sr, { f: 1975.53, len: 0.5, bright: 3000, gain: 0.35 });
      return out;
    },
  },
  tick: {
    variants: 1,
    peak: 0.35,
    duck: true,
    render: (sr, rand) => {
      const out = samples(sr, 0.15);
      noise(out, sr, rand, { fc: 2300, q: 7, decay: 0.012, gain: 1.4 });
      modal(out, sr, rand, { partials: [[1760, 0.02, 0.3]] });
      return out;
    },
  },
  "tick-urgent": {
    variants: 1,
    peak: 0.5,
    duck: true,
    render: (sr, rand) => {
      const out = samples(sr, 0.4);
      noise(out, sr, rand, { fc: 2900, q: 7, decay: 0.012, gain: 1.4 });
      modal(out, sr, rand, { partials: [[2093, 0.025, 0.3]] });
      thud(out, sr, { from: 90, to: 55, decay: 0.06, gain: 0.6 });
      noise(out, sr, rand, { at: 0.16, fc: 2100, q: 7, decay: 0.01, gain: 0.7 });
      return out;
    },
  },
  "combo-up": {
    variants: 1,
    peak: 0.45,
    duck: true,
    render: (sr) => {
      const out = samples(sr, 0.6);
      bell(out, sr, { f: 659.25, decay: 0.09, gain: 0.6, index: 1.4 });
      bell(out, sr, { at: 0.06, f: 1318.51, decay: 0.16, gain: 1, index: 1.8 });
      return out;
    },
  },
  "combo-down": {
    variants: 1,
    peak: 0.25,
    render: (sr) => {
      const out = samples(sr, 0.4);
      bell(out, sr, { f: 987.77, decay: 0.06, gain: 1, index: 1 });
      bell(out, sr, { at: 0.07, f: 659.25, decay: 0.1, gain: 0.7, index: 1 });
      return out;
    },
  },
  "combo-lost": {
    variants: 1,
    peak: 0.35,
    duck: true,
    render: (sr) => {
      const out = samples(sr, 0.7);
      [987.77, 783.99, 659.25].forEach((f, k) => bell(out, sr, { at: k * 0.07, f, decay: 0.09, gain: 1 - k * 0.2, index: 1.2 }));
      return out;
    },
  },

  // The city.
  "cable-bell": {
    variants: 2,
    peak: 0.5,
    render: (sr, rand) => {
      const out = samples(sr, 2.4);
      cableBell(out, sr, rand, 0);
      cableBell(out, sr, rand, 0.32 + 0.04 * rand());
      return out;
    },
  },
};

// Renders one sound's variants at `sr`: [{ data: Float32Array, loop?: [start, end] }], each normalized to the
// sound's peak. The seed is the sound's name and variant, so the bank is the same every time.
export function renderSound(name, sr) {
  const sound = SOUNDS[name];
  const clips = [];
  for (let v = 0; v < sound.variants; v++) {
    let seed = 2166136261;
    for (const c of `${name}:${v}`) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
    const made = sound.render(sr, rng(seed));
    const clip = made.data ? made : { data: made };
    let peak = 0;
    for (const x of clip.data) peak = Math.max(peak, Math.abs(x));
    const g = peak ? sound.peak / peak : 0;
    const n = clip.data.length;
    const fade = clip.loop ? 0 : Math.round(0.01 * sr);
    for (let i = 0; i < n; i++) clip.data[i] *= g * Math.min(1, (n - i) / (fade || 1));
    clips.push(clip);
  }
  return clips;
}

export const renderBank = (sr) => Object.fromEntries(Object.keys(SOUNDS).map((name) => [name, renderSound(name, sr)]));
