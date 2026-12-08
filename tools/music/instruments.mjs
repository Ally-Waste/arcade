import { SR, Osc, SVF, mtof, cents } from "./dsp.mjs";

const TAU = Math.PI * 2;

// Every voice writes into a stereo track buffer: voice(out, ev, ctx). A
// buffer marked `wrap` is one loop, and writes past its end wrap around.
// ev: { t, dur, vel, midi | notes, ...params } with t and dur in seconds.
// ctx: { rand(), auto(name, seconds) } so filter sweeps follow the song clock.

function write(out, i, l, r = l) {
  const n = out[0].length;
  if (i >= n) {
    if (!out.wrap) return;
    i %= n;
  }
  if (i < 0) return;
  out[0][i] += l;
  out[1][i] += r;
}

// Linear fade over the last 8 ms so no voice ends on a step.
const fade = (i, n) => Math.min(1, (n - i) / (0.008 * SR));

const panL = (p) => Math.cos(((p + 1) * Math.PI) / 4);
const panR = (p) => Math.sin(((p + 1) * Math.PI) / 4);

export function kick(out, ev, ctx) {
  const n = Math.round(0.48 * SR);
  const s0 = Math.round(ev.t * SR);
  const hp = new SVF();
  hp.set(1200, 0.7);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    phase += (46 + 125 * Math.exp(-t * 30) + 600 * Math.exp(-t * 400)) / SR;
    const amp = Math.min(1, t / 0.0015) * Math.exp(-t * 5.5);
    let v = Math.tanh(1.7 * Math.sin(TAU * phase)) * amp;
    hp.tick(ctx.rand() * 2 - 1);
    v += hp.hp * 0.25 * Math.exp(-t * 350);
    write(out, s0 + i, v * ev.vel * fade(i, n));
  }
}

export function clap(out, ev, ctx) {
  const n = Math.round(0.35 * SR);
  const s0 = Math.round(ev.t * SR);
  const fl = new SVF();
  const fr = new SVF();
  const tone = ev.tone ?? 1400;
  fl.set(tone, 1.4);
  fr.set(tone * 1.12, 1.4);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let env = 0;
    for (const o of [0, 0.011, 0.023]) if (t >= o) env = Math.max(env, Math.exp(-(t - o) * 190));
    if (t >= 0.03) env = Math.max(env, 0.75 * Math.exp(-(t - 0.03) * (ev.decay ?? 16)));
    fl.tick(ctx.rand() * 2 - 1);
    fr.tick(ctx.rand() * 2 - 1);
    write(out, s0 + i, fl.bp * env * ev.vel * 2.2, fr.bp * env * ev.vel * 2.2);
  }
}

const HAT_RATIOS = [2, 3, 4.16, 5.43, 6.79, 8.21];
export function hat(out, ev, ctx) {
  const open = ev.open ?? false;
  const n = Math.round((open ? 0.5 : 0.09) * SR);
  const s0 = Math.round(ev.t * SR);
  const oscs = HAT_RATIOS.map(() => new Osc(ctx.rand()));
  const bp = new SVF();
  bp.set(10000, 1.1);
  const hp = new SVF();
  hp.set(7200, 0.7);
  const pan = ev.pan ?? (open ? -0.25 : 0.3);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    let m = 0;
    for (let k = 0; k < oscs.length; k++) m += oscs[k].pulse(330 * HAT_RATIOS[k]);
    const x = m * 0.12 + (ctx.rand() * 2 - 1) * 0.6;
    bp.tick(x);
    hp.tick(bp.bp);
    const env = Math.min(1, t / 0.0008) * Math.exp(-t * (open ? 8.5 : 60));
    const v = hp.hp * env * ev.vel * fade(i, n);
    write(out, s0 + i, v * panL(pan), v * panR(pan));
  }
}

