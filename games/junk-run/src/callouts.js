// Comic call-outs: a burst with one word when something happens. Good moments (a nailed stop, the dump) burst in the
// HUD's yellow-green; the wild ones the examiner counts (a car smashed, big air, a red light run) burst orange, keyed
// by the infraction's own name, and main.js adds how many so far ("SMASH! ×3") so the chaos builds up to the
// damage report. Speeding and tailgating go on too long to be moments and only show on the report. Which word, and
// whether it shows at all, is a pure choice made here: the moments offered in a frame compete by priority (the dump
// beats a nailed stop beats a smash), one burst at a time with a short cooldown between them, and nothing but the
// dump's while the finale has the screen. Words rotate so the same one never comes twice in a row.

export const CALLOUTS = {
  nailed: { priority: 6, tone: "good", words: ["NAILED IT!", "BULLSEYE!"] },
  hustle: { priority: 6, tone: "good", words: ["HUSTLE!", "JUST MADE IT!"] },
  finale: { priority: 9, tone: "good", words: ["KA-BLAM!"] },
  collision: { priority: 5, tone: "hit", words: ["SMASH!", "WHAM!", "CRUNCH!", "BONK!"] },
  airborne: { priority: 5, tone: "hit", words: ["BIG AIR!", "WHEEE!", "AIRBORNE!"] },
  building: { priority: 4, tone: "hit", words: ["OOF!", "THUD!"] },
  redLight: { priority: 4, tone: "hit", words: ["RED LIGHT!", "RAN IT!"] },
  wrongWay: { priority: 3, tone: "hit", words: ["WRONG WAY!", "ONE WAY!"] },
  sidewalk: { priority: 3, tone: "hit", words: ["SIDEWALK!", "SHORTCUT!"] },
  cutOff: { priority: 3, tone: "hit", words: ["SORRY!", "SCOOCH!"] },
  skid: { priority: 2, tone: "hit", words: ["DRIFT!", "SKRRT!"] },
};
export const CALLOUT_RULES = { cooldown: 0.8 }; // s between bursts

export function createCallouts(rules = CALLOUT_RULES) {
  const next = Object.fromEntries(Object.keys(CALLOUTS).map((k) => [k, 0]));
  const offered = { kind: null };
  let ready = 0; // time the next burst may show
  return {
    // A moment this frame.
    offer(kind) {
      if (offered.kind && CALLOUTS[offered.kind].priority >= CALLOUTS[kind].priority) return;
      offered.kind = kind;
    },
    // The burst to show now, or null. suppressed: the finale's camera has the screen.
    take(time, suppressed = false, out = {}) {
      const kind = offered.kind;
      offered.kind = null;
      if (!kind || (suppressed && kind !== "finale") || (time < ready && kind !== "finale")) return null;
      ready = time + rules.cooldown;
      const c = CALLOUTS[kind];
      const word = c.words[next[kind] % c.words.length];
      next[kind]++;
      out.kind = kind;
      out.tone = c.tone;
      out.word = word;
      out.scale = kind === "finale" ? 1.7 : 1;
      return out;
    },
  };
}
