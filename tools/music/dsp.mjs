import { writeFileSync } from "node:fs";

export const SR = 48000;
const TAU = Math.PI * 2;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
export const cents = (c) => 2 ** (c / 1200);

const LETTER = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function midi(name) {
  if (typeof name === "number") return name;
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad note ${name}`);
  return 12 * (+m[3] + 1) + LETTER[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
}

export const stereo = (n) => [new Float32Array(n), new Float32Array(n)];

function blep(t, dt) {
  if (t < dt) {
    t /= dt;
    return t + t - t * t - 1;
  }
  if (t > 1 - dt) {
    t = (t - 1) / dt;
    return t * t + t + t + 1;
  }
  return 0;
}

export class Osc {
  constructor(phase = 0) {
    this.p = phase;
  }
  step(f) {
    const dt = f / SR;
    const p = this.p;
    this.p += dt;
    if (this.p >= 1) this.p -= 1;
    return [p, dt];
  }
  saw(f) {
    const [p, dt] = this.step(f);
    return 2 * p - 1 - blep(p, dt);
  }
  pulse(f, w = 0.5) {
    const [p, dt] = this.step(f);
    let v = p < w ? 1 : -1;
    v += blep(p, dt);
    v -= blep((p - w + 1) % 1, dt);
    return v;
  }
  sine(f) {
    const [p] = this.step(f);
    return Math.sin(TAU * p);
  }
}

// Topology-preserving state-variable filter (Simper). Coefficients are cached
// until cutoff or resonance move far enough to matter.
export class SVF {
  constructor() {
    this.ic1 = 0;
    this.ic2 = 0;
    this.fc = -1;
    this.q = -1;
    this.lp = 0;
    this.bp = 0;
    this.hp = 0;
  }
  set(fc, q) {
    fc = Math.min(Math.max(fc, 20), SR * 0.45);
    if (Math.abs(fc - this.fc) < this.fc * 0.002 && q === this.q) return;
    this.fc = fc;
    this.q = q;
    const g = Math.tan((Math.PI * fc) / SR);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }
  tick(x) {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    this.lp = v2;
    this.bp = v1;
    this.hp = x - this.k * v1 - v2;
    return v2;
  }
}

export function onePoleHP(buf, fc) {
  const a = Math.exp((-TAU * fc) / SR);
  for (const ch of buf) {
    let x1 = 0;
    let y1 = 0;
    for (let i = 0; i < ch.length; i++) {
      const x = ch[i];
      y1 = a * (y1 + x - x1);
      x1 = x;
      ch[i] = y1;
    }
  }
}

class Comb {
  constructor(n) {
    this.b = new Float32Array(n);
    this.i = 0;
    this.f = 0;
  }
  tick(x, fb, damp) {
    const y = this.b[this.i];
    this.f = y * (1 - damp) + this.f * damp;
    this.b[this.i] = x + this.f * fb;
    if (++this.i >= this.b.length) this.i = 0;
    return y;
  }
}

class Allpass {
  constructor(n) {
    this.b = new Float32Array(n);
    this.i = 0;
  }
  tick(x) {
    const b = this.b[this.i];
    this.b[this.i] = x + b * 0.5;
    if (++this.i >= this.b.length) this.i = 0;
    return b - x;
  }
}

// Freeverb topology: eight damped combs and four allpasses per side.
export function reverb(input, { room = 0.84, damp = 0.35, predelay = 0.015, hp = 280 } = {}) {
  const scale = SR / 44100;
  const combs = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617];
  const aps = [556, 441, 341, 225];
  const n = input[0].length;
  const out = stereo(n);
  const pre = Math.round(predelay * SR);
  for (let c = 0; c < 2; c++) {
    const spread = c ? 23 : 0;
    const cs = combs.map((l) => new Comb(Math.round((l + spread) * scale)));
    const as = aps.map((l) => new Allpass(Math.round((l + spread) * scale)));
    const src = input[0];
    const src2 = input[1];
    const dst = out[c];
    for (let i = 0; i < n; i++) {
      const j = i - pre;
      const x = j >= 0 ? (src[j] + src2[j]) * 0.015 : 0;
      let y = 0;
      for (const comb of cs) y += comb.tick(x, room, damp);
      for (const ap of as) y = ap.tick(y);
      dst[i] = y;
    }
  }
  onePoleHP(out, hp);
  return out;
}

// Ping-pong delay with a darkening feedback path.
export function pingPong(input, { time, feedback = 0.42, tone = 3200 } = {}) {
  const n = input[0].length;
  const d = Math.round(time * SR);
  const out = stereo(n);
  const bl = new Float32Array(d);
  const br = new Float32Array(d);
  const a = Math.exp((-TAU * tone) / SR);
  let lpL = 0;
  let lpR = 0;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const mono = (input[0][i] + input[1][i]) * 0.5;
    const yl = bl[k];
    const yr = br[k];
    lpL = yl + a * (lpL - yl);
    lpR = yr + a * (lpR - yr);
    bl[k] = mono + lpR * feedback;
    br[k] = lpL * feedback;
    out[0][i] = yl;
    out[1][i] = yr;
    if (++k >= d) k = 0;
  }
  return out;
}

// Look-ahead peak limiter: gain follows the peak of the next 2 ms instantly
// and recovers over `release` seconds.
export function limit(buf, ceiling = 0.89, release = 0.08) {
  const n = buf[0].length;
  const look = Math.round(0.002 * SR);
  const peak = new Float32Array(n);
  for (let i = 0; i < n; i++) peak[i] = Math.max(Math.abs(buf[0][i]), Math.abs(buf[1][i]));
  const rel = Math.exp(-1 / (release * SR));
  let g = 1;
  let ahead = 0;
  for (let i = 0; i < n; i++) {
    if (i % look === 0) {
      ahead = 0;
      for (let j = i; j < Math.min(n, i + 2 * look); j++) ahead = Math.max(ahead, peak[j]);
    }
    const want = Math.min(1, ceiling / Math.max(ahead, 1e-9));
    g = want < g ? want : want + (g - want) * rel;
    buf[0][i] *= g;
    buf[1][i] *= g;
  }
}

export function mixAt(dst, src, at = 0, gain = 1) {
  const o = Math.round(at * SR);
  for (let c = 0; c < 2; c++)
    for (let i = 0; i < src[c].length && o + i < dst[c].length; i++)
      if (o + i >= 0) dst[c][o + i] += src[c][i] * gain;
}

// Varispeed playback from `from` with the rate falling to zero over `dur`
// seconds, the way a turntable or tape machine powers down.
export function powerDown(buf, from, dur, curve = 1.6) {
  const s0 = Math.round(from * SR);
  const len = Math.round(dur * SR);
  const src = buf.map((ch) => ch.slice(s0));
  let pos = 0;
  for (let i = 0; s0 + i < buf[0].length; i++) {
    const t = i / len;
    const rate = t < 1 ? (1 - t) ** curve : 0;
    for (let c = 0; c < 2; c++) {
      const j = Math.floor(pos);
      const f = pos - j;
      const a = src[c][j] ?? 0;
      const b = src[c][j + 1] ?? 0;
      buf[c][s0 + i] = rate > 0 ? a + (b - a) * f : 0;
    }
    pos += rate;
  }
}

export function writeWav(path, buf) {
  const n = buf[0].length;
  const data = Buffer.alloc(44 + n * 4);
  data.write("RIFF", 0);
  data.writeUInt32LE(36 + n * 4, 4);
  data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(2, 22);
  data.writeUInt32LE(SR, 24);
  data.writeUInt32LE(SR * 4, 28);
  data.writeUInt16LE(4, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36);
  data.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++)
    for (let c = 0; c < 2; c++) {
      const v = Math.max(-1, Math.min(1, buf[c][i]));
      data.writeInt16LE(Math.round(v * 32767), 44 + i * 4 + c * 2);
    }
  writeFileSync(path, data);
}
