import { CLASSES, DAMAGE_PER_MUSCLE, HUSTLE_PER_SMARTS, MAX_LEVEL, PEP_PER_GRIT, PROTECTION_PER_GRIT, SKILL_DAMAGE_PER_SMARTS, STAT_POINTS_PER_LEVEL, xpToNext } from '../content/classes';
import { GEAR_BY_ID } from '../content/items';
import { MAX_RANK, TIER_LEVELS, classSkills, skillDef } from '../content/skills';
import { itemStats, makeConsumable, starterGear } from './items';
import { SLOTS, type Character, type ClassId, type Item, type Stats } from './types';

export const INVENTORY_SIZE = 40;
export const STASH_SIZE = 80;
export const BELT_SIZE = 4;

export function newCharacter(classId: ClassId, name: string): Character {
  const def = CLASSES[classId];
  const c: Character = {
    name,
    classId,
    level: 1,
    xp: 0,
    statPoints: 0,
    skillPoints: 1,
    base: { ...def.base },
    skills: {},
    hotbar: [null, null, null, null],
    equipment: {},
    inventory: Array(INVENTORY_SIZE).fill(null),
    stash: Array(STASH_SIZE).fill(null),
    belt: Array(BELT_SIZE).fill(null),
    acorns: 20,
    waypoints: ['town'],
    quests: { q1: 'offered', q6: 'offered' },
    heard: [],
    difficulty: 'normal',
    overtimeUnlocked: false,
    nextUid: 1,
  };
  c.equipment.weapon = starterGear(c, def.startWeapon);
  c.equipment.feet = starterGear(c, 'canvasShoes');
  c.belt[0] = makeConsumable(c, 'waterBottle', 5);
  c.belt[1] = makeConsumable(c, 'coffeeThermos', 3);
  c.belt[3] = makeConsumable(c, 'dispatchRadio', 1);
  return c;
}

export interface Derived {
  muscle: number;
  grit: number;
  smarts: number;
  maxPep: number;
  maxHustle: number;
  pepRegen: number;
  hustleRegen: number;
  protection: number;
  // Tool hit range, after Muscle and bonuses.
  minDamage: number;
  maxDamage: number;
  swingsPerSecond: number;
  reach: number;
  moveSpeed: number;
  skillDamageMult: number;
  pepOnHit: number;
  acornFind: number;
  itemFind: number;
  bonusSkills: number;
  damageTakenMult: number;
  slipProof: boolean;
  casterTool: boolean;
}

export function gearStats(c: Character): Stats {
  const total: Stats = {};
  for (const slot of SLOTS) {
    const item = c.equipment[slot];
    if (!item) continue;
    for (const [k, v] of Object.entries(itemStats(item))) total[k as keyof Stats] = (total[k as keyof Stats] ?? 0) + (v as number);
  }
  return total;
}

export interface GearChange {
  label: string;
  before: string;
  after: string;
  // +1 better, -1 worse.
  sign: 1 | -1;
}