export function crash(out, ev, ctx) {
  const n = Math.round(2.6 * SR);
  const s0 = Math.round(ev.t * SR);
  const hl = new SVF();
  const hr = new SVF();
  hl.set(5200, 0.6);
  hr.set(5600, 0.6);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    hl.tick(ctx.rand() * 2 - 1);
    hr.tick(ctx.rand() * 2 - 1);
    const env = Math.min(1, t / 0.002) * Math.exp(-t * 1.7) * fade(i, n);
    write(out, s0 + i, hl.hp * env * ev.vel, hr.hp * env * ev.vel);
  }
}

// Noise sweep that rises in pitch and level into the next downbeat.
export function riser(out, ev, ctx) {
  const n = Math.round(ev.dur * SR);
  const s0 = Math.round(ev.t * SR);
  const fl = new SVF();
  const fr = new SVF();
  for (let i = 0; i < n; i++) {
    const x = i / n;
    const fc = 300 * 2 ** (x * 4.6);
    fl.set(fc, 3);
    fr.set(fc * 1.06, 3);
    fl.tick(ctx.rand() * 2 - 1);
    fr.tick(ctx.rand() * 2 - 1);
    const env = x ** 2.2 * ev.vel;
    write(out, s0 + i, fl.bp * env, fr.bp * env);
  }
}

// Octave disco bass: saw plus square, a plucky low-pass and a sine sub.
export function discoBass(out, ev, ctx) {
  const f = mtof(ev.midi);
  const s0 = Math.round(ev.t * SR);
  const rel = 0.03;
  const n = Math.round((ev.dur + rel) * SR);
  const a = new Osc(ctx.rand());
  const b = new Osc(ctx.rand());
  const sub = new Osc(0);
  const lp = new SVF();
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    lp.set(260 + 2100 * ev.vel * Math.exp(-t * 13), 1.2);
    const x = a.saw(f) * 0.6 + b.pulse(f * cents(6), 0.5) * 0.4;
    const gate = t < ev.dur ? Math.min(1, t / 0.002) : Math.exp(-(t - ev.dur) / (rel / 6));
    const v = (Math.tanh(1.5 * lp.tick(x)) + sub.sine(f) * 0.35) * gate * ev.vel;
    write(out, s0 + i, v);
  }
}

// Chunky robot bass: two detuned saws and a narrow pulse into a resonant,
// fast-decaying low-pass with drive so the riff still reads on a phone speaker.
export function robotBass(out, ev, ctx) {
  const f = mtof(ev.midi);
  const s0 = Math.round(ev.t * SR);
  const rel = 0.025;
  const n = Math.round((ev.dur + rel) * SR);
  const o = [new Osc(ctx.rand()), new Osc(ctx.rand()), new Osc(ctx.rand())];
  const sub = new Osc(0);
  const lp = new SVF();
  const peak = ev.accent ? 3400 : 1700;
  const base = ctx.auto("bass", ev.t) ?? 170;
  const depth = ctx.auto("bassEnv", ev.t) ?? 1;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    lp.set(base + depth * peak * Math.exp(-t * (ev.accent ? 11 : 19)), ev.accent ? 4.5 : 3.2);
    const x = o[0].saw(f * cents(-8)) * 0.4 + o[1].saw(f * cents(8)) * 0.4 + o[2].pulse(f, 0.3) * 0.35;
    const gate = t < ev.dur ? Math.min(1, t / 0.0015) : Math.exp(-(t - ev.dur) / (rel / 6));
    const v = (Math.tanh(2.6 * lp.tick(x)) * 0.62 + sub.sine(f) * 0.5) * gate * ev.vel;
    write(out, s0 + i, v);
  }
}

const SAW_SPREAD = [
  [-15, -0.85],
  [-6, -0.4],
  [0, 0],
  [6, 0.4],
  [15, 0.85],
];

