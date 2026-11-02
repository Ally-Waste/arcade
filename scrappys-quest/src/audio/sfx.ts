import { noteFrequency } from './notation';
import type { Synth } from './synth';

// Every sound effect, built from synth voices at play time. `t` is the start time.
type Effect = (synth: Synth, bus: AudioNode, t: number) => void;

const n = noteFrequency;

function pluck(synth: Synth, bus: AudioNode, note: string, t: number, gain = 0.25, decay = 0.35) {
  synth.tone(bus, { wave: 'triangle', freq: n(note), time: t, decay, gain, reverb: 0.25 });
  synth.tone(bus, { wave: 'sine', freq: n(note) * 2, time: t, decay: decay * 0.5, gain: gain * 0.3 });
}

function thump(synth: Synth, bus: AudioNode, t: number, gain = 0.6, from = 170, to = 50) {
  synth.tone(bus, { wave: 'sine', freq: from, freqEnd: to, time: t, decay: 0.18, gain });
}

export const SFX = {
  click: (s, b, t) => s.tone(b, { wave: 'sine', freq: 900, freqEnd: 1300, time: t, decay: 0.05, gain: 0.2 }),

  swing: (s, b, t) => s.noise(b, { time: t, attack: 0.02, decay: 0.12, gain: 0.35, filter: { type: 'bandpass', freq: 2400, freqEnd: 900, q: 1.4 } }),

  // A cartoon bonk: a hollow wood-block knock with a little pitch drop.
  hit: (s, b, t) => {
    s.tone(b, { wave: 'triangle', freq: 520, freqEnd: 300, time: t, decay: 0.1, gain: 0.45 });
    thump(s, b, t, 0.45);
    s.noise(b, { time: t, decay: 0.05, gain: 0.25, filter: { type: 'bandpass', freq: 1800, q: 1.2 } });
  },

  bigHit: (s, b, t) => {
    s.tone(b, { wave: 'triangle', freq: 420, freqEnd: 180, time: t, decay: 0.16, gain: 0.5 });
    thump(s, b, t, 0.8, 200, 40);
    s.noise(b, { time: t, decay: 0.12, gain: 0.4, filter: { type: 'lowpass', freq: 2200 } });
    [0.05, 0.11].forEach((d) => s.tone(b, { wave: 'sine', freq: 1600 + d * 4000, time: t + d, decay: 0.08, gain: 0.08 }));
  },

  guard: (s, b, t) => {
    s.noise(b, { time: t, decay: 0.1, gain: 0.4, filter: { type: 'lowpass', freq: 700 } });
    thump(s, b, t, 0.3, 120, 70);
  },

  armor: (s, b, t) => {
    s.tone(b, { wave: 'square', freq: 880, time: t, decay: 0.12, gain: 0.08, filter: { type: 'bandpass', freq: 1800, q: 3 } });
    s.tone(b, { wave: 'triangle', freq: 1320, time: t, decay: 0.25, gain: 0.15, reverb: 0.3 });
  },

  jump: (s, b, t) => s.tone(b, { wave: 'square', freq: 300, freqEnd: 700, time: t, decay: 0.12, gain: 0.07, filter: { type: 'lowpass', freq: 2000 } }),

  land: (s, b, t) => s.noise(b, { time: t, decay: 0.06, gain: 0.22, filter: { type: 'lowpass', freq: 500 } }),

  knockdown: (s, b, t) => {
    thump(s, b, t, 0.7, 140, 40);
    s.noise(b, { time: t, decay: 0.18, gain: 0.3, filter: { type: 'lowpass', freq: 900 } });
  },

  cleanedUp: (s, b, t) => {
    ['C5', 'E5', 'G5', 'C6', 'E6'].forEach((note, i) => pluck(s, b, note, t + i * 0.045, 0.16, 0.35));
    s.noise(b, { time: t + 0.1, attack: 0.05, decay: 0.35, gain: 0.08, filter: { type: 'highpass', freq: 7000 }, reverb: 0.4 });
  },

  heroHurt: (s, b, t) => {
    s.tone(b, { wave: 'triangle', freq: 380, freqEnd: 190, time: t, decay: 0.18, gain: 0.4 });
    s.noise(b, { time: t, decay: 0.1, gain: 0.3, filter: { type: 'bandpass', freq: 1200 } });
  },

  heroDown: (s, b, t) => {
    ['E5', 'D5', 'C5', 'A4'].forEach((note, i) => pluck(s, b, note, t + i * 0.12, 0.2, 0.3));
  },

  heal: (s, b, t) => s.tone(b, { wave: 'sine', freq: 420, freqEnd: 900, time: t, attack: 0.04, decay: 0.4, gain: 0.22, vibrato: { depth: 12, rate: 7 }, reverb: 0.3 }),

  powerDown: (s, b, t) => ['G5', 'E5', 'C5'].forEach((note, i) => pluck(s, b, note, t + i * 0.07, 0.12, 0.25)),

  power: (s, b, t) => ['C5', 'G5', 'C6', 'E6', 'G6'].forEach((note, i) => pluck(s, b, note, t + i * 0.06, 0.18, 0.5)),

  coin: (s, b, t) => {
    s.tone(b, { wave: 'square', freq: n('B5'), time: t, decay: 0.07, gain: 0.08, filter: { type: 'lowpass', freq: 5000 } });
    s.tone(b, { wave: 'square', freq: n('E6'), time: t + 0.07, decay: 0.3, gain: 0.08, filter: { type: 'lowpass', freq: 5000 } });
  },

  canBreak: (s, b, t) => {
    s.tone(b, { wave: 'square', freq: 330, time: t, decay: 0.3, gain: 0.07, filter: { type: 'bandpass', freq: 1500, q: 4 }, reverb: 0.3 });
    s.tone(b, { wave: 'square', freq: 497, time: t, decay: 0.25, gain: 0.06, filter: { type: 'bandpass', freq: 2200, q: 4 } });
    s.noise(b, { time: t, decay: 0.2, gain: 0.35, filter: { type: 'highpass', freq: 2500 } });
  },

  // A slide whistle down, the universal sound of slipping.
  slip: (s, b, t) => s.tone(b, { wave: 'sine', freq: 1400, freqEnd: 260, time: t, attack: 0.02, decay: 0.45, gain: 0.25, vibrato: { depth: 20, rate: 9 } }),

  throw: (s, b, t) => s.noise(b, { time: t, attack: 0.03, decay: 0.2, gain: 0.25, filter: { type: 'bandpass', freq: 600, freqEnd: 2600, q: 1.2 } }),

  charge: (s, b, t) => s.tone(b, { wave: 'sawtooth', freq: 70, freqEnd: 160, time: t, attack: 0.05, decay: 0.6, gain: 0.12, filter: { type: 'lowpass', freq: 500, freqEnd: 1400 } }),

  summon: (s, b, t) => [0, 0.14].forEach((d) => s.tone(b, { wave: 'sine', freq: 1500, freqEnd: 2200, time: t + d, decay: 0.12, gain: 0.15 })),

  bossRoar: (s, b, t) => {
    s.tone(b, { wave: 'sawtooth', freq: 90, freqEnd: 60, time: t, attack: 0.08, decay: 0.9, gain: 0.2, filter: { type: 'lowpass', freq: 600 }, vibrato: { depth: 8, rate: 11 } });
    s.noise(b, { time: t, attack: 0.1, decay: 0.8, gain: 0.15, filter: { type: 'lowpass', freq: 400 } });
  },

  special: (s, b, t) => {
    s.noise(b, { time: t, attack: 0.05, decay: 0.45, gain: 0.4, filter: { type: 'bandpass', freq: 600, freqEnd: 3500, q: 1.1 } });
    s.tone(b, { wave: 'triangle', freq: 300, freqEnd: 900, time: t, decay: 0.4, gain: 0.15 });
  },

  pound: (s, b, t) => {
    thump(s, b, t, 1, 120, 30);
    s.noise(b, { time: t, decay: 0.4, gain: 0.45, filter: { type: 'lowpass', freq: 1200, freqEnd: 200 }, reverb: 0.2 });
  },

  stolen: (s, b, t) => ['E6', 'C6', 'E6', 'C6'].forEach((note, i) => pluck(s, b, note, t + i * 0.07, 0.1, 0.12)),

  go: (s, b, t) => [0, 0.16].forEach((d) => s.tone(b, { wave: 'square', freq: 990, time: t + d, decay: 0.1, gain: 0.09, filter: { type: 'lowpass', freq: 3000 } })),

  waveClear: (s, b, t) => ['G5', 'C6', 'E6'].forEach((note, i) => pluck(s, b, note, t + i * 0.08, 0.2, 0.4)),

  stageClear: (s, b, t) => {
    ['C5', 'E5', 'G5', 'C6'].forEach((note, i) => pluck(s, b, note, t + i * 0.13, 0.2, 0.4));
    ['C5', 'E5', 'G5', 'C6', 'E6'].forEach((note) => pluck(s, b, note, t + 0.6, 0.11, 1.6));
  },

  gameOver: (s, b, t) =>
    ['G4', 'F#4', 'F4', 'E4'].forEach((note, i) =>
      s.tone(b, {
        wave: 'sawtooth',
        freq: n(note),
        time: t + i * 0.32,
        attack: 0.04,
        decay: i === 3 ? 0.9 : 0.28,
        gain: 0.12,
        filter: { type: 'lowpass', freq: 900 },
        vibrato: i === 3 ? { depth: 6, rate: 5 } : undefined,
      }),
    ),
} satisfies Record<string, Effect>;

export type SfxName = keyof typeof SFX;
