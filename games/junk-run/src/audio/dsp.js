// The few DSP pieces the sound effects and the engine are made of. Browser-safe copies of tools/music/dsp.mjs's
// generator and filter (that file writes WAVs with node:fs, so the page cannot import it).

export const TAU = Math.PI * 2;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Topology-preserving state-variable filter (Simper). tick() returns the low-pass and leaves bp and hp beside it.
export class SVF {
  constructor(sr) {
    this.sr = sr;
    this.ic1 = 0;
    this.ic2 = 0;
    this.fc = -1;
    this.q = -1;
    this.lp = 0;
    this.bp = 0;
    this.hp = 0;
  }
  set(fc, q) {
    fc = Math.min(Math.max(fc, 20), this.sr * 0.45);
    if (Math.abs(fc - this.fc) < this.fc * 0.002 && q === this.q) return this;
    this.fc = fc;
    this.q = q;
    const g = Math.tan((Math.PI * fc) / this.sr);
    this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
    return this;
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

export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