// Disco chord stab: five-saw unison per note, one resonant low-pass per side
// whose cutoff follows the song's `stab` automation.
export function stab(out, ev, ctx) {
  const s0 = Math.round(ev.t * SR);
  const rel = 0.07;
  const n = Math.round((ev.dur + rel) * SR);
  const voices = [];
  for (const m of ev.notes)
    for (const [c, p] of SAW_SPREAD) voices.push({ f: mtof(m) * cents(c), o: new Osc(ctx.rand()), l: panL(p), r: panR(p) });
  const fl = new SVF();
  const fr = new SVF();
  const norm = 0.16 / Math.sqrt(voices.length);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if (i % 32 === 0) {
      const fc = ctx.auto("stab", ev.t + t) * (1 + 1.8 * Math.exp(-t * 22));
      const q = ctx.auto("stabQ", ev.t + t) ?? 1.6;
      fl.set(fc, q);
      fr.set(fc * 1.03, q);
    }
    let l = 0;
    let r = 0;
    for (const v of voices) {
      const s = v.o.saw(v.f);
      l += s * v.l;
      r += s * v.r;
    }
    const env =
      t < ev.dur ? Math.min(1, t / 0.003) * (0.55 + 0.45 * Math.exp(-t * 9)) : 0.55 * Math.exp(-(t - ev.dur) / (rel / 6));
    write(out, s0 + i, fl.tick(l) * norm * env * ev.vel * 2.4, fr.tick(r) * norm * env * ev.vel * 2.4);
  }
}

// Warm sustained pad: three saws per note, slow attack, low-pass breathing on
// a slow LFO under the song's `pad` automation.
export function pad(out, ev, ctx) {
  const s0 = Math.round(ev.t * SR);
  const rel = ev.release ?? 0.4;
  const n = Math.round((ev.dur + rel) * SR);
  const voices = [];
  for (const m of ev.notes)
    for (const [c, p] of [
      [-9, -0.7],
      [0, 0],
      [9, 0.7],
    ])
      voices.push({ f: mtof(m) * cents(c), o: new Osc(ctx.rand()), l: panL(p), r: panR(p) });
  const fl = new SVF();
  const fr = new SVF();
  const norm = 0.14 / Math.sqrt(voices.length);
  const attack = ev.attack ?? 0.08;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    if (i % 32 === 0) {
      const fc = (ctx.auto("pad", ev.t + t) ?? 1400) * (1 + 0.18 * Math.sin(TAU * 0.25 * (ev.t + t)));
      fl.set(fc, 0.9);
      fr.set(fc * 1.04, 0.9);
    }
    let l = 0;
    let r = 0;
    for (const v of voices) {
      const s = v.o.saw(v.f);
      l += s * v.l;
      r += s * v.r;
    }
    const env = t < ev.dur ? Math.min(1, t / attack) : Math.exp(-(t - ev.dur) / (rel / 6));
    write(out, s0 + i, fl.tick(l) * norm * env * ev.vel * 2.6, fr.tick(r) * norm * env * ev.vel * 2.6);
  }
}

// Filtered arpeggio pluck. Accented notes open the filter wide and ring;
// ghost notes stay dark and short, so the hook speaks over a pulsing bed.
export function arp(out, ev, ctx) {
  const f = mtof(ev.midi);
  const s0 = Math.round(ev.t * SR);
  const ring = ev.ring ?? (ev.accent ? 0.42 : 0.1);
  const decay = ev.decay ?? (ev.accent ? 6.5 : 30);
  const n = Math.round(ring * SR);
  const a = new Osc(ctx.rand());
  const b = new Osc(ctx.rand());
  const lp = new SVF();
  const base = ctx.auto("arp", ev.t) ?? 900;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const envF = ev.accent ? 1 + 5.5 * Math.exp(-t * 7) : 1 + 1.4 * Math.exp(-t * 40);
    lp.set(base * envF, ev.accent ? 3.6 : 2.4);
    const x = a.pulse(f, 0.32) * 0.55 + b.saw(f * cents(4)) * 0.45;
    const env = Math.min(1, t / 0.0015) * Math.exp(-t * decay) * Math.min(1, (n - i) / 200);
    const v = lp.tick(x) * env * ev.vel;
    write(out, s0 + i, v);
  }
}

