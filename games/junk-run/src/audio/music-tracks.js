// The music Junk Run plays. games/junk-run/tools/music renders these files and src/audio/music.js plays them, both
// from this table.
//
// Every loop file holds PAD seconds of the loop's own end before the loop and of its start after it, so codec
// priming and padding fall outside the loop. The audio is periodic across the whole file.

export const BPM = 130;
export const BAR = 240 / BPM;
export const RATE = 48000;
export const PAD = 0.25;

export const TRACKS = {
  title: { bars: 32 },
  base: { bars: 24 },
  lift: { bars: 24 },
  full: { bars: 24 },
  tension: { bars: 24 },
  fast: {},
  ok: {},
  slow: {},
  result: {},
};

export const STEMS = ["base", "lift", "full", "tension"];
// The sting for each rank word a stop can show.
export const RANK_STINGS = { Fast: "fast", OK: "ok", Slow: "slow" };

export const loopSamples = (bars) => Math.round(bars * BAR * RATE);
export const loopSeconds = (bars) => loopSamples(bars) / RATE;

const clamp = (x) => Math.min(1, Math.max(0, x));
const ramp = (x, from, to) => clamp((x - from) / (to - from));

// How hard the shift is going right now, 0 to 1. Speed counts from a crawl at 8 m/s to cruising at 25 (56 mph).
// The multiplier only reaches ×4, so each step is worth a third of its share. Clock pressure adds the last part as
// the clock falls from 25 s to 10 s.
export const drive = ({ speed, multiplier, clock }) =>
  0.5 * ramp(speed, 8, 25) + 0.35 * ramp(multiplier, 1, 4) + 0.15 * ramp(25 - clock, 0, 15);

// Smooths drive() so the music does not drop out at every stop. It rises in about a second and falls over about
// six, so a three-second stop in a ring keeps the lead playing.
export function createIntensity() {
  return {
    level: 0,
    step(dt, state) {
      const want = drive(state);
      const tau = want > this.level ? 0.8 : 6;
      this.level += (want - this.level) * (1 - Math.exp(-dt / tau));
      return this.level;
    },
  };
}

// The tension layer fades in over the first 1.5 s under 10 s left, and out again when a stop buys time back.
export const tensionOf = (clock) => ramp(10 - clock, 0, 1.5);

// Gain of each stem in STEMS order. The base groove always plays; the lift (stabs, talkbox, brass) comes in from
// 0.12 to 0.25, the full layer (pad, bell, arp, closed hats) from 0.55 to 0.75. Cruising alone is 0.5, so the full
// layer needs a trick: a ×2 starts it, a ×3 brings it almost all the way, and clock pressure finishes it.
export const stemGains = (level, tension = 0) => [1, ramp(level, 0.12, 0.25), ramp(level, 0.55, 0.75), clamp(tension)];