// What putting this item on would change, measured on the character as a whole (so Muscle,
// percentages and set-wide bonuses all count): one row per stat that moves.
export function compareGear(c: Character, item: Item): GearChange[] {
  const slot = GEAR_BY_ID[item.base]?.slot;
  if (!slot || c.equipment[slot] === item) return [];
  const now = derive(c);
  const next = derive({ ...c, equipment: { ...c.equipment, [slot]: item } });
  const rows: GearChange[] = [];
  const num = (label: string, a: number, b: number, fmt: (v: number) => string = (v) => String(Math.round(v)), higherIsBetter = true) => {
    if (fmt(a) === fmt(b)) return;
    rows.push({ label, before: fmt(a), after: fmt(b), sign: (b > a) === higherIsBetter ? 1 : -1 });
  };
  num('Protection', now.protection, next.protection);
  const avg = (d: Derived) => (d.minDamage + d.maxDamage) / 2;
  if (now.minDamage !== next.minDamage || now.maxDamage !== next.maxDamage) {
    rows.push({ label: 'Tool damage', before: `${now.minDamage}–${now.maxDamage}`, after: `${next.minDamage}–${next.maxDamage}`, sign: avg(next) >= avg(now) ? 1 : -1 });
  }
  num('Swings a second', now.swingsPerSecond, next.swingsPerSecond, (v) => v.toFixed(2));
  num('Skill damage', now.skillDamageMult, next.skillDamageMult, (v) => `+${Math.round((v - 1) * 100)}%`);
  num('Skill ranks', now.bonusSkills, next.bonusSkills, (v) => `+${v}`);
  num('Pep', now.maxPep, next.maxPep);
  num('Hustle', now.maxHustle, next.maxHustle);
  num('Pep a second', now.pepRegen, next.pepRegen, (v) => v.toFixed(1));
  num('Hustle a second', now.hustleRegen, next.hustleRegen, (v) => v.toFixed(1));
  num('Pep on hit', now.pepOnHit, next.pepOnHit);
  num('Walking speed', now.moveSpeed, next.moveSpeed);
  num('Muscle', now.muscle, next.muscle);
  num('Grit', now.grit, next.grit);
  num('Smarts', now.smarts, next.smarts);
  num('Better gear found', now.itemFind, next.itemFind, (v) => `+${Math.round(v)}%`);
  num('More acorns found', now.acornFind, next.acornFind, (v) => `+${Math.round(v)}%`);
  if (now.slipProof !== next.slipProof) rows.push({ label: 'Slips in puddles', before: now.slipProof ? 'never' : 'yes', after: next.slipProof ? 'never' : 'yes', sign: next.slipProof ? 1 : -1 });
  return rows;
}

// A skill's effective rank: points spent plus +skills from gear (only if at least one point is in it).
export function skillRank(c: Character, id: string, bonus = derive(c).bonusSkills): number {
  const base = c.skills[id] ?? 0;
  return base > 0 ? base + bonus : 0;
}

export function derive(c: Character): Derived {
  const g = gearStats(c);
  const def = CLASSES[c.classId];
  const muscle = c.base.muscle + (g.muscle ?? 0);
  const grit = c.base.grit + (g.grit ?? 0);
  const smarts = c.base.smarts + (g.smarts ?? 0);
  const bonusSkills = (g.allSkills ?? 0) + (g.classSkills ?? 0);
  const safetyRecord = (c.skills.safetyRecord ?? 0) > 0 ? (c.skills.safetyRecord ?? 0) + bonusSkills : 0;
  const stayHydrated = (c.skills.stayHydrated ?? 0) > 0 ? (c.skills.stayHydrated ?? 0) + bonusSkills : 0;
  const maxPep = Math.round((30 + grit * PEP_PER_GRIT + c.level * def.pepPerLevel + (g.maxPep ?? 0)) * (1 + 0.05 * safetyRecord));
  const maxHustle = Math.round(15 + smarts * HUSTLE_PER_SMARTS + c.level * def.hustlePerLevel + (g.maxHustle ?? 0));
  const weapon = c.equipment.weapon;
  const base = weapon ? GEAR_BY_ID[weapon.base] : undefined;
  const [wMin, wMax] = base?.damage ?? [1, 3];
  const mult = (1 + muscle * DAMAGE_PER_MUSCLE) * (1 + (g.damagePct ?? 0) / 100);
  const minDamage = Math.max(1, Math.round((wMin + (g.minDamage ?? 0)) * mult));
  const maxDamage = Math.max(minDamage, Math.round((wMax + (g.maxDamage ?? 0)) * mult));
  return {
    muscle,
    grit,
    smarts,
    maxPep,
    maxHustle,
    // Slow, but not Diablo 2's no-life-regen and two-minute mana: the bot (which never
    // backs off) died over and over at those rates.
    pepRegen: maxPep * (0.0015 + 0.004 * stayHydrated) + (g.pepRegen ?? 0),
    hustleRegen: maxHustle / 90 + (g.hustleRegen ?? 0),
    protection: Math.round((grit * PROTECTION_PER_GRIT + (g.protection ?? 0)) * (1 + (g.protectionPct ?? 0) / 100)),
    minDamage,
    maxDamage,
    swingsPerSecond: (base?.speed ?? 1.3) * (1 + (g.attackSpeed ?? 0) / 100),
    reach: base?.reach ?? 80,
    moveSpeed: 255 * (1 + (g.moveSpeed ?? 0) / 100),
    skillDamageMult: (1 + smarts * SKILL_DAMAGE_PER_SMARTS) * (1 + (g.skillDamagePct ?? 0) / 100),
    pepOnHit: (g.pepOnHit ?? 0) + (stayHydrated > 0 ? 1 + stayHydrated : 0),
    acornFind: g.acornFind ?? 0,
    itemFind: g.itemFind ?? 0,
    bonusSkills,
    damageTakenMult: 1 - Math.min(0.3, 0.015 * safetyRecord),
    slipProof: (g.slipProof ?? 0) > 0,
    casterTool: base?.style === 'caster',
  };
}

