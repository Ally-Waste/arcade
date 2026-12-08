import type { Rarity, Slot, StatId, Stats } from '../engine/types';

export interface GearBase {
  id: string;
  name: string;
  slot: Slot;
  level: number;
  // Armor: Protection range rolled once.
  protection?: [number, number];
  // Tools: damage range and swings per second.
  damage?: [number, number];
  speed?: number;
  reach?: number;
  // Built-in bonuses every copy has.
  innate?: Stats;
  // Caster tools are better for the Valet; heavy tools for the Tech.
  style?: 'melee' | 'caster';
}

export const GEAR: GearBase[] = [
  { id: 'bumpCap', name: 'Bump Cap', slot: 'head', level: 1, protection: [2, 3] },
  { id: 'capHardHat', name: 'Cap-Style Hard Hat', slot: 'head', level: 3, protection: [4, 6] },
  { id: 'ventedHardHat', name: 'Vented Hard Hat', slot: 'head', level: 6, protection: [6, 8], innate: { hustleRegen: 0.5 } },
  { id: 'fullBrimHardHat', name: 'Full-Brim Hard Hat', slot: 'head', level: 10, protection: [9, 12] },
  { id: 'headlampHelmet', name: 'Headlamp Helmet', slot: 'head', level: 13, protection: [11, 14], innate: { itemFind: 10 } },

  { id: 'meshVest', name: 'Mesh Safety Vest', slot: 'body', level: 1, protection: [3, 5], innate: { moveSpeed: 5 } },
  { id: 'class2Vest', name: 'Class 2 Vest', slot: 'body', level: 4, protection: [7, 10] },
  { id: 'surveyorVest', name: 'Surveyor Vest', slot: 'body', level: 7, protection: [10, 13], innate: { maxHustle: 10 } },
  { id: 'class3Jacket', name: 'Class 3 Jacket', slot: 'body', level: 10, protection: [15, 19] },
  { id: 'rainSlicker', name: 'Hi-Vis Rain Slicker', slot: 'body', level: 14, protection: [18, 23], innate: { slipProof: 1 } },

  { id: 'cottonGloves', name: 'Cotton Gloves', slot: 'hands', level: 1, protection: [1, 2] },
  { id: 'leatherGloves', name: 'Leather Work Gloves', slot: 'hands', level: 4, protection: [3, 4], innate: { damagePct: 5 } },
  { id: 'nitrileGloves', name: 'Nitrile Gloves', slot: 'hands', level: 7, protection: [2, 3], innate: { attackSpeed: 10 } },
  { id: 'cutGloves', name: 'Cut-Resistant Gloves', slot: 'hands', level: 10, protection: [5, 7] },

  { id: 'canvasShoes', name: 'Canvas Work Shoes', slot: 'feet', level: 1, protection: [1, 2], innate: { moveSpeed: 8 } },
  { id: 'leatherBoots', name: 'Leather Work Boots', slot: 'feet', level: 2, protection: [3, 5] },
  { id: 'steelToeBoots', name: 'Steel-Toe Boots', slot: 'feet', level: 6, protection: [7, 9], innate: { moveSpeed: -5 } },
  { id: 'rainBoots', name: 'Rubber Rain Boots', slot: 'feet', level: 9, protection: [4, 6], innate: { slipProof: 1, moveSpeed: 5 } },
  { id: 'compositeBoots', name: 'Composite-Toe Boots', slot: 'feet', level: 12, protection: [8, 11], innate: { moveSpeed: 10 } },

  { id: 'trashGrabber', name: 'Trash Grabber', slot: 'weapon', level: 1, damage: [3, 6], speed: 1.6, reach: 95, style: 'melee' },
  { id: 'pushBroom', name: 'Push Broom', slot: 'weapon', level: 3, damage: [5, 10], speed: 1.35, reach: 115, style: 'melee' },
  { id: 'snowShovel', name: 'Snow Shovel', slot: 'weapon', level: 7, damage: [10, 17], speed: 1.05, reach: 105, style: 'melee' },
  { id: 'heavyRake', name: 'Heavy Rake', slot: 'weapon', level: 11, damage: [14, 23], speed: 1.15, reach: 125, style: 'melee' },
  { id: 'flashlight', name: 'Flashlight', slot: 'weapon', level: 1, damage: [2, 4], speed: 1.4, reach: 85, style: 'caster', innate: { skillDamagePct: 10 } },
  { id: 'radio', name: 'Two-Way Radio', slot: 'weapon', level: 4, damage: [2, 5], speed: 1.4, reach: 85, style: 'caster', innate: { maxHustle: 15, hustleRegen: 0.5 } },
  { id: 'sprayBottle', name: 'Spray Bottle', slot: 'weapon', level: 8, damage: [3, 6], speed: 1.4, reach: 85, style: 'caster', innate: { skillDamagePct: 25 } },
  { id: 'allyTablet', name: 'Ally Home Tablet', slot: 'weapon', level: 12, damage: [4, 7], speed: 1.3, reach: 85, style: 'caster', innate: { allSkills: 1, maxHustle: 20 } },
];

