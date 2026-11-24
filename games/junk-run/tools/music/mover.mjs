// "Market Street Mover", the Junk Run soundtrack. E dorian, 130 BPM. The Curbside Disco palette (four-on-the-floor,
// filtered saw stabs, sidechain pump, talkbox lead, FM bell, string pad, arpeggio) played as funk house: a
// syncopated 16th bass riff instead of octaves, offbeat clav-like stabs, synth brass answering the lead, and a
// chorus that climbs C, D, Bm, Em like a road opening up.
//
// Each piece is a form: one entry per bar with its chord, its part and what plays on top. Every track is generated
// from the form by Breezeway Rush's renderer (tools/music/song.mjs) and instruments, imported unchanged.
import { render, curve, ev, phrase } from "../../../../tools/music/song.mjs";
import { midi } from "../../../../tools/music/dsp.mjs";
import { BPM } from "../../src/audio/music-tracks.js";

// root: the bass note. seventh: the bass riff's top neighbour in semitones, so it fits the chord.
const CHORDS = {
  Em9: { root: "E2", seventh: 10, stab: ["D4", "F#4", "G4", "B4"], pad: ["E3", "G3", "B3", "D4", "F#4"] },
  A9: { root: "A2", seventh: 10, stab: ["C#4", "E4", "G4", "B4"], pad: ["A3", "C#4", "E4", "G4", "B4"] },
  Cmaj7: { root: "C2", seventh: 11, stab: ["C4", "E4", "G4", "B4"], pad: ["C3", "G3", "B3", "E4"] },
  D6: { root: "D2", seventh: 9, stab: ["D4", "F#4", "A4", "B4"], pad: ["D3", "A3", "B3", "F#4"] },
  Bm7: { root: "B1", seventh: 10, stab: ["D4", "F#4", "A4", "B4"], pad: ["B2", "D3", "F#3", "A3"] },
  Em7: { root: "E2", seventh: 10, stab: ["D4", "E4", "G4", "B4"], pad: ["E3", "G3", "B3", "D4"] },
  B7sus: { root: "B1", seventh: 10, stab: ["E4", "F#4", "A4", "B4"], pad: ["B2", "E3", "F#3", "A3"] },
  B7: { root: "B1", seventh: 10, stab: ["D#4", "F#4", "A4", "B4"], pad: ["B2", "D#3", "F#3", "A3"] },
  Eadd9: { root: "E2", seventh: 10, stab: ["E4", "F#4", "G4", "B4"], pad: ["E3", "B3", "F#4", "G4"] },
};

// The hook: a funk cell on E, G and A over Em9 to A9, sung twice, then a climb over Cmaj7 to a B7 that leans
// back into E. Phrase tokens are "step:len:note:vowel" per bar; the vowel only matters to the talkbox.
export const HOOK = [
  "0:2:E5:u>a 3:1:G5:e 4:3:A5:o>a 8:2:G5:e 10:2:E5:o 12:3:D5:u>a",
  "0:2:E5:o 2:2:F#5:i>e 4:6:E5:o>a 12:2:B4:e 14:2:D5:u>a",
  "0:2:E5:u>a 3:1:G5:e 4:3:A5:o>a 8:2:G5:e 10:2:E5:o 12:3:D5:u>a",
  "0:2:E5:o 2:2:F#5:e 4:4:A5:o>a 8:2:G5:e 10:6:F#5:i>a",
  "0:2:E5:u>a 3:1:G5:e 4:3:A5:o>a 8:2:G5:e 10:2:E5:o 12:3:D5:u>a",
  "0:2:E5:o 2:2:F#5:i>e 4:6:E5:o>a 12:2:B4:e 14:2:D5:u>a",
  "0:2:G5:u>a 2:2:G5:u>a 4:2:E5:i>e 6:6:G5:o>a 12:2:A5:e 14:2:B5:i>a",
  "0:4:B5:o>a 6:2:A5:e 8:2:F#5:o 10:6:D#5:e>a",
];
const HOOK_CHORDS = ["Em9", "A9", "Em9", "A9", "Em9", "A9", "Cmaj7", ["B7sus", "B7"]];