// Damage after Protection: each point of Protection is worth a little less than the last.
export function mitigate(damage: number, protection: number, attackerLevel: number): number {
  const reduction = protection / (protection + 25 + attackerLevel * 6);
  return damage * (1 - Math.min(0.75, reduction));
}

// Adds XP and handles any level-ups. Returns the levels gained.
export function gainXp(c: Character, amount: number): number {
  if (c.level >= MAX_LEVEL) return 0;
  c.xp += Math.max(0, Math.round(amount));
  let gained = 0;
  while (c.level < MAX_LEVEL && c.xp >= xpToNext(c.level)) {
    c.xp -= xpToNext(c.level);
    c.level++;
    c.statPoints += STAT_POINTS_PER_LEVEL;
    c.skillPoints += 1;
    gained++;
  }
  return gained;
}

// Diablo 2's level-gap rule: full XP within 5 levels, then a steep drop either way.
const XP_BELOW = [0.81, 0.62, 0.43, 0.24, 0.05];
const XP_ABOVE = [0.88, 0.68, 0.36, 0.15, 0.02];

export function xpScale(heroLevel: number, monsterLevel: number): number {
  const gap = monsterLevel - heroLevel;
  if (Math.abs(gap) <= 5) return 1;
  const table = gap > 0 ? XP_ABOVE : XP_BELOW;
  return table[Math.min(Math.abs(gap), 10) - 6] ?? 0.05;
}

export type SkillLock = 'ok' | 'level' | 'prereq' | 'max' | 'points';

export function canLearn(c: Character, id: string): SkillLock {
  const def = skillDef(id);
  if (c.skillPoints <= 0) return 'points';
  if ((c.skills[id] ?? 0) >= MAX_RANK) return 'max';
  if (c.level < TIER_LEVELS[def.tier]) return 'level';
  if (def.tier > 0) {
    const prev = classSkills(c.classId).find((s) => s.tree === def.tree && s.tier === def.tier - 1);
    if (prev && (c.skills[prev.id] ?? 0) <= 0) return 'prereq';
  }
  return 'ok';
}

export function learn(c: Character, id: string): boolean {
  if (canLearn(c, id) !== 'ok') return false;
  const first = (c.skills[id] ?? 0) === 0;
  c.skills[id] = (c.skills[id] ?? 0) + 1;
  c.skillPoints--;
  // New active skills go on the first empty hotkey.
  if (first && skillDef(id).kind !== 'passive') {
    const empty = c.hotbar.indexOf(null);
    if (empty >= 0) c.hotbar[empty] = id;
  }
  return true;
}

export function spendStat(c: Character, stat: 'muscle' | 'grit' | 'smarts'): boolean {
  if (c.statPoints <= 0) return false;
  c.base[stat]++;
  c.statPoints--;
  return true;
}
