// "Curbside Disco", the Breezeway Rush soundtrack. D major, 124 BPM. Disco
// stabs, octave bass, offbeat open hats and a talkbox lead carrying the hook.
//
// Each piece is a form: one entry per bar with its chord, its part and what
// plays on top (lead line, pad, bell octave, arp). Every track is generated
// from the form, so the title loop and the gameplay stems share one sound.
import { render, curve, ev, phrase } from "./song.mjs";
import { midi } from "./dsp.mjs";
import { HOOK, HOOK_ANSWER, head } from "./theme.mjs";
import { BPM } from "../../src/game/music-tracks.js";

const CHORDS = {
  Gmaj7: { root: "G2", stab: ["D4", "F#4", "G4", "B4"], pad: ["G3", "B3", "D4", "F#4"] },
  Aadd9: { root: "A2", stab: ["C#4", "E4", "A4", "B4"], pad: ["A3", "C#4", "E4", "B4"] },
  "F#m7": { root: "F#2", stab: ["C#4", "E4", "F#4", "A4"], pad: ["F#3", "A3", "C#4", "E4"] },
  Bm7: { root: "B1", stab: ["D4", "F#4", "A4", "B4"], pad: ["B2", "D3", "F#3", "A3"] },
  Em7: { root: "E2", stab: ["B3", "D4", "E4", "G4"], pad: ["E3", "G3", "B3", "D4"] },
  A7sus: { root: "A2", stab: ["D4", "E4", "G4", "A4"], pad: ["A3", "D4", "E4", "G4"] },
  A7: { root: "A2", stab: ["C#4", "E4", "G4", "A4"], pad: ["A3", "C#4", "E4", "G4"] },
  Dadd9: { root: "D2", stab: ["D4", "E4", "F#4", "A4"], pad: ["D3", "F#3", "A3", "E4"] },
};

const HOOK_CHORDS = ["Gmaj7", "Aadd9", "F#m7", "Bm7"];

// Form builders. `extra` sets flags on every bar of the section.
const hook = (answer, extra = {}) =>
  HOOK.map((line, k) => ({ chord: HOOK_CHORDS[k], part: "hook", lead: answer && k === 3 ? HOOK_ANSWER : line, ...extra }));
const turn = (extra = {}) =>
  [
    { chord: "Em7", lead: head("B4", "G4") },
    { chord: "F#m7", lead: head("C#5", "A4") },
    { chord: "Gmaj7", lead: head("D5", "B4") },
    { chord: ["A7sus", "A7"], lead: "0:2:E5:u>a 2:2:E5:u>a 4:2:D5:i>e 6:2:E5:e 8:2:F#5:e 10:2:G5:i 12:4:A5:o>a" },
  ].map((bar) => ({ ...bar, part: "turn", ...extra }));
const groove = (extra = {}) => HOOK_CHORDS.map((chord) => ({ chord, part: "groove", ...extra }));
const breakdown = (extra = {}) =>
  HOOK_CHORDS.map((chord, k) => ({ chord, part: "break", lead: k === 3 ? head("D5", "B4") : undefined, ...extra }));

// Title screen: the hook straight away, a filtered breakdown halfway, and an
// instrumental groove that hands back to the hook at the loop point.
const TITLE = [
  ...hook(false),
  ...hook(true, { pad: true }),
  ...turn({ pad: true }),
  ...breakdown({ pad: true }),
  ...hook(false, { pad: true, bell: true }),
  ...hook(true, { pad: true, bell: true }),
  ...turn({ pad: true }),
  ...groove({ pad: true, arp: true }),
];

// Gameplay loop. Rendered as three stems (see STEM_OF); every bar carries the
// full arrangement and the stems split it by track.
const RUN = [
  ...hook(false, { bell: true, arp: true }),
  ...hook(true, { bell: true, arp: true, pad: true }),
  ...turn({ bell: true, arp: true, pad: true }),
  ...groove({ arp: true, pad: true }),
];

export const STEM_OF = {
  kick: "base",
  pump: "base",
  clap: "base",
  ohat: "base",
  bass: "base",
  stab: "lift",
  talk: "lift",
  riser: "lift",
  chat: "full",
  crash: "full",
  pad: "full",
  bell: "full",
  arp: "full",
};

