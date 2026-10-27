// Candidate A, "Curbside Disco". D major, 124 BPM. Disco stabs, octave bass,
// offbeat open hats and a talkbox lead carrying the hook.
import { render, curve, ev, phrase, timing } from "./song.mjs";
import { midi, stereo, mixAt, powerDown } from "./dsp.mjs";
import { HOOK, HOOK_ANSWER, head } from "./theme.mjs";

export const BPM = 124;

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

const PREVIEW_FORM = [
  ...["Gmaj7", "Aadd9", "F#m7", "Bm7"].map((c) => ({ chord: c, part: "intro" })),
  ...["Gmaj7", "Aadd9", "F#m7", "Bm7", "Gmaj7", "Aadd9", "F#m7", "Bm7"].map((c, k) => ({ chord: c, part: "hook", crash: k === 4 })),
  ...["Em7", "F#m7", "Gmaj7", ["A7sus", "A7"]].map((c) => ({ chord: c, part: "turn" })),
  { chord: "Gmaj7", part: "tag" },
  { chord: "Dadd9", part: "end" },
];

const chordAt = (form, bar, step = 0) => {
  const c = form[bar]?.chord;
  return CHORDS[Array.isArray(c) ? c[step < 8 ? 0 : 1] : c];
};

const STAB_HITS = [
  [0, 1, 0.55],
  [3, 2, 0.9],
  [6, 2, 0.85],
  [10, 2, 0.9],
  [14, 2, 1],
];

function arrange(form, { lead = [], bells = [] } = {}) {
  const t = (name, voice, gain, extra = {}) => ({ name, voice, gain, events: [], ...extra });
  const kick = t("kick", "kick", 0.6, { trigger: true });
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

  form.forEach(({ part }, b) => {
    const end = part === "end";
    const c0 = chordAt(form, b);
    if (end) {
      kick.events.push(ev(b, 0, 1, "C1"));
      crash.events.push(ev(b, 0, 1, "C1", 1));
      bass.events.push(ev(b, 0, 10, c0.root));
      stab.events.push(ev(b, 0, 12, c0.stab, 1));
      pad.events.push(ev(b, 0, 14, c0.pad, 0.8, { release: 1.2 }));
      return;
    }
    const lastIntro = part === "intro" && form[b + 1]?.part !== "intro";
    const lastTurn = part === "turn" && form[b + 1]?.part !== "turn";
    for (const s of [0, 4, 8, 12]) {
      if (lastIntro && s === 12) continue;
      if (lastTurn && s >= 8) continue;
      kick.events.push(ev(b, s, 1, "C1"));
    }
    const full = part !== "intro" || b >= 2;
    if (full) {
      clap.events.push(ev(b, 4, 1, "C1", 1), ev(b, 12, 1, "C1", 1));
      for (const s of [2, 6, 10, 14]) ohat.events.push(ev(b, s, 1, "C1", 1, { open: true }));
      for (let s = 0; s < 16; s += 2) {
        const r = midi(chordAt(form, b, s).root);
        bass.events.push(ev(b, s, 1.5, s % 4 === 0 ? r : r + 12, s % 4 === 0 ? 1 : 0.82));
      }
    }
    if (part !== "intro") {
      for (let s = 0; s < 16; s++) {
        if (s % 4 === 2) continue;
        chat.events.push(ev(b, s, 1, "C1", [0.5, 0.22, 0, 0.32][s % 4]));
      }
    }
    if (lastIntro || lastTurn) {
      for (let s = 8; s < 16; s++) clap.events.push(ev(b, s, 1, "C1", 0.25 + ((s - 8) / 7) * 0.6));
      riser.events.push(ev(b, 0, 16, "C1", 1));
    }
    if (form[b - 1]?.part !== part || form[b].crash)
      crash.events.push(ev(b, 0, 1, "C1", part === "intro" ? 0.6 : 1));
    for (const [s, len, vel] of STAB_HITS) {
      if (part === "tag" && s === 14) continue;
      const c = s === 14 ? chordAt(form, b + 1) : chordAt(form, b, s);
      if (!c) continue;
      stab.events.push(ev(b, s, len, c.stab, vel));
    }
    if ((part === "hook" && form[b - 4]?.part === "hook") || part === "turn" || part === "tag")
      pad.events.push(ev(b, 0, 16, c0.pad, 0.8, { attack: 0.25 }));
  });

  talk.events = lead;
  bell.events = bells;
  return [kick, clap, ohat, chat, crash, riser, bass, stab, pad, talk, bell];
}

function previewLead() {
  const out = [];
  out.push(...phrase(3, head("D5", "B4"), 0.8));
  for (const pass of [4, 8]) {
    HOOK.forEach((line, k) => {
      const answer = pass === 8 && k === 3;
      out.push(...phrase(pass + k, answer ? HOOK_ANSWER : line));
    });
  }
  out.push(
    ...phrase(12, head("B4", "G4")),
    ...phrase(13, head("C#5", "A4")),
    ...phrase(14, head("D5", "B4")),
    ...phrase(15, "0:2:E5:u>a 2:2:E5:u>a 4:2:D5:i>e 6:2:E5:e 8:2:F#5:e 10:2:G5:i 12:4:A5:o>a"),
    ...phrase(16, head("D5", "B4", "12:2:E5:e 14:18:F#5:i>a")),
  );
  return out;
}

function previewBells() {
  const out = [];
  for (const k of [0, 1, 2]) for (const n of phrase(8 + k, HOOK[k], 0.9)) out.push({ ...n, note: midi(n.note) + 12 });
  return out;
}

const AUTO = {
  stab: curve([
    [0, 300],
    [3.9, 2600],
    [4, 3000],
    [8, 3600],
    [11.95, 4200],
    [12, 850],
    [15.8, 6200],
    [16, 4200],
  ]),
  stabQ: curve(
    [
      [0, 4.2],
      [4, 1.8],
      [11.95, 1.8],
      [12, 4.5],
      [15.8, 3],
      [16, 1.8],
    ],
    { log: false },
  ),
  pad: curve([
    [0, 1100],
    [16, 2600],
  ]),
};

export function preview() {
  return render({
    bpm: BPM,
    bars: PREVIEW_FORM.length,
    tail: 3,
    seed: 11,
    master: 0.6,
    auto: AUTO,
    tracks: arrange(PREVIEW_FORM, { lead: previewLead(), bells: previewBells() }),
  });
}

// Game-over sting: the groove powers down mid-bar, then the talkbox sings the
// hook's second-bar answer over ii-V-I and finally lands on the tonic.
export function sting() {
  const { bar } = timing(BPM);
  const groove = render({
    bpm: BPM,
    bars: 2,
    tail: 0,
    seed: 12,
    master: 0.6,
    auto: { ...AUTO, stab: () => 3600, stabQ: () => 1.8 },
    tracks: arrange(
      [
        { chord: "Gmaj7", part: "hook" },
        { chord: "Aadd9", part: "hook" },
      ],
      { lead: phrase(0, HOOK[0]) },
    ),
  });
  powerDown(groove, bar * 0.5, 1.15, 1.4);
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
  const outro = render({
    bpm: BPM,
    bars: 2,
    tail: 3.6,
    seed: 13,
    master: 0.9,
    auto: { pad: curve([[0, 1800], [2, 3200]]), stab: () => 2400, stabQ: () => 1.4 },
    tracks: [pad, stab, talk, bell],
  });
  const at = bar * 0.5 + 1.25;
  const out = stereo(Math.round((at + outro[0].length / 48000) * 48000));
  mixAt(out, groove, 0);
  mixAt(out, outro, at);
  return out;
}