export const GEAR_BY_ID: Record<string, GearBase> = Object.fromEntries(GEAR.map((g) => [g.id, g]));

export interface ConsumableDef {
  id: string;
  name: string;
  art: string;
  price: number;
  stack: number;
  pep?: number;
  hustle?: number;
  portal?: boolean;
  blurb: string;
}

export const CONSUMABLES: Record<string, ConsumableDef> = {
  waterBottle: { id: 'waterBottle', name: 'Water Bottle', art: 'items/waterBottle', price: 12, stack: 15, pep: 0.35, blurb: 'Restores 35% of your Pep.' },
  coffeeThermos: { id: 'coffeeThermos', name: 'Coffee Thermos', art: 'items/coffeeThermos', price: 12, stack: 15, hustle: 0.45, blurb: 'Restores 45% of your Hustle.' },
  sportsDrink: { id: 'sportsDrink', name: 'Sports Drink', art: 'items/sportsDrink', price: 30, stack: 10, pep: 0.3, hustle: 0.3, blurb: 'Restores 30% of your Pep and Hustle.' },
  dispatchRadio: { id: 'dispatchRadio', name: 'Dispatch Radio', art: 'items/dispatchRadio', price: 25, stack: 5, portal: true, blurb: 'Call a ride back to Ally Headquarters. The ride waits to bring you back.' },
};

// The belt's four slots, keys 1 to 4, each holding one stack of its own kind.
export const BELT_ORDER = ['waterBottle', 'coffeeThermos', 'sportsDrink', 'dispatchRadio'] as const;

export const RARITY_NAMES: Record<Rarity, string> = {
  basic: 'Basic',
  upgraded: 'Upgraded',
  heavyDuty: 'Heavy Duty',
  legendary: 'Legendary',
};

// Label colours (as 0xRRGGBB) for each rarity.
export const RARITY_COLORS: Record<Rarity, number> = {
  basic: 0xf4efe3,
  upgraded: 0x6ec6ff,
  heavyDuty: 0xffd84a,
  legendary: 0xff9a3c,
};

export interface AffixDef {
  stat: StatId;
  // The value range at item level 1 and at item level 30; it scales between.
  low: [number, number];
  high: [number, number];
  slots: Slot[];
  prefix?: string;
  suffix?: string;
  minLevel?: number;
  weight: number;
}

const ARMOR: Slot[] = ['head', 'body', 'hands', 'feet'];
const ALL: Slot[] = ['weapon', 'head', 'body', 'hands', 'feet'];