const STAB_HITS = [
  [0, 1, 0.55],
  [3, 2, 0.9],
  [6, 2, 0.85],
  [10, 2, 0.9],
  [14, 2, 1],
];
const ARP_ORDER = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 1, 2, 3];

// Filter sweep per part: [value at the part's first bar, value at its end].
const SWEEPS = {
  stab: { intro: [300, 2600], hook: [3000, 3800], turn: [850, 6200], break: [380, 2800], groove: [4000, 4200], tag: [4200, 4200], end: [4200, 4200] },
  stabQ: { intro: [4.2, 2.2], hook: [1.8, 1.8], turn: [4.5, 3], break: [4.6, 3.2], groove: [1.8, 1.8], tag: [1.8, 1.8], end: [1.8, 1.8] },
  arp: { intro: [1200, 1800], hook: [1600, 2000], turn: [900, 4200], break: [900, 1800], groove: [2400, 2600], tag: [2400, 2400], end: [2400, 2400] },
  pad: { intro: [1100, 1600], hook: [1800, 2200], turn: [1600, 2600], break: [700, 1900], groove: [2200, 2200], tag: [2600, 2600], end: [2600, 2600] },
};

// Consecutive bars of one part form a section: [{ part, start, end }].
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

function arrange(form, { loop = false } = {}) {
  const at = (b) => form[loop ? (b + form.length) % form.length : b];
  const chordAt = (b, step = 0) => {
    const c = at(b)?.chord;
    return CHORDS[Array.isArray(c) ? c[step < 8 ? 0 : 1] : c];
  };
  const t = (name, voice, gain, extra = {}) => ({ name, voice, gain, events: [], ...extra });
  const kick = t("kick", "kick", 0.6, { trigger: true });
  const pump = t("pump", "none", 0, { trigger: true });
  const clap = t("clap", "clap", 0.48, { reverb: 0.14 });
  const ohat = t("ohat", "hat", 0.4);
  const chat = t("chat", "hat", 0.55);
  const crash = t("crash", "crash", 0.14, { reverb: 0.2 });
  const riser = t("riser", "riser", 0.16, { reverb: 0.3 });
  const bass = t("bass", "discoBass", 0.26, { sidechain: 0.5 });
  const stab = t("stab", "stab", 1.3, { sidechain: 0.6, reverb: 0.12, delay: 0.05, hp: 180 });
  const pad = t("pad", "pad", 0.55, { sidechain: 0.7, reverb: 0.3, hp: 160 });
  const talk = t("talk", "talkLine", 0.78, { line: true, opts: { shadow: 0.25 }, sidechain: 0.12, reverb: 0.2, delay: 0.14, hp: 150 });
  const bell = t("bell", "bell", 0.26, { reverb: 0.25, delay: 0.3 });
  const arp = t("arp", "arp", 0.2, { sidechain: 0.4, delay: 0.25, reverb: 0.1, hp: 300, pan: -0.15 });

  form.forEach((bar, b) => {
    const { part } = bar;
    const c0 = chordAt(b);
    if (part === "end") {
      kick.events.push(ev(b, 0, 1, "C1"));
      crash.events.push(ev(b, 0, 1, "C1", 1));
      bass.events.push(ev(b, 0, 10, c0.root));
      stab.events.push(ev(b, 0, 12, c0.stab, 1));
      pad.events.push(ev(b, 0, 14, c0.pad, 0.8, { release: 1.2 }));
      return;
    }
    const first = at(b - 1)?.part !== part;
    const last = at(b + 1)?.part !== part;
    const drums = part !== "break";
    if (drums)
      for (const s of [0, 4, 8, 12]) {
        if (last && part === "intro" && s === 12) continue;
        if (last && part === "turn" && s >= 8) continue;
        kick.events.push(ev(b, s, 1, "C1"));
      }
    else for (const s of [0, 4, 8, 12]) pump.events.push(ev(b, s, 1, "C1"));

    const sinceStart = b - sections(form).find((sec) => sec.start <= b && b < sec.end).start;
    if (drums && (part !== "intro" || sinceStart >= 2)) {
      clap.events.push(ev(b, 4, 1, "C1", 1), ev(b, 12, 1, "C1", 1));
      for (const s of [2, 6, 10, 14]) ohat.events.push(ev(b, s, 1, "C1", 1, { open: true }));
      for (let s = 0; s < 16; s += 2) {
        const r = midi(chordAt(b, s).root);
        bass.events.push(ev(b, s, 1.5, s % 4 === 0 ? r : r + 12, s % 4 === 0 ? 1 : 0.82));
      }
    }
    if (drums && part !== "intro")
      for (let s = 0; s < 16; s++) if (s % 4 !== 2) chat.events.push(ev(b, s, 1, "C1", [0.5, 0.22, 0, 0.32][s % 4]));
    if (last && (part === "intro" || part === "turn" || part === "break")) {
      for (let s = 8; s < 16; s++) clap.events.push(ev(b, s, 1, "C1", 0.25 + ((s - 8) / 7) * 0.6));
      riser.events.push(ev(b, 0, 16, "C1", 1));
    }
    if (first || bar.crash) crash.events.push(ev(b, 0, 1, "C1", part === "intro" || part === "break" ? 0.6 : 1));
    for (const [s, len, vel] of STAB_HITS) {
      if (part === "tag" && s === 14) continue;
      const c = s === 14 ? chordAt(b + 1) : chordAt(b, s);
      if (c) stab.events.push(ev(b, s, len, c.stab, vel));
    }
    if (bar.pad) pad.events.push(ev(b, 0, 16, c0.pad, 0.8, { attack: 0.25 }));
    if (bar.arp)
      for (let s = 0; s < 16; s++)
        arp.events.push(ev(b, s, 1, midi(chordAt(b, s).stab[ARP_ORDER[s]]) + 12, s % 4 === 0 ? 1 : 0.7, { ring: 0.16, decay: 18 }));
    if (bar.lead) {
      const notes = phrase(b, bar.lead, part === "break" ? 0.8 : 1);
      talk.events.push(...notes);
      if (bar.bell) bell.events.push(...notes.map((n) => ({ ...n, note: midi(n.note) + 12, vel: 0.9 })));
    }
  });
  return [kick, pump, clap, ohat, chat, crash, riser, bass, stab, pad, talk, bell, arp];
}