// Cinematic sub hit: a falling sine pushed into saturation so its harmonics
// survive a phone speaker, plus a dark noise impact on the front.
export function boom(out, ev, ctx) {
  const n = Math.round((ev.ring ?? 3) * SR);
  const s0 = Math.round(ev.t * SR);
  const lp = new SVF();
  lp.set(700, 0.8);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    phase += (34 + 80 * Math.exp(-t * 8)) / SR;
    const amp = Math.min(1, t / 0.003) * Math.exp(-t * 1.3);
    const body = Math.tanh(2.4 * Math.sin(TAU * phase)) * amp;
    const hit = lp.tick(ctx.rand() * 2 - 1) * Math.exp(-t * 10) * 1.6;
    write(out, s0 + i, (body + hit) * ev.vel * fade(i, n));
  }
}

// Synth brass: four detuned saws per note, a filter that opens over the
// attack like a player leaning in, a small onset scoop, late vibrato and an
// optional downward `bend` (semitones over the note) for trailer-style hits.
export function brass(out, ev, ctx) {
  const s0 = Math.round(ev.t * SR);
  const rel = ev.release ?? 0.2;
  const n = Math.round((ev.dur + rel) * SR);
  const notes = ev.notes ?? [ev.midi];
  const voices = [];
  for (const m of notes)
    for (const [c, p] of [
      [-11, -0.6],
      [-3, -0.2],
      [4, 0.2],
      [12, 0.6],
    ])
      voices.push({ f: mtof(m) * cents(c), o: new Osc(ctx.rand()), l: panL(p), r: panR(p) });
  const fl = new SVF();
  const fr = new SVF();
  const norm = 0.2 / Math.sqrt(voices.length);
  const attack = ev.attack ?? 0.025;
  const bright = ev.bright ?? 2800;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const vib = 1 + Math.min(1, Math.max(0, (t - 0.35) / 0.4)) * 0.005 * Math.sin(TAU * 5 * t);
    const scoop = cents(-35 * Math.exp(-t * 40));
    const bend = 2 ** (((ev.bend ?? 0) * Math.min(1, t / ev.dur)) / 12);
    const k = vib * scoop * bend;
    if (i % 32 === 0) {
      const open = Math.min(1, t / Math.max(attack, 0.1));
      const fc = bright * (0.22 + 0.78 * open * open) * ev.vel;
      fl.set(fc, 1);
      fr.set(fc * 1.05, 1);
    }
    let l = 0;
    let r = 0;
    for (const v of voices) {
      const s = v.o.saw(v.f * k);
      l += s * v.l;
      r += s * v.r;
    }
    const env = t < ev.dur ? Math.min(1, t / attack) : Math.exp(-(t - ev.dur) / (rel / 6));
    write(out, s0 + i, Math.tanh(fl.tick(l) * norm * 3) * env * ev.vel, Math.tanh(fr.tick(r) * norm * 3) * env * ev.vel);
  }
}

// Small FM bell used to double a hook an octave up.
export function bell(out, ev) {
  const f = mtof(ev.midi);
  const s0 = Math.round(ev.t * SR);
  const n = Math.round(0.9 * SR);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const idx = 2.2 * Math.exp(-t * 7);
    const v = Math.sin(TAU * f * t + idx * Math.sin(TAU * f * 3.5 * t)) * Math.min(1, t / 0.001) * Math.exp(-t * 4.2) * fade(i, n);
    write(out, s0 + i, v * ev.vel * 0.6, v * ev.vel * 0.6);
  }
}

// Vowel formants (F1, F2, F3) of a mid-range voice.
const VOWELS = {
  a: [760, 1250, 2600],
  e: [520, 1850, 2550],
  i: [300, 2250, 3000],
  o: [560, 900, 2500],
  u: [330, 820, 2300],
};
const FORMANT_GAIN = [1, 0.75, 0.42];
const FORMANT_Q = [6, 10, 14];

