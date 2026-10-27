import { characterName } from "./character.js";

export function resolveSettings(saved, defaults) {
  const chosen = saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  const values = { ...defaults, ...chosen };
  values.character = characterName(values.character);
  return { values, chosen };
}
