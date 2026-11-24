import type { ClassId } from '../engine/types';

export interface ClassDef {
  id: ClassId;
  name: string;
  blurb: string;
  rig: string;
  portrait: string;
  base: { muscle: number; grit: number; smarts: number };
  // Pep and Hustle gained per level, on top of what stats give.
  pepPerLevel: number;
  hustlePerLevel: number;
  trees: [string, string];
  startWeapon: string;
}

export const CLASSES: Record<ClassId, ClassDef> = {
  valet: {
    id: 'valet',
    name: 'Valet',
    blurb: 'Quick and clever. Tosses bags and boxes from afar, or calls in a crew of valet carts to do the ramming.',
    rig: 'valetSquirrel',
    portrait: 'rigs/heroes/portraitValet',
    base: { muscle: 10, grit: 12, smarts: 20 },
    pepPerLevel: 3,
    hustlePerLevel: 2,
    trees: ['Pitch In', 'Cart Crew'],
    startWeapon: 'flashlight',
  },
  tech: {
    id: 'tech',
    name: 'Tech',
    blurb: 'Big lifts, safe lifts. Hauls bulky items, breaks them down, and keeps the crew safe.',
    rig: 'techSquirrel',
    portrait: 'rigs/heroes/portraitTech',
    base: { muscle: 20, grit: 18, smarts: 8 },
    pepPerLevel: 8,
    hustlePerLevel: 1,
    trees: ['Heavy Lifting', 'Safety First'],
    startWeapon: 'trashGrabber',
  },
};

// Stat points per level, and the per-point effects (also shown in the character panel).
export const STAT_POINTS_PER_LEVEL = 3;
export const PEP_PER_GRIT = 3;
export const HUSTLE_PER_SMARTS = 1.5;
// Each point of Muscle adds this much tool damage, and each point of Smarts this much skill damage.
export const DAMAGE_PER_MUSCLE = 0.012;
export const SKILL_DAMAGE_PER_SMARTS = 0.01;
export const PROTECTION_PER_GRIT = 0.5;
export const MAX_LEVEL = 30;

// Total XP to reach each level, from Diablo 2's experience table (index 0 is level 1).
const XP_TOTAL = [
  0, 500, 1500, 3750, 7875, 14175, 22680, 32886, 44396, 57715, 72144, 90180, 112725, 140906, 176132, 220165, 275207, 344008, 430010, 537513, 671891,
  839864, 1049830, 1312287, 1640359, 2050449, 2563061, 3203826, 4004783, 5005979,
];

// XP needed to go from this level to the next.
export function xpToNext(level: number): number {
  const at = XP_TOTAL[level - 1] ?? 0;
  return (XP_TOTAL[level] ?? at * 1.25) - at;
}