function vowelAt(from, to, x) {
  const a = VOWELS[from];
  const b = VOWELS[to];
  return a.map((v, k) => v * (b[k] / v) ** x);
}

// Talkbox lead. One continuous voice per track so notes glide legato. The
// carrier is a buzzy saw plus pulse (an octave-down shadow optional); three
// formant band-passes shape it, and each note's `vowel` ("u>a" style) morphs
// from an onset vowel to the sung vowel so every note reads as a syllable.
// `robot` drops glide and vibrato and adds a hard 8-bit-ish ring buzz.
export function talkLine(out, events, ctx, opts = {}) {
  if (!events.length) return;
  const robot = opts.robot ?? false;
  const glide = robot ? 0.004 : (opts.glide ?? 0.035);
  const sorted = [...events].sort((x, y) => x.t - y.t);
  const start = sorted[0].t;
  const last = sorted[sorted.length - 1];
  const end = last.t + last.dur + 0.15;
  const s0 = Math.round(start * SR);
  const n = Math.round((end - start) * SR);
  const car = new Osc(0);
  const car2 = new Osc(0.3);
  const shadow = new Osc(0.6);
  const ring = new Osc(0);
  const fs = [new SVF(), new SVF(), new SVF()];
  const air = new SVF();
  air.set(4200, 0.7);
  let k = 0;
  let logf = Math.log(mtof(sorted[0].midi));
  let amp = 0;
  const gl = 1 - Math.exp(-1 / (glide * SR));
  let fm = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const t = start + i / SR;
    while (k + 1 < sorted.length && t >= sorted[k + 1].t) k++;
    const ev = sorted[k];
    const since = t - ev.t;
    const on = since < ev.dur;
    const prev = sorted[k - 1];
    const legato = prev && ev.t - (prev.t + prev.dur) < 0.02;
    logf += (Math.log(mtof(ev.midi)) - logf) * (legato || robot ? gl : 1);
    if (!legato && since < 0.002) logf = Math.log(mtof(ev.midi));
    const vib = robot ? 0 : Math.min(1, Math.max(0, (since - 0.18) / 0.25)) * 0.012 * Math.sin(TAU * 5.3 * since);
    const f = Math.exp(logf) * (1 + vib);
    let target = on ? ev.vel : 0;
    if (on && legato && since < 0.025) target *= 0.55 + 18 * since;
    const speed = on ? 1 - Math.exp(-1 / (0.006 * SR)) : 1 - Math.exp(-1 / (0.03 * SR));
    amp += (target - amp) * speed;
    if (i % 32 === 0) {
      const [from, to] = (ev.vowel ?? "u>a").split(">");
      const x = Math.min(1, since / (robot ? 0.03 : 0.09));
      fm = vowelAt(from, to ?? from, x * x * (3 - 2 * x));
      for (let j = 0; j < 3; j++) fs[j].set(fm[j] * (opts.formantShift ?? 1), FORMANT_Q[j]);
    }
    let c = car.saw(f) * 0.7 + car2.pulse(f * cents(5), 0.25) * 0.35;
    if (opts.shadow) c += shadow.saw(f * 0.5) * opts.shadow;
    if (robot) c *= 0.7 + 0.3 * Math.sign(ring.sine(f * 0.5));
    c += (ctx.rand() * 2 - 1) * 0.05;
    let v = 0;
    for (let j = 0; j < 3; j++) {
      fs[j].tick(c);
      v += fs[j].bp * fs[j].k * FORMANT_GAIN[j];
    }
    air.tick(c);
    v += air.hp * 0.06 + c * 0.05;
    v = Math.tanh(v * 1.6) * amp * 0.75;
    write(out, s0 + i, v, v);
  }
}

// Silent voice for trigger-only tracks: drives the sidechain pump where no
// kick plays.
export function none() {}