// The chorus: long notes over the climb, brass answering in the gaps.
const CHORUS = [
  "0:6:G5:o>a 6:2:E5:e 8:8:D5:u>a",
  "0:6:F#5:o>a 6:2:E5:e 8:8:A5:o>a",
  "0:6:F#5:o>a 6:2:D5:e 8:8:B4:u>a",
  "0:4:E5:o 4:4:G5:e 8:8:B5:o>a",
  "0:6:G5:o>a 6:2:E5:e 8:8:D5:u>a",
  "0:6:F#5:o>a 6:2:E5:e 8:8:A5:o>a",
  "0:4:A5:o>a 4:4:G5:e 8:8:F#5:i>a",
  "0:6:D#5:e>a 8:8:F#5:o>a",
];
const CHORUS_CHORDS = ["Cmaj7", "D6", "Bm7", "Em7", "Cmaj7", "D6", "B7sus", "B7"];

const hook = (extra = {}) => HOOK.map((lead, k) => ({ chord: HOOK_CHORDS[k], part: "hook", lead, brass: k === 7 ? "fall" : k === 6 ? "push" : null, ...extra }));
const chorus = (extra = {}) => CHORUS.map((lead, k) => ({ chord: CHORUS_CHORDS[k], part: "chorus", lead, brass: k === 7 ? "fall" : "answer", ...extra }));
const vamp = (part, n, extra = {}) => Array.from({ length: n }, (_, k) => ({ chord: k % 2 ? "A9" : "Em9", part, ...extra }));
// The groove's last two bars turn round to B7 so the loop leans back into the hook.
const groove = (extra = {}) => [...vamp("groove", 6, extra), { chord: "Cmaj7", part: "groove", brass: "push", ...extra }, { chord: ["B7sus", "B7"], part: "groove", brass: "fall", ...extra }];
const head = "0:2:E5:u>a 3:1:G5:e 4:3:A5:o>a";

// Title: four bars of the groove opening up, the hook, the chorus, a breakdown with the head as a teaser, and the
// hook again with the bell, whose B7 leans back into bar 1.
const TITLE = [
  ...vamp("intro", 4),
  ...hook({ pad: true }),
  ...chorus({ pad: true, arp: true }),
  ...vamp("break", 4, { pad: true }).map((bar, k) => ({ ...bar, lead: k === 1 || k === 3 ? head : undefined })),
  ...hook({ pad: true, bell: true }),
];

// Gameplay loop: hook, chorus, instrumental groove. Rendered as four stems (STEM_OF); every bar carries the whole
// arrangement and the stems split it by track. The tension tracks exist only here.
const RUN = [...hook({ bell: true, arp: true }), ...chorus({ bell: true, arp: true, pad: true }), ...groove({ arp: true, pad: true })];

export const STEM_OF = {
  kick: "base",
  pump: "base",
  clap: "base",
  ohat: "base",
  bass: "base",
  stab: "lift",
  talk: "lift",
  brass: "lift",
  riser: "lift",
  chat: "full",
  crash: "full",
  pad: "full",
  bell: "full",
  arp: "full",
  pulse: "tension",
  tick: "tension",
  strings: "tension",
};

// [step, semitones over the root, length in 16ths, velocity]. `7` is the fifth; `s` is the chord's seventh.
const RIFF = [
  [0, 0, 2, 1],
  [3, 12, 1, 0.75],
  [4, 0, 1, 0.55],
  [6, 12, 2, 0.9],
  [8, 7, 1, 0.8],
  [10, "s", 1, 0.85],
  [11, 12, 1, 0.6],
  [12, 0, 2, 0.95],
  [14, 12, 1, 0.7],
  [15, "s", 1, 0.6],
];
const STAB_HITS = [
  [2, 1, 0.85],
  [6, 2, 0.9],
  [10, 1, 0.8],
  [13, 2, 1],
];
const ARP_ORDER = [0, 2, 1, 3, 2, 0, 3, 1, 0, 2, 1, 3, 3, 2, 1, 0];

// Filter sweep per part: [value at the part's first bar, value at its end].
const SWEEPS = {
  stab: { intro: [320, 3200], hook: [2600, 3400], chorus: [3000, 5200], groove: [2200, 4600], break: [380, 2400] },
  stabQ: { intro: [4.4, 2], hook: [2.2, 2.2], chorus: [1.8, 1.8], groove: [3.6, 2.4], break: [4.6, 3.2] },
  arp: { intro: [1200, 1800], hook: [1500, 1900], chorus: [1900, 3200], groove: [1400, 3600], break: [900, 1800] },
  pad: { intro: [1100, 1600], hook: [1700, 2100], chorus: [2000, 2800], groove: [1800, 2400], break: [700, 1900] },
};

