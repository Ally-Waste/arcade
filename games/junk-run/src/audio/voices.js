// The truck's continuous sounds, sample by sample: the diesel and the tyres. Plain classes with no Web Audio, so
// the AudioWorklet (worklet.js) runs them live and node renders them for checks.
//
// The engine is source and filter, the way a real one sounds. An inline six fires three times a revolution; each
// firing is a short pressure pulse with a little noise, and the train of pulses rings the exhaust's fixed
// resonances, so the pitch follows the revs while the tone stays the truck's own. Each cylinder fires a little
// differently, which gives the idle its lope. On top: diesel clatter (a click on each firing, louder under load),
// intake rush, and the turbo's whistle rising with boost.

import { SVF, TAU, rng } from "./dsp.js";

const clamp01 = (v) => Math.max(0, Math.min(1, v));

// Exhaust resonances: [Hz, Q, gain at no load, gain at full load].
const EXHAUST = [
  [95, 1.2, 0.5, 0.62],
  [290, 2.2, 0.62, 0.9],
  [700, 3, 0.34, 0.62],
  [1450, 3.5, 0.1, 0.26],
];
const CYLINDERS = [1, 0.86, 0.95, 0.9, 1.04, 0.83]; // in firing order

export class EngineVoice {
  constructor(sr, seed = 7) {
    this.sr = sr;
    this.rand = rng(seed);
    this.phase = 0;
    this.cyl = 0;
    this.since = 1;
    this.amp = 1;
    this.res = EXHAUST.map(([f, q]) => new SVF(sr).set(f, q));
    this.clatter = new SVF(sr).set(3200, 1.8);
    this.intake = new SVF(sr).set(520, 0.7);
    this.hiss = new SVF(sr).set(4000, 6);
    this.out = new SVF(sr).set(5200, 0.6);
    this.low = new SVF(sr).set(55, 0.7);
    this.turbo = 0;
    this.p = { rpm: 650, load: 0, boost: 0, strain: 0 };
    this.smooth = 1 - Math.exp(-1 / (0.025 * sr));
  }

  // Fills `out` with `n` samples heading toward params { rpm, load, boost, strain }.
  render(out, n, params) {
    const { sr, p, smooth, rand } = this;
    for (let i = 0; i < n; i++) {
      p.rpm += (params.rpm - p.rpm) * smooth;
      p.load += (params.load - p.load) * smooth;
      p.boost += (params.boost - p.boost) * smooth;
      p.strain += (params.strain - p.strain) * smooth;
      const rev = clamp01((p.rpm - 600) / 2300);
      // A labouring engine wobbles a little in its revs.
      const wobble = 1 + p.strain * 0.012 * Math.sin(TAU * this.phase * 0.5);
      const firing = (p.rpm / 60) * 3 * wobble;
      this.phase += firing / sr;
      if (this.phase >= 1) {
        this.phase -= 1;
        this.cyl = (this.cyl + 1) % CYLINDERS.length;
        this.since = 0;
        this.amp = CYLINDERS[this.cyl] * (1 + p.strain * 0.25 * (this.cyl % 2 ? -1 : 1)) * (0.94 + 0.12 * rand());
      }
      const t = this.since / sr;
      this.since++;
      // The pulse sharpens under load.
      const width = 0.0026 - 0.0012 * p.load;
      const pulse = t < 0.04 ? this.amp * Math.min(1, t / 0.0004) * Math.exp(-t / width) : 0;
      const x = pulse * (0.8 + 0.4 * (rand() - 0.5)) + (rand() - 0.5) * 0.02;
      let v = 0;
      for (let k = 0; k < EXHAUST.length; k++) {
        const [, , g0, g1] = EXHAUST[k];
        this.res[k].tick(x);
        v += this.res[k].bp * (g0 + (g1 - g0) * p.load) * (k === 0 ? 1 + p.strain * 0.5 : 1);
      }
      v *= 6;
      // Diesel clatter: a hard click on each firing, more at low revs and under load.
      this.clatter.tick(t < 0.003 ? (rand() * 2 - 1) * Math.exp(-t / 0.0007) * this.amp : 0);
      v += this.clatter.bp * (0.5 + 0.7 * p.load) * (1.1 - 0.5 * rev) * 1.3;
      this.intake.tick(rand() * 2 - 1);
      v += this.intake.lp * 0.18 * p.load * (0.3 + rev);
      // Turbo whistle: a sine with a little drift, and its hiss.
      const ft = 2600 + 4200 * p.boost;
      this.turbo += (ft * (1 + 0.004 * Math.sin(TAU * 0.7 * t + this.phase))) / sr;
      this.turbo %= 1;
      this.hiss.set(ft, 6);
      this.hiss.tick(rand() * 2 - 1);
      v += (Math.sin(TAU * this.turbo) * 0.035 + this.hiss.bp * 0.05) * p.boost * p.boost;
      // A soft limit, then a gentle top cut so 3 minutes of it stays easy on the ear.
      const level = 0.4 + 0.35 * p.load + 0.25 * rev;
      v = this.out.tick(Math.tanh(v * level * 1.3));
      this.low.tick(v);
      out[i] = Math.tanh(this.low.hp * 0.75);
    }
  }
}

// Tyre squeal over the road. Squeal is a narrow band of noise near 1.1 kHz with its partial above, wandering in
// pitch; road and wind are broad noise rising with speed.
export class TyreVoice {
  constructor(sr, seed = 11) {
    this.sr = sr;
    this.rand = rng(seed);
    this.a = new SVF(sr);
    this.b = new SVF(sr);
    this.scrub = new SVF(sr).set(1100, 0.7);
    this.road = new SVF(sr);
    this.wind = new SVF(sr).set(1600, 0.6);
    this.t = 0;
    this.drift = 0;
    this.p = { slip: 0, speed: 0 };
    this.attack = 1 - Math.exp(-1 / (0.03 * sr));
    this.release = 1 - Math.exp(-1 / (0.12 * sr));
  }

  render(out, n, params) {
    const { sr, p, rand } = this;
    for (let i = 0; i < n; i++) {
      p.slip += (params.slip - p.slip) * (params.slip > p.slip ? this.attack : this.release);
      p.speed += (params.speed - p.speed) * this.release;
      this.t += 1 / sr;
      this.drift += (rand() - 0.5) * 0.002 - this.drift * 0.0004;
      if (i % 16 === 0) {
        const fc = 1100 * (1 + 0.06 * Math.sin(TAU * 3.7 * this.t) + 0.04 * Math.sin(TAU * 7.9 * this.t) + this.drift) * (0.92 + 0.16 * p.slip);
        this.a.set(fc, 16);
        this.b.set(fc * 1.93, 20);
        this.road.set(180 + 22 * p.speed, 0.7);
      }
      const w = rand() * 2 - 1;
      this.a.tick(w);
      this.b.tick(w);
      this.scrub.tick(w);
      this.road.tick(w);
      this.wind.tick(w);
      const squeal = (this.a.bp * 1 + this.b.bp * 0.45) * 2.6 * p.slip ** 1.3 + this.scrub.lp * 0.12 * p.slip;
      const v = clamp01(p.speed / 30);
      const road = this.road.lp * 0.16 * v + this.wind.hp * 0.05 * v * v;
      out[i] = Math.tanh(squeal + road);
    }
  }
}
