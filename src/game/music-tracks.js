// The music the game plays. tools/music renders these files and
// src/game/music.js plays them, both from this table.
//
// Every loop file holds PAD seconds of the loop's own end before the loop and
// of its start after it, so codec priming and padding fall outside the loop.
// The audio is periodic across the whole file.

export const BPM = 124;
export const BAR = 240 / BPM;
export const RATE = 48000;
export const PAD = 0.25;

export const TRACKS = {
  title: { bars: 32 },
  base: { bars: 16 },
  lift: { bars: 16 },
  full: { bars: 16 },
  sting: {},
};

export const STEMS = ["base", "lift", "full"];

export const loopSamples = (bars) => Math.round(bars * BAR * RATE);
export const loopSeconds = (bars) => loopSamples(bars) / RATE;

// How hard the run is going, 0 to 1. Speed rises from 12 to its 25 m/s cap in
// about 30 s, so speed alone tops out at 0.6 and the full stem needs a combo.
export const intensity = (speed, multiplier) =>
  0.6 * clamp((speed - 12) / 13) + 0.4 * clamp((multiplier - 1) / 4);

// Gain of each stem at an intensity. The base groove always plays; the lift
// (stabs and lead) comes in from 0.2 to 0.35, the full layer from 0.55 to 0.7.
export const stemGains = (level) => [1, ramp(level, 0.2, 0.35), ramp(level, 0.55, 0.7)];

const clamp = (x) => Math.min(1, Math.max(0, x));
const ramp = (x, from, to) => clamp((x - from) / (to - from));