function sections(form) {
  const out = [];
  form.forEach(({ part }, b) => {
    if (out.length && out[out.length - 1].part === part) out[out.length - 1].end = b + 1;
    else out.push({ part, start: b, end: b + 1 });
  });
  return out;
}

function automation(form) {
  const out = {};
  for (const [name, table] of Object.entries(SWEEPS)) {
    const points = [];
    for (const { part, start, end } of sections(form)) {
      const [a, b] = table[part];
      points.push([start, a], [end - 0.05, b]);
    }
    out[name] = curve(points, { log: name !== "stabQ" });
  }
  return out;
}

function arrange(form, { loop = false, tension = false } = {}) {
  const at = (b) => form[loop ? (b + form.length) % form.length : b];
  const chordAt = (b, step = 0) => {
    const c = at(b)?.chord;
    return CHORDS[Array.isArray(c) ? c[step < 8 ? 0 : 1] : c];
  };
  const secs = sections(form);
  const t = (name, voice, gain, extra = {}) => ({ name, voice, gain, events: [], ...extra });
  const kick = t("kick", "kick", 0.62, { trigger: true });
  const pump = t("pump", "none", 0, { trigger: true });
  const clap = t("clap", "clap", 0.5, { reverb: 0.14 });
  const ohat = t("ohat", "hat", 0.38);
  const chat = t("chat", "hat", 0.5);
  const crash = t("crash", "crash", 0.13, { reverb: 0.2 });
  const riser = t("riser", "riser", 0.15, { reverb: 0.3 });
  const bass = t("bass", "discoBass", 0.27, { sidechain: 0.45 });
  const stab = t("stab", "stab", 1.15, { sidechain: 0.55, reverb: 0.1, delay: 0.06, hp: 200 });
  const brass = t("brass", "brass", 0.3, { sidechain: 0.3, reverb: 0.16, hp: 180, pan: 0.12 });
  const pad = t("pad", "pad", 0.5, { sidechain: 0.7, reverb: 0.3, hp: 160 });
  const talk = t("talk", "talkLine", 0.76, { line: true, opts: { shadow: 0.22, glide: 0.03 }, sidechain: 0.12, reverb: 0.18, delay: 0.12, hp: 150 });
  const bell = t("bell", "bell", 0.24, { reverb: 0.25, delay: 0.3 });
  const arp = t("arp", "arp", 0.18, { sidechain: 0.4, delay: 0.22, reverb: 0.1, hp: 300, pan: 0.18 });
  const pulse = t("pulse", "arp", 0.2, { sidechain: 0.5, hp: 220, pan: -0.2 });
  const tick = t("tick", "hat", 0.42);
  const strings = t("strings", "pad", 0.3, { sidechain: 0.3, reverb: 0.2, hp: 400 });

  form.forEach((bar, b) => {
    const { part } = bar;
    const c0 = chordAt(b);
    const sec = secs.find((s) => s.start <= b && b < s.end);
    const first = b === sec.start;
    const last = b === sec.end - 1;
    const sinceStart = b - sec.start;
    const drums = part !== "break";
    for (const s of [0, 4, 8, 12]) {
      if (!drums) pump.events.push(ev(b, s, 1, "C1"));
      else if (!(last && part === "groove" && s === 12 && !loop)) kick.events.push(ev(b, s, 1, "C1"));
    }
    if (drums && (part !== "intro" || sinceStart >= 2)) {
      clap.events.push(ev(b, 4, 1, "C1", 1), ev(b, 12, 1, "C1", 1));
      for (const s of [2, 6, 10, 14]) ohat.events.push(ev(b, s, 1, "C1", 1, { open: true }));
      for (const [s, iv, len, vel] of RIFF) {
        const c = chordAt(b, s);
        bass.events.push(ev(b, s, len * 0.85, midi(c.root) + (iv === "s" ? c.seventh : iv), vel));
      }
    }
    if (drums && part !== "intro")
      for (let s = 0; s < 16; s++) if (s % 4 !== 2) chat.events.push(ev(b, s, 1, "C1", [0.5, 0.24, 0, 0.34][s % 4]));
    if (last && (part === "intro" || part === "break" || part === "groove")) {
      for (let s = 8; s < 16; s++) clap.events.push(ev(b, s, 1, "C1", 0.25 + ((s - 8) / 7) * 0.6));
      riser.events.push(ev(b, 0, 16, "C1", 1));
    }
    if (first) crash.events.push(ev(b, 0, 1, "C1", part === "intro" || part === "break" ? 0.6 : 1));
    for (const [s, len, vel] of STAB_HITS) {
      const c = chordAt(b, s);
      stab.events.push(ev(b, s, len, c.stab, vel));
    }
    const bh = (s, len, c, vel, extra) => brass.events.push(ev(b, s, len, c.stab, vel, { bright: 3000, ...extra }));
    if (bar.brass === "answer") bh(12, 2, chordAt(b, 12), 0.8, {}), bh(14, 2, chordAt(b + 1), 0.9, { attack: 0.015 });
    if (bar.brass === "push") bh(0, 3, c0, 0.9, {}), bh(6, 2, c0, 0.85, {}), bh(10, 4, c0, 1, {});
    if (bar.brass === "fall") bh(8, 6, chordAt(b, 8), 1, { bend: -2, release: 0.15 });
    if (bar.pad) pad.events.push(ev(b, 0, 16, c0.pad, 0.8, { attack: 0.25 }));
    if (bar.arp)
      for (let s = 0; s < 16; s++)
        arp.events.push(ev(b, s, 1, midi(chordAt(b, s).stab[ARP_ORDER[s]]) + 12, s % 4 === 0 ? 1 : 0.7, { ring: 0.15, decay: 20 }));
    if (bar.lead) {
      const notes = phrase(b, bar.lead, part === "break" ? 0.8 : 1);
      talk.events.push(...notes);
      if (bar.bell) bell.events.push(...notes.map((n) => ({ ...n, note: midi(n.note) + 12, vel: 0.9 })));
    }
    if (tension) {
      // A clock in the music: the chord's root two octaves up on every 16th, accents on the beat, an extra hat
      // on every 16th, and a high string tremolo on the root and fifth.
      for (let s = 0; s < 16; s++) {
        const r = midi(chordAt(b, s).root) + 36;
        pulse.events.push(ev(b, s, 1, s % 2 ? r + 12 : r, s % 4 === 0 ? 1 : 0.62, { ring: 0.12, decay: 26 }));
        tick.events.push(ev(b, s, 1, "C1", s % 2 ? 0.55 : 0.85, { pan: s % 2 ? 0.55 : -0.55 }));
        strings.events.push(ev(b, s, 0.8, [r - 12, r - 5], s % 4 === 0 ? 0.9 : 0.6, { attack: 0.01, release: 0.06 }));
      }
    }
  });
  const tracks = [kick, pump, clap, ohat, chat, crash, riser, bass, stab, brass, pad, talk, bell, arp];
  return tension ? [...tracks, pulse, tick, strings] : tracks;
}

