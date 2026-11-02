import type { ChampionMod, MonsterAi } from '../engine/types';

export interface MonsterMove {
  name: string;
  kind: 'melee' | 'lob' | 'shot' | 'charge' | 'slam' | 'breath' | 'summon';
  damage: [number, number];
  // How close the monster wants to be, and the hit's reach or projectile speed.
  range: number;
  windup: number;
  recovery: number;
  cooldown: number;
  radius?: number;
  summon?: { defId: string; count: number };
  weight?: number;
}

export interface MonsterDef {
  id: string;
  name: string;
  rig: string;
  // Display scale for the rig (enemy rigs are 512 px, boss rigs 768 px).
  scale: number;
  radius: number;
  hp: number;
  speed: number;
  xp: number;
  ai: MonsterAi;
  moves: MonsterMove[];
  // Packs in a zone come in these sizes (Diablo 2-sized: Fallen-like swarms of 5–8, zombie-like groups of 3–5).
  pack?: [number, number];
  boss?: boolean;
  // Seconds a hard hit staggers it.
  stagger: number;
}

const melee = (damage: [number, number], range = 70, windup = 0.35, cooldown = 1.3): MonsterMove => ({ name: 'swing', kind: 'melee', damage, range, windup, recovery: 0.35, cooldown });

export const MONSTERS: Record<string, MonsterDef> = {
  bagGrunt: { id: 'bagGrunt', name: 'Bag Grunt', rig: 'bagGrunt', scale: 0.26, radius: 26, hp: 12, speed: 150, xp: 33, ai: 'melee', moves: [melee([1, 3], 70, 0.45, 1.8)], pack: [3, 5], stagger: 0.3 },
  litterBug: { id: 'litterBug', name: 'Litter Bug', rig: 'litterBug', scale: 0.22, radius: 18, hp: 4, speed: 245, xp: 18, ai: 'melee', moves: [melee([1, 2], 55, 0.3, 1.4)], pack: [5, 8], stagger: 0.25 },
  boxBrute: { id: 'boxBrute', name: 'Box Brute', rig: 'boxBrute', scale: 0.28, radius: 34, hp: 30, speed: 105, xp: 60, ai: 'melee', moves: [melee([4, 8], 85, 0.7, 2.3)], pack: [1, 3], stagger: 0.15 },
  leakyBag: {
    id: 'leakyBag',
    name: 'Leaky Bag',
    rig: 'leakyBag',
    scale: 0.26,
    radius: 26,
    hp: 8,
    speed: 130,
    xp: 28,
    ai: 'ranged',
    moves: [{ name: 'lob', kind: 'lob', damage: [2, 4], range: 420, windup: 0.5, recovery: 0.5, cooldown: 2.4, radius: 60 }],
    pack: [3, 5],
    stagger: 0.3,
  },
  wishcycler: {
    id: 'wishcycler',
    name: 'Wishcycler',
    rig: 'wishcycler',
    scale: 0.27,
    radius: 28,
    hp: 14,
    speed: 130,
    xp: 36,
    ai: 'charger',
    moves: [{ name: 'roll', kind: 'charge', damage: [4, 7], range: 420, windup: 0.8, recovery: 0.9, cooldown: 3.2 }, melee([3, 5], 70)],
    pack: [2, 4],
    stagger: 0.25,
  },
  trashPanda: { id: 'trashPanda', name: 'Trash Panda', rig: 'trashPanda', scale: 0.25, radius: 22, hp: 9, speed: 255, xp: 30, ai: 'thief', moves: [melee([1, 3], 60, 0.25, 1.3)], pack: [3, 5], stagger: 0.3 },

  overflow: {
    id: 'overflow',
    name: 'The Overflow',
    rig: 'overflow',
    scale: 0.34,
    radius: 70,
    hp: 255,
    speed: 75,
    xp: 360,
    ai: 'boss',
    boss: true,
    stagger: 0,
    moves: [
      { name: 'slam', kind: 'melee', damage: [8, 13], range: 140, windup: 0.7, recovery: 0.6, cooldown: 1.8, weight: 3 },
      { name: 'bagToss', kind: 'lob', damage: [7, 11], range: 520, windup: 0.6, recovery: 0.6, cooldown: 2.5, radius: 70, weight: 2 },
      { name: 'callBags', kind: 'summon', damage: [0, 0], range: 900, windup: 0.9, recovery: 0.6, cooldown: 9, summon: { defId: 'bagGrunt', count: 3 }, weight: 1 },
    ],
  },
  couchPotato: {
    id: 'couchPotato',
    name: 'Couch Potato',
    rig: 'couchPotato',
    scale: 0.32,
    radius: 64,
    hp: 470,
    speed: 80,
    xp: 500,
    ai: 'boss',
    boss: true,
    stagger: 0,
    moves: [
      { name: 'flop', kind: 'melee', damage: [10, 15], range: 150, windup: 0.6, recovery: 0.6, cooldown: 1.6, weight: 3 },
      { name: 'charge', kind: 'charge', damage: [11, 17], range: 600, windup: 0.8, recovery: 1, cooldown: 4, weight: 2 },
      { name: 'callBugs', kind: 'summon', damage: [0, 0], range: 900, windup: 0.9, recovery: 0.6, cooldown: 10, summon: { defId: 'litterBug', count: 5 }, weight: 1 },
    ],
  },
  mattressMonster: {
    id: 'mattressMonster',
    name: 'Mattress Monster',
    rig: 'mattressMonster',
    scale: 0.32,
    radius: 60,
    hp: 555,
    speed: 95,
    xp: 650,
    ai: 'boss',
    boss: true,
    stagger: 0,
    moves: [
      { name: 'bounce', kind: 'slam', damage: [12, 19], range: 520, windup: 0.6, recovery: 0.8, cooldown: 3, radius: 170, weight: 3 },
      { name: 'flop', kind: 'melee', damage: [10, 15], range: 140, windup: 0.5, recovery: 0.5, cooldown: 1.5, weight: 2 },
      { name: 'callBoxes', kind: 'summon', damage: [0, 0], range: 900, windup: 1, recovery: 0.6, cooldown: 12, summon: { defId: 'boxBrute', count: 2 }, weight: 1 },
    ],
  },
  fridgeasaurus: {
    id: 'fridgeasaurus',
    name: 'Fridge-a-saurus',
    rig: 'fridgeasaurus',
    scale: 0.32,
    radius: 66,
    hp: 650,
    speed: 90,
    xp: 800,
    ai: 'boss',
    boss: true,
    stagger: 0,
    moves: [
      { name: 'chomp', kind: 'melee', damage: [14, 21], range: 150, windup: 0.55, recovery: 0.6, cooldown: 1.5, weight: 3 },
      { name: 'coldBreath', kind: 'breath', damage: [6, 9], range: 380, windup: 0.6, recovery: 0.8, cooldown: 4, weight: 2 },
      { name: 'callBugs', kind: 'summon', damage: [0, 0], range: 900, windup: 0.9, recovery: 0.6, cooldown: 10, summon: { defId: 'litterBug', count: 4 }, weight: 1 },
    ],
  },
  compactorKing: {
    id: 'compactorKing',
    name: 'Compactor King',
    rig: 'compactorKing',
    scale: 0.34,
    radius: 74,
    hp: 890,
    speed: 70,
    xp: 1050,
    ai: 'boss',
    boss: true,
    stagger: 0,
    moves: [
      { name: 'ram', kind: 'melee', damage: [16, 24], range: 220, windup: 0.8, recovery: 0.7, cooldown: 1.8, weight: 3 },
      { name: 'crownToss', kind: 'shot', damage: [12, 18], range: 650, windup: 0.6, recovery: 0.6, cooldown: 3, weight: 2 },
      { name: 'stomp', kind: 'slam', damage: [13, 19], range: 400, windup: 0.8, recovery: 0.8, cooldown: 5, radius: 220, weight: 2 },
      { name: 'callBoxes', kind: 'summon', damage: [0, 0], range: 900, windup: 1, recovery: 0.6, cooldown: 11, summon: { defId: 'boxBrute', count: 2 }, weight: 1 },
    ],
  },
  // The Valet's summoned helper.
  valetCart: { id: 'valetCart', name: 'Valet Cart', rig: '', scale: 1, radius: 26, hp: 60, speed: 260, xp: 0, ai: 'cart', moves: [melee([5, 9], 65, 0.2, 0.9)], stagger: 0.1 },
};

