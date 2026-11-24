// Comic call-outs: a burst with one word when something good happens. Unsafe driving is not a burst; it is a
// ticket (hud.js) with what it was and what it cost, so the two never read alike. Which word, and whether it shows
// at all, is a pure choice made here: the moments offered in a frame compete by priority (a nailed stop beats a
// clean leg), one burst at a time with a short cooldown between them, and nothing but the dump's while the finale
// has the screen. Words rotate so the same one never comes twice in a row.

export const CALLOUTS = {
  nailed: { priority: 6, tone: "good", words: ["NAILED IT!", "BULLSEYE!"] },
  clean: { priority: 5, tone: "good", words: ["CLEAN!", "SMOOTH!", "PRO!"] },
  finale: { priority: 9, tone: "good", words: ["KA-BLAM!"] },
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
