import { AFFIXES, CONSUMABLES, GEAR, GEAR_BY_ID, LEGENDARIES, RARE_FIRST, RARE_SECOND, type AffixDef, type GearBase } from '../content/items';
import { type Rng, pick, random, randomInt, range, weighted } from './rng';
import type { Affix, Character, Item, Rarity, Stats } from './types';

export function newUid(character: Character): number {
  return character.nextUid++;
}

export function isConsumable(item: Item): boolean {
  return item.base in CONSUMABLES;
}

export function gearBase(item: Item): GearBase | undefined {
  return GEAR_BY_ID[item.base];
}

export function makeConsumable(character: Character, base: string, count = 1): Item {
  const def = CONSUMABLES[base];
  if (!def) throw new Error(`Unknown consumable ${base}`);
  return { uid: newUid(character), base, rarity: 'basic', level: 1, name: def.name, affixes: [], count };
}

function rollAffixValue(rng: Rng, def: AffixDef, level: number): number {
  const t = Math.min(1, Math.max(0, (level - 1) / 29));
  const lo = def.low[0] + (def.high[0] - def.low[0]) * t;
  const hi = def.low[1] + (def.high[1] - def.low[1]) * t;
  const v = range(rng, lo, hi);
  // Small regen values keep one decimal; everything else is whole.
  return def.stat === 'pepRegen' || def.stat === 'hustleRegen' ? Math.round(v * 10) / 10 : Math.max(1, Math.round(v));
}

function rollAffixes(rng: Rng, base: GearBase, level: number, count: number): Affix[] {
  const pool = AFFIXES.filter((a) => a.slots.includes(base.slot) && (a.minLevel ?? 0) <= level);
  const out: Affix[] = [];
  const used = new Set<string>();
  for (let i = 0; i < count && used.size < pool.length; i++) {
    const def = weighted(rng, pool.filter((a) => !used.has(a.stat)).map((a) => ({ weight: a.weight, value: a })));
    used.add(def.stat);
    out.push({ stat: def.stat, value: rollAffixValue(rng, def, level) });
  }
  return out;
}

function nameFor(rng: Rng, base: GearBase, rarity: Rarity, affixes: Affix[]): string {
  if (rarity === 'heavyDuty') return `${pick(rng, RARE_FIRST)} ${pick(rng, RARE_SECOND[base.slot])}`;
  if (rarity !== 'upgraded') return base.name;
  const prefix = affixes.map((a) => AFFIXES.find((d) => d.stat === a.stat)?.prefix).find(Boolean);
  const suffix = affixes.map((a) => AFFIXES.find((d) => d.stat === a.stat)?.suffix).find(Boolean);
  return [prefix, base.name, suffix].filter(Boolean).join(' ');
}

// Bases a monster of this level can drop: anything up to its level, newer bases more often.
function pickBase(rng: Rng, level: number, slot?: GearBase['slot']): GearBase {
  const pool = GEAR.filter((g) => g.level <= level + 1 && (!slot || g.slot === slot));
  return weighted(rng, pool.map((g) => ({ weight: 1 + Math.max(0, 6 - (level - g.level) / 2), value: g })));
}

export function rollRarity(rng: Rng, itemFind: number, bonus = 0): Rarity {
  const mult = 1 + itemFind / 100 + bonus;
  const r = random(rng);
  // Before bonuses, like Diablo 2's low-level drops: about 1 in 5 magic, 1 in 50 rare, 1 in 125 unique.
  if (r < 0.008 * mult) return 'legendary';
  if (r < 0.008 * mult + 0.02 * mult) return 'heavyDuty';
  if (r < 0.008 * mult + 0.02 * mult + 0.2 * mult) return 'upgraded';
  return 'basic';
}

export function makeGear(rng: Rng, character: Character, level: number, rarity: Rarity, baseId?: string): Item {
  if (rarity === 'legendary') {
    const pool = LEGENDARIES.filter((l) => l.level <= level + 2 && (!baseId || l.base === baseId));
    if (pool.length > 0) {
      const leg = pick(rng, pool);
      const base = GEAR_BY_ID[leg.base] as GearBase;
      return {
        uid: newUid(character),
        base: leg.base,
        rarity: 'legendary',
        level: leg.level,
        name: leg.name,
        legendaryId: leg.id,
        affixes: Object.entries(leg.stats).map(([stat, value]) => ({ stat: stat as Affix['stat'], value: value as number })),
        protection: base.protection ? base.protection[1] : undefined,
      };
    }
    rarity = 'heavyDuty';
  }
  const base = baseId ? (GEAR_BY_ID[baseId] as GearBase) : pickBase(rng, level);
  const count = rarity === 'upgraded' ? 1 + randomInt(rng, 2) : rarity === 'heavyDuty' ? 3 + randomInt(rng, 3) : 0;
  const affixes = rollAffixes(rng, base, level, count);
  return {
    uid: newUid(character),
    base: base.id,
    rarity,
    level: Math.max(base.level, Math.min(level, base.level + 6)),
    name: nameFor(rng, base, rarity, affixes),
    affixes,
    protection: base.protection ? Math.round(range(rng, base.protection[0], base.protection[1] + 0.99) - 0.49) : undefined,
  };
}

export function starterGear(character: Character, weaponId: string): Item {
  const base = GEAR_BY_ID[weaponId] as GearBase;
  return { uid: newUid(character), base: weaponId, rarity: 'basic', level: 1, name: base.name, affixes: [] };
}

// Everything an item adds to its wearer: innate base stats plus affixes.
export function itemStats(item: Item): Stats {
  const out: Stats = {};
  const base = gearBase(item);
  for (const [k, v] of Object.entries(base?.innate ?? {})) out[k as keyof Stats] = (out[k as keyof Stats] ?? 0) + (v as number);
  for (const a of item.affixes) out[a.stat] = (out[a.stat] ?? 0) + a.value;
  if (item.protection) out.protection = (out.protection ?? 0) + item.protection;
  return out;
}

// What the item sells for, and the Supply Clerk's price to buy it.
export function sellValue(item: Item): number {
  const consumable = CONSUMABLES[item.base];
  if (consumable) return Math.max(1, Math.floor((consumable.price * (item.count ?? 1)) / 4));
  const rarityMult = { basic: 1, upgraded: 2.5, heavyDuty: 6, legendary: 12 }[item.rarity];
  return Math.round((4 + item.level * 3) * rarityMult);
}

export function buyPrice(item: Item): number {
  const consumable = CONSUMABLES[item.base];
  if (consumable) return consumable.price;
  return sellValue(item) * 4;
}

// The Supply Clerk's rotating stock: a few gear pieces near the hero's level.
export function shopStock(rng: Rng, character: Character): Item[] {
  const out: Item[] = [];
  const level = character.level;
  for (const slot of ['weapon', 'head', 'body', 'hands', 'feet'] as const) {
    for (let i = 0; i < 2; i++) {
      const base = pickBase(rng, level, slot);
      out.push(makeGear(rng, character, level, random(rng) < 0.45 ? 'upgraded' : 'basic', base.id));
    }
  }
  return out;
}