const song = (form, extra) => ({
  bpm: BPM,
  bars: form.length,
  seed: 17,
  master: 0.6,
  limit: false,
  auto: automation(form),
  ...extra,
  tracks: arrange(form, { loop: !!extra?.loop, tension: !!extra?.tension }),
});

export const title = () => render(song(TITLE, { loop: true }));

export function stems() {
  const full = song(RUN, { loop: true, tension: true, seed: 37 });
  const names = (stem) => Object.keys(STEM_OF).filter((k) => STEM_OF[k] === stem);
  return Object.fromEntries(["base", "lift", "full", "tension"].map((s) => [s, render(full, { only: names(s) })]));
}

// One-shots. Every sting stays inside E dorian so it sits on whatever bar of the stems is playing.
const once = (bars, tail, tracks, auto = {}) =>
  render({ bpm: BPM, bars, tail, seed: 19, master: 0.9, limit: false, auto: { pad: () => 2600, stab: () => 3600, stabQ: () => 1.4, arp: () => 2600, ...auto }, tracks });

// Checkpoint: the gate. Two bright bell pings a fifth apart over a brass B to E, short enough to sit under the
// split on screen. It plays at every stop that is not ahead of the personal best, so it never sounds like a loss.
export function checkpoint() {
  return once(0.5, 0.9, [
    { name: "bell", voice: "bell", gain: 0.3, reverb: 0.25, delay: 0.15, events: phrase(0, "0:1:B5 2:3:E6", 1) },
    { name: "brass", voice: "brass", gain: 0.38, reverb: 0.18, events: [ev(0, 0, 1.5, ["F#4", "A4", "B4"], 0.8, { bright: 2600 }), ev(0, 2, 4, ["G4", "B4", "E5"], 1, { bright: 3000, release: 0.25 })] },
    { name: "kick", voice: "kick", gain: 0.4, events: [ev(0, 2, 1, "C1", 1)] },
  ]);
}