export const AFFIXES: AffixDef[] = [
  { stat: 'protection', low: [2, 4], high: [14, 26], slots: ARMOR, prefix: 'Sturdy', weight: 10 },
  { stat: 'protectionPct', low: [10, 20], high: [40, 70], slots: ARMOR, prefix: 'Reinforced', weight: 7 },
  { stat: 'maxPep', low: [4, 8], high: [30, 50], slots: ALL, prefix: 'Peppy', weight: 10 },
  { stat: 'maxHustle', low: [4, 8], high: [25, 40], slots: ALL, prefix: 'Bright', weight: 8 },
  { stat: 'damagePct', low: [10, 20], high: [50, 90], slots: ['weapon', 'hands'], prefix: 'Heavy', weight: 8 },
  { stat: 'minDamage', low: [1, 2], high: [5, 9], slots: ['weapon', 'hands'], prefix: 'Strong', weight: 6 },
  { stat: 'maxDamage', low: [2, 3], high: [8, 14], slots: ['weapon'], prefix: 'Mighty', weight: 6 },
  { stat: 'skillDamagePct', low: [8, 15], high: [35, 60], slots: ['weapon', 'head'], prefix: 'Clever', weight: 7 },
  { stat: 'attackSpeed', low: [8, 12], high: [20, 30], slots: ['weapon', 'hands'], prefix: 'Quick', weight: 6 },
  { stat: 'moveSpeed', low: [5, 8], high: [15, 25], slots: ['feet', 'body'], prefix: 'Brisk', weight: 7 },
  { stat: 'muscle', low: [1, 3], high: [8, 14], slots: ALL, suffix: 'of Muscle', weight: 6 },
  { stat: 'grit', low: [1, 3], high: [8, 14], slots: ALL, suffix: 'of Grit', weight: 6 },
  { stat: 'smarts', low: [1, 3], high: [8, 14], slots: ALL, suffix: 'of Smarts', weight: 6 },
  { stat: 'pepRegen', low: [0.3, 0.6], high: [1, 2], slots: ARMOR, suffix: 'of the Lunch Break', weight: 5 },
  { stat: 'hustleRegen', low: [0.2, 0.4], high: [0.8, 1.5], slots: ALL, suffix: 'of the Coffee Break', weight: 5 },
  { stat: 'pepOnHit', low: [1, 2], high: [4, 8], slots: ['weapon', 'hands'], suffix: 'of Second Wind', weight: 4 },
  { stat: 'acornFind', low: [10, 20], high: [40, 80], slots: ALL, suffix: 'of Savings', weight: 5 },
  { stat: 'itemFind', low: [8, 15], high: [25, 45], slots: ALL, suffix: 'of Lost and Found', weight: 4 },
  { stat: 'classSkills', low: [1, 1], high: [1, 2], slots: ['weapon', 'head'], suffix: 'of the Pro', minLevel: 8, weight: 2 },
  { stat: 'allSkills', low: [1, 1], high: [1, 1], slots: ['weapon', 'head', 'body'], suffix: 'of the Foreman', minLevel: 14, weight: 1 },
];

// Heavy Duty items get a made-up two-word name.
export const RARE_FIRST = ['Sunny', 'Steady', 'Lucky', 'Bold', 'Busy', 'Tidy', 'Speedy', 'Trusty', 'Brave', 'Shiny', 'Chipper', 'Hardy'];
export const RARE_SECOND: Record<Slot, string[]> = {
  head: ['Lid', 'Crown', 'Topper', 'Dome', 'Cap'],
  body: ['Coat', 'Shield', 'Wrap', 'Shell', 'Layer'],
  hands: ['Grip', 'Mitts', 'Paws', 'Fists', 'Hold'],
  feet: ['Stride', 'Treads', 'Steps', 'Stompers', 'Soles'],
  weapon: ['Reach', 'Swing', 'Sweep', 'Helper', 'Friend'],
};

export interface LegendaryDef {
  id: string;
  name: string;
  base: string;
  level: number;
  stats: Stats;
  flavor: string;
}

