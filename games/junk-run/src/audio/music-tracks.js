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
  checkpoint: {},
  ahead: {},
  finish: {},
  result: {},
};

export const STEMS = ["base", "lift", "full", "tension"];
// The sting at a stop: brighter when its split is ahead of the personal best's; the finish has its own.
export const stingFor = (type, delta) => (type === "dumped" ? "finish" : delta !== null && delta < 0 ? "ahead" : "checkpoint");

export const loopSamples = (bars) => Math.round(bars * BAR * RATE);
export const loopSeconds = (bars) => loopSamples(bars) / RATE;

const clamp = (x) => Math.min(1, Math.max(0, x));
const ramp = (x, from, to) => clamp((x - from) / (to - from));

// How hard the run is going right now, 0 to 1. Speed counts from a crawl at 8 m/s to cruising at 25 (56 mph).
// Progress is the share of the course's legs done, and lead is the seconds ahead of the personal best at the last
// split: 3 s ahead gives the whole last share. Behind it, or with no best yet, the music simply follows the run.
export const drive = ({ speed, progress, lead = 0 }) => 0.5 * ramp(speed, 8, 25) + 0.3 * clamp(progress) + 0.2 * ramp(lead, 0, 3);

// Smooths drive() so the music does not drop out at every stop. It rises in about a second and falls over about
// six, so a stop in a ring keeps the lead playing.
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

// The tension layer plays the last leg, the run to the transfer station.
export const tensionOf = (run) => (run.phase === "driving" && run.target.kind === "transfer" ? 1 : 0);

// Gain of each stem in STEMS order. The base groove always plays; the lift (stabs, talkbox, brass) comes in from
// 0.12 to 0.25, the full layer (pad, bell, arp, closed hats) from 0.55 to 0.75. Cruising at the start is 0.5, so the
// full layer builds through the course, is all in by the last leg, and arrives sooner on a run ahead of the best.
export const stemGains = (level, tension = 0) => [1, ramp(level, 0.12, 0.25), ramp(level, 0.55, 0.75), clamp(tension)];