export function monsterDef(id: string): MonsterDef {
  const def = MONSTERS[id];
  if (!def) throw new Error(`Unknown monster ${id}`);
  return def;
}

// Monster level scaling, fitted to Diablo 2's Normal monsters (the Fallen line: level 1, 5, 7 and 10
// have 1–4, 4–9, 4–12 and 8–19 hit points, hit for 1–2 up to 3–7, and give 18, 42, 53 and 72 XP).
export const hpAt = (base: number, level: number) => Math.round(base * (1 + 0.45 * (level - 1)));
export const damageAt = (base: number, level: number) => base * (1 + 0.26 * (level - 1));
export const xpAt = (base: number, level: number) => Math.round(base * (1 + 0.33 * (level - 1)));

export interface ChampionDef {
  id: ChampionMod;
  name: string;
  blurb: string;
}

export const CHAMPIONS: Record<ChampionMod, ChampionDef> = {
  extraMessy: { id: 'extraMessy', name: 'Extra Messy', blurb: 'Lots more Mess to clean up' },
  speedy: { id: 'speedy', name: 'Speedy', blurb: 'Moves and swings faster' },
  stinky: { id: 'stinky', name: 'Stinky', blurb: 'Leaves a stink cloud where it walks' },
  sticky: { id: 'sticky', name: 'Sticky', blurb: 'Its hits slow you down' },
  splitting: { id: 'splitting', name: 'Splitting', blurb: 'Breaks into litter bugs when cleaned up' },
};

// Silly names for champion pack leaders.
export const CHAMPION_FIRST = ['Big', 'Old', 'Lil', 'Sir', 'Captain', 'Grumpy', 'Soggy', 'Rusty', 'Mighty'];
export const CHAMPION_LAST = ['Barry', 'Bagsworth', 'Crumbles', 'McLitter', 'Wrapper', 'Crinkle', 'Sogsby', 'Rindsley', 'Peelington'];