export const LEGENDARIES: LegendaryDef[] = [
  { id: 'oldReliable', name: 'Old Reliable', base: 'steelToeBoots', level: 8, stats: { moveSpeed: 15, grit: 8, protectionPct: 50, pepRegen: 1 }, flavor: 'Resoled four times. Never once let a toe down.' },
  { id: 'foremansLid', name: "The Foreman's Lid", base: 'fullBrimHardHat', level: 12, stats: { allSkills: 1, maxPep: 35, protectionPct: 40 }, flavor: 'Signed by every crew who ever wore it.' },
  { id: 'nightOwlVest', name: 'Night Owl Vest', base: 'class2Vest', level: 6, stats: { hustleRegen: 1.5, itemFind: 30, maxHustle: 25 }, flavor: 'Reflects headlights and good vibes.' },
  { id: 'goldenGrabber', name: 'The Golden Grabber', base: 'trashGrabber', level: 5, stats: { damagePct: 80, attackSpeed: 25, pepOnHit: 5, acornFind: 40 }, flavor: 'Somehow it always finds the acorn under the bag.' },
  { id: 'fiveStarFlashlight', name: 'Five-Star Flashlight', base: 'flashlight', level: 6, stats: { classSkills: 2, skillDamagePct: 40, maxHustle: 20 }, flavor: 'Rated five stars by every resident on the route.' },
  { id: 'bigBertha', name: 'Big Bertha', base: 'snowShovel', level: 10, stats: { damagePct: 110, muscle: 10, minDamage: 4 }, flavor: 'She has cleared every driveway on Oak Hollow. Twice.' },
  { id: 'baggerMitts', name: 'Mitts of Many Bags', base: 'leatherGloves', level: 7, stats: { attackSpeed: 20, acornFind: 60, pepOnHit: 3 }, flavor: 'Smell faintly of victory.' },
  { id: 'routeMaster', name: 'Route Master', base: 'allyTablet', level: 15, stats: { allSkills: 2, skillDamagePct: 50, hustleRegen: 1.5 }, flavor: 'Every stop, every bin, every shortcut. Fully charged.' },
  { id: 'puddleJumpers', name: 'Puddle Jumpers', base: 'rainBoots', level: 11, stats: { moveSpeed: 25, maxPep: 30, smarts: 6 }, flavor: 'No puddle has ever won.' },
  { id: 'reflectorJacket', name: 'The Reflector', base: 'class3Jacket', level: 13, stats: { protectionPct: 80, maxPep: 50, grit: 10 }, flavor: 'Visible from space. Probably.' },
];

export const STAT_LABELS: Record<StatId, (v: number) => string> = {
  maxPep: (v) => `+${v} Pep`,
  maxHustle: (v) => `+${v} Hustle`,
  pepRegen: (v) => `+${v} Pep a second`,
  hustleRegen: (v) => `+${v} Hustle a second`,
  protection: (v) => `+${v} Protection`,
  protectionPct: (v) => `+${v}% Protection`,
  damagePct: (v) => `+${v}% tool damage`,
  minDamage: (v) => `+${v} minimum damage`,
  maxDamage: (v) => `+${v} maximum damage`,
  attackSpeed: (v) => `+${v}% swing speed`,
  moveSpeed: (v) => (v >= 0 ? `+${v}% walking speed` : `${v}% walking speed`),
  muscle: (v) => `+${v} Muscle`,
  grit: (v) => `+${v} Grit`,
  smarts: (v) => `+${v} Smarts`,
  allSkills: (v) => `+${v} to all skills`,
  classSkills: (v) => `+${v} to your class's skills`,
  pepOnHit: (v) => `+${v} Pep on hit`,
  acornFind: (v) => `+${v}% more acorns found`,
  itemFind: (v) => `+${v}% better gear found`,
  skillDamagePct: (v) => `+${v}% skill damage`,
  slipProof: () => 'Never slips in puddles',
};