// Ahead: a split ahead of the personal best. A pentatonic run up the bell and arp into an Em9 brass hit with a crash.
export function ahead() {
  const run = "0:1:E5 1:1:G5 2:1:A5 3:1:B5 4:1:D6 5:3:E6";
  return once(0.5, 1.4, [
    { name: "bell", voice: "bell", gain: 0.3, reverb: 0.25, delay: 0.2, events: phrase(0, run, 1) },
    { name: "arp", voice: "arp", gain: 0.24, reverb: 0.15, events: phrase(0, run, 1).map((n) => ({ ...n, accent: true })) },
    { name: "brass", voice: "brass", gain: 0.42, reverb: 0.2, events: [ev(0, 5, 6, ["E4", "G4", "B4", "D5", "F#5"], 1, { bright: 3600, release: 0.35 })] },
    { name: "crash", voice: "crash", gain: 0.12, reverb: 0.2, events: [ev(0, 5, 1, "C1", 1)] },
    { name: "kick", voice: "kick", gain: 0.5, events: [ev(0, 5, 1, "C1", 1)] },
  ]);
}

// Finish: the watch stops at the dump. The run climbs an octave further, the brass lands Em9 then Eadd9 with the
// crash, and the bell rings it out.
export function finish() {
  const run = "0:1:E5 1:1:G5 2:1:A5 3:1:B5 4:1:D6 5:1:E6 6:1:G6 7:1:A6 8:6:B6";
  return once(1, 1.8, [
    { name: "bell", voice: "bell", gain: 0.28, reverb: 0.3, delay: 0.25, events: phrase(0, run, 1) },
    { name: "arp", voice: "arp", gain: 0.22, reverb: 0.15, events: phrase(0, run, 1).map((n) => ({ ...n, accent: true })) },
    { name: "brass", voice: "brass", gain: 0.44, reverb: 0.22, events: [ev(0, 8, 3, ["E4", "G4", "B4", "D5", "F#5"], 1, { bright: 3600 }), ev(0, 11, 8, CHORDS.Eadd9.stab, 1, { bright: 3800, release: 0.45 })] },
    { name: "crash", voice: "crash", gain: 0.14, reverb: 0.25, events: [ev(0, 8, 1, "C1", 1)] },
    { name: "kick", voice: "kick", gain: 0.55, events: [ev(0, 8, 1, "C1", 1), ev(0, 11, 1, "C1", 0.8)] },
  ]);
}

// The result card: after the stems power down, the talkbox sings the head over Cmaj7 and B7 and lands on E.
export function result() {
  const pad = { name: "pad", voice: "pad", gain: 0.34, reverb: 0.35, events: [] };
  pad.events.push(
    ev(0, 0, 8, CHORDS.Cmaj7.pad, 0.9, { attack: 0.12 }),
    ev(0, 8, 8, CHORDS.B7.pad, 0.9, { attack: 0.12 }),
    ev(1, 0, 20, CHORDS.Eadd9.pad, 1, { attack: 0.1, release: 2 }),
  );
  const stab = { name: "stab", voice: "stab", gain: 0.36, reverb: 0.25, delay: 0.2, events: [ev(1, 0, 14, CHORDS.Eadd9.stab, 0.9)] };
  const talk = {
    name: "talk",
    voice: "talkLine",
    line: true,
    opts: { shadow: 0.25, glide: 0.05 },
    gain: 0.62,
    reverb: 0.28,
    delay: 0.18,
    events: [...phrase(0, "0:2:E5:u>a 3:1:G5:e 4:3:A5:o>a 8:2:B5:e 10:6:A5:i>a"), ...phrase(1, "0:2:G5:o 2:16:E5:u>a")],
  };
  const bell = { name: "bell", voice: "bell", gain: 0.14, reverb: 0.3, delay: 0.35, events: phrase(1, "0:1:B6 3:1:G6 6:1:E6", 0.8) };
  return once(2, 3.4, [pad, stab, talk, bell], { pad: curve([[0, 1800], [2, 3200]]), stab: () => 2400 });
}