const song = (form, extra) => ({
  bpm: BPM,
  bars: form.length,
  seed: 11,
  master: 0.6,
  limit: false,
  auto: automation(form),
  ...extra,
  tracks: arrange(form, { loop: !!extra?.loop }),
});

export const title = () => render(song(TITLE, { loop: true }));

export function stems() {
  const full = song(RUN, { loop: true, seed: 31 });
  const names = (stem) => Object.keys(STEM_OF).filter((k) => STEM_OF[k] === stem);
  return { base: render(full, { only: names("base") }), lift: render(full, { only: names("lift") }), full: render(full, { only: names("full") }) };
}

// The game-over tail. The game first powers the live stems down like a
// stopped turntable; then the talkbox sings the hook's second bar over
// ii-V-I and lands on the tonic for the first time.
export function sting() {
  const pad = { name: "pad", voice: "pad", gain: 0.34, reverb: 0.35, events: [] };
  pad.events.push(
    ev(0, 0, 8, CHORDS.Em7.pad, 0.9, { attack: 0.12 }),
    ev(0, 8, 8, CHORDS.A7sus.pad, 0.9, { attack: 0.12 }),
    ev(1, 0, 20, CHORDS.Dadd9.pad, 1, { attack: 0.1, release: 2 }),
  );
  const stab = { name: "stab", voice: "stab", gain: 0.36, reverb: 0.25, delay: 0.2, events: [ev(1, 0, 14, CHORDS.Dadd9.stab, 0.9)] };
  const talk = {
    name: "talk",
    voice: "talkLine",
    line: true,
    opts: { shadow: 0.25, glide: 0.06 },
    gain: 0.62,
    reverb: 0.28,
    delay: 0.18,
    events: [...phrase(0, "0:4:F#5:u>a 6:2:E5:e 8:2:D5:o 10:6:E5:e>a"), ...phrase(1, "0:18:D5:u>a")],
  };
  const bell = { name: "bell", voice: "bell", gain: 0.14, reverb: 0.3, delay: 0.35, events: phrase(1, "0:1:A6 3:1:F#6 6:1:D6", 0.8) };
  return render({
    bpm: BPM,
    bars: 2,
    tail: 3.6,
    seed: 13,
    master: 0.9,
    limit: false,
    auto: { pad: curve([[0, 1800], [2, 3200]]), stab: () => 2400, stabQ: () => 1.4 },
    tracks: [pad, stab, talk, bell],
  });
}
