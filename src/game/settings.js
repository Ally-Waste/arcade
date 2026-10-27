import { characterName } from "./character.js";

// Settings persist as { chosen }: only what the player picked. Device
// defaults (the phone tier, reduced motion) are computed on every load, so a
// default that changes reaches every player who never overrode it.
const VALID = {
  quality: (v) => v === "high" || v === "auto" || v === "low",
  motion: (v) => typeof v === "boolean",
  muted: (v) => typeof v === "boolean",
  character: (v) => characterName(v) === v,
};
// Records without `chosen` held every setting, written on every load, so a
// saved value is only a choice where no build ever defaulted to it. The
// character keeps its saved value as it always has, and motion off is kept
// because a stale reduced-motion default errs toward comfort.
const LEGACY = {
  quality: (v) => v === "auto",
  motion: (v) => v === false,
  muted: (v) => v === true,
  character: VALID.character,
};

const isRecord = (x) =>
  typeof x === "object" && x !== null && !Array.isArray(x);

export function resolveSettings(saved, defaults) {
  const legacy = !isRecord(saved?.chosen);
  const record = legacy ? (isRecord(saved) ? saved : {}) : saved.chosen;
  const keeps = legacy ? LEGACY : VALID;
  const chosen = {};
  for (const [key, keep] of Object.entries(keeps))
    if (Object.hasOwn(record, key) && keep(record[key])) chosen[key] = record[key];
  return { values: { ...defaults, ...chosen }, chosen };
}
