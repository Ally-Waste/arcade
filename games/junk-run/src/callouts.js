// Comic call-outs: a burst with one word when something happens. Flavour only: nothing here scores. Which word,
// and whether it shows at all, is a pure choice made here: the moments offered in a frame compete by priority (a
// nailed stop beats grit beats a bonk beats air beats a shortcut beats a drift or a clean line), one burst at a time,
// with a short cooldown between them, and nothing but the dump's while the finale has the screen. Words rotate so the
// same one never comes twice in a row. A bonk is play: never a word that blames.

export const CALLOUTS = {
  nailed: { priority: 6, tone: "good", words: ["NAILED IT!", "BULLSEYE!"] },
  grit: { priority: 5, tone: "good", words: ["GRIT!"] },
  hit: { priority: 4, tone: "hit", words: ["BONK!", "BOING!"] },
  air: { priority: 3, tone: "good", words: ["WHOOSH!", "AIR!", "SKY HIGH!"] },
  shortcut: { priority: 2.5, tone: "good", words: ["SHORTCUT!"] },
  drift: { priority: 2, tone: "good", words: ["SKRRT!", "SWOOSH!"] },
  line: { priority: 2, tone: "good", words: ["SMOOTH!", "CLEAN LINE!"] },
  finale: { priority: 9, tone: "good", words: ["KA-BLAM!"] },
};
export const CALLOUT_RULES = { cooldown: 0.8, hitMin: 2 }; // s between bursts; m/s below which a hit is a scrape

export function createCallouts(rules = CALLOUT_RULES) {
  const next = Object.fromEntries(Object.keys(CALLOUTS).map((k) => [k, 0]));
  const offered = { kind: null, speed: 0 };
  let ready = 0; // time the next burst may show
  return {
    // A moment this frame. speed: m/s of a hit.
    offer(kind, speed = 0) {
      if (kind === "hit" && speed < rules.hitMin) return;
      if (offered.kind && CALLOUTS[offered.kind].priority >= CALLOUTS[kind].priority) return;
      offered.kind = kind;
      offered.speed = speed;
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
      // Bigger for a harder hit, and biggest for the finale.
      out.scale = kind === "finale" ? 1.7 : kind === "hit" ? 0.8 + 0.6 * Math.min(1, (offered.speed - rules.hitMin) / 8) : 1;
      return out;
    },
  };
}
