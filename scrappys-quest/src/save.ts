import { SKILL_BY_ID } from './content/skills';
import { sortBelt } from './engine/inventory';
import type { Character } from './engine/types';

// Skills renamed when the trees moved to real Ally work. Sorting Spray was retired; its points come back.
const RENAMED_SKILLS: Record<string, string | null> = {
  recycleToss: 'bagToss',
  sortingSpray: null,
  compostBomb: 'cardboardBreakdown',
  baleRoller: 'rollingTote',
  recyclingStorm: 'fullRoute',
  leafBlower: 'wetFloorSign',
  coldBrew: 'courtesyNotice',
  fiveStarService: 'zeroIncidents',
  steelToeStomp: 'breakItDown',
  spinCycle: 'strapDown',
  tailgateRush: 'dollyDash',
  secondWind: 'stayHydrated',
  // The Valet's trees became Pitch In and Cart Crew.
  shortcut: null,
  wetFloorSign: null,
  leakProofBag: null,
  courtesyNotice: null,
};

function migrateSkills(c: Character) {
  for (const [old, now] of Object.entries(RENAMED_SKILLS)) {
    const rank = c.skills[old];
    if (rank === undefined) continue;
    delete c.skills[old];
    if (now) c.skills[now] = rank;
    else c.skillPoints += rank;
    c.hotbar = c.hotbar.map((id) => (id === old ? now : id));
  }
  // Zero Incidents became always-on, so it can't sit on a hotkey.
  c.hotbar = c.hotbar.map((id) => (id && SKILL_BY_ID[id]?.kind !== 'passive' ? id : null));
}

// Named for the game's working title; kept so existing saves carry over.
const KEY = 'long-haul:characters:v1';

export function loadCharacters(): Character[] {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as Character[];
    if (!Array.isArray(list)) return [];
    // Older saves predate the townspeople's side job.
    for (const c of list) {
      c.heard ??= [];
      c.quests.q6 ??= 'offered';
      // Jobs used to start themselves; one nobody told you about is still on offer.
      for (const [id, state] of Object.entries(c.quests)) if (state === 'active' && !c.heard.includes(id)) c.quests[id] = 'offered';
      migrateSkills(c);
      sortBelt(c);
    }
    return list;
  } catch {
    return [];
  }
}

// Saves a character into its slot (or a new slot when slot < 0). Returns the slot used.
export function saveCharacter(character: Character, slot: number): number {
  const list = loadCharacters();
  const index = slot >= 0 && slot < list.length ? slot : list.length;
  list[index] = character;
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage can be full or blocked; the game keeps running.
  }
  return index;
}

export function deleteCharacter(slot: number) {
  const list = loadCharacters();
  list.splice(slot, 1);
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(list));
  } catch {
    // Ignore.
  }
}
