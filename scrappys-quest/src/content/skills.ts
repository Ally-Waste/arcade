import type { ClassId } from '../engine/types';

export type SkillKind = 'melee' | 'projectile' | 'lob' | 'cone' | 'nova' | 'blink' | 'summon' | 'buff' | 'storm' | 'dash' | 'spin' | 'shout' | 'passive' | 'throw';

export interface SkillDef {
  id: string;
  name: string;
  classId: ClassId;
  tree: 0 | 1;
  tier: 0 | 1 | 2 | 3 | 4;
  kind: SkillKind;
  // Hustle cost at a rank.
  cost: (rank: number) => number;
  cooldown: (rank: number) => number;
  // Seconds to wind up and finish. The effect lands at impact x duration.
  castTime: number;
  impact: number;
  range: number;
  describe: (rank: number) => string;
}

export const MAX_RANK = 10;
// The district ends around level 13, so every tier opens by then.
export const TIER_LEVELS = [1, 3, 6, 9, 12] as const;

const r1 = (n: number) => Math.round(n * 10) / 10;

// Valet spell damage scales with Smarts; Tech skills multiply the tool's hit.
export const SKILLS: SkillDef[] = [
  // Valet: Pitch In (throwing things from range)
  {
    id: 'bagToss',
    name: 'Bag Toss',
    classId: 'valet',
    tree: 0,
    tier: 0,
    kind: 'projectile',
    cost: (r) => r1(2 + 0.5 * r),
    cooldown: () => 0,
    castTime: 0.42,
    impact: 0.55,
    range: 900,
    describe: (r) => `Toss a tied trash bag that bonks the first trash it hits for ${valetDamage('bagToss', r)[0]}–${valetDamage('bagToss', r)[1]}.`,
  },
  {
    id: 'cardboardBreakdown',
    name: 'Cardboard Breakdown',
    classId: 'valet',
    tree: 0,
    tier: 1,
    kind: 'lob',
    cost: (r) => r1(7 + 0.5 * r),
    cooldown: () => 0,
    castTime: 0.55,
    impact: 0.55,
    range: 700,
    describe: (r) => `Lob a box that bursts flat for ${valetDamage('cardboardBreakdown', r)[0]}–${valetDamage('cardboardBreakdown', r)[1]} to everything nearby.`,
  },
  {
    id: 'strongArm',
    name: 'Strong Arm',
    classId: 'valet',
    tree: 0,
    tier: 2,
    kind: 'passive',
    cost: () => 0,
    cooldown: () => 0,
    castTime: 0,
    impact: 0,
    range: 0,
    describe: (r) => `Always on: every Pitch In throw hits ${strongArmPct(r)}% harder.`,
  },
  {
    id: 'rollingTote',
    name: 'Rolling Tote',
    classId: 'valet',
    tree: 0,
    tier: 3,
    kind: 'projectile',
    cost: (r) => r1(13 + 0.8 * r),
    cooldown: () => 0,
    castTime: 0.6,
    impact: 0.5,
    range: 1000,
    describe: (r) => `Send a full tote rolling that flattens everything in a line for ${valetDamage('rollingTote', r)[0]}–${valetDamage('rollingTote', r)[1]}.`,
  },
  {
    id: 'fullRoute',
    name: 'Full Route',
    classId: 'valet',
    tree: 0,
    tier: 4,
    kind: 'storm',
    cost: (r) => r1(22 + r),
    cooldown: () => 4,
    castTime: 0.7,
    impact: 0.6,
    range: 800,
    describe: (r) => `Every door at once: bags rain on an area for 3 seconds, ${valetDamage('fullRoute', r)[0]}–${valetDamage('fullRoute', r)[1]} per hit.`,
  },
  // Valet: Cart Crew (valet carts that fight beside you)
  {
    id: 'valetCart',
    name: 'Valet Cart',
    classId: 'valet',
    tree: 1,
    tier: 0,
    kind: 'summon',
    cost: (r) => r1(14 + 0.5 * r),
    cooldown: () => 1,
    castTime: 0.6,
    impact: 0.6,
    range: 400,
    describe: (r) => `Call a valet cart (up to ${cartCount(r)}) with ${cartHp(r)} Pep that rams trash for ${cartDamage(r)[0]}–${cartDamage(r)[1]}. The rest of Cart Crew makes your carts better.`,
  },
  {
    id: 'tuneUp',
    name: 'Tune-Up',
    classId: 'valet',
    tree: 1,
    tier: 1,
    kind: 'passive',
    cost: () => 0,
    cooldown: () => 0,
    castTime: 0,
    impact: 0,
    range: 0,
    describe: (r) => `Always on: your carts have ${tuneUpPep(r)}% more Pep and ram ${tuneUpDamage(r)}% harder.`,
  },
  {
    id: 'beepBeep',
    name: 'Beep Beep!',
    classId: 'valet',
    tree: 1,
    tier: 2,
    kind: 'shout',
    cost: (r) => r1(8 + 0.4 * r),
    cooldown: () => 2,
    castTime: 0.4,
    impact: 0.5,
    range: 700,
    describe: (r) => `Honk for the crew: every cart charges the trash you point at and rams it for ${Math.round(beepBeepMultiplier(r) * 100)}% cart damage, stunning it for a moment.`,
  },
  {
    id: 'fullFleet',
    name: 'Full Fleet',
    classId: 'valet',
    tree: 1,
    tier: 3,
    kind: 'passive',
    cost: () => 0,
    cooldown: () => 0,
    castTime: 0,
    impact: 0,
    range: 0,
    describe: (r) => `Always on: one more cart on the job, and your carts roll ${fleetSpeedPct(r)}% faster.`,
  },
  {
    id: 'zeroIncidents',
    name: 'Zero Incidents',
    classId: 'valet',
    tree: 1,
    tier: 4,
    kind: 'passive',
    cost: () => 0,
    cooldown: () => 0,
    castTime: 0,
    impact: 0,
    range: 0,
    describe: (r) => `Always on: your carts take ${crewGuardPct(r)}% less damage, and each ram gives you back ${r1(crewHustle(r))} Hustle.`,
  },
  // Tech: Heavy Lifting
  {
    id: 'heavyLift',
    name: 'Heavy Lift',
    classId: 'tech',
    tree: 0,
    tier: 0,
    kind: 'melee',
    cost: (r) => r1(2 + 0.2 * r),
    cooldown: () => 0,
    castTime: 0,
    impact: 0.5,
    range: 0,
    describe: (r) => `Lift with your legs: a big two-handed hit for ${Math.round(techMultiplier('heavyLift', r) * 100)}% tool damage.`,
  },
  {
    id: 'sweep',
    name: 'Sweep',
    classId: 'tech',
    tree: 0,
    tier: 1,
    kind: 'melee',
    cost: (r) => r1(4 + 0.3 * r),
    cooldown: () => 0,
    castTime: 0,
    impact: 0.5,
    range: 0,
    describe: (r) => `Push-broom a wide arc, hitting everything in front for ${Math.round(techMultiplier('sweep', r) * 100)}% tool damage.`,
  },
  {
    id: 'breakItDown',
    name: 'Break It Down',
    classId: 'tech',
    tree: 0,
    tier: 2,
    kind: 'nova',
    cost: (r) => r1(8 + 0.4 * r),
    cooldown: () => 2.5,
    castTime: 0.6,
    impact: 0.6,
    range: 230,
    describe: (r) => `Bust a bulky item apart with a steel-toe stomp: ${Math.round(techMultiplier('breakItDown', r) * 100)}% tool damage around you and a ${r1(1 + 0.1 * r)} s stun.`,
  },
  {
    id: 'binToss',
    name: 'Bin Toss',
    classId: 'tech',
    tree: 0,
    tier: 3,
    kind: 'throw',
    cost: (r) => r1(7 + 0.4 * r),
    cooldown: () => 0,
    castTime: 0.55,
    impact: 0.5,
    range: 800,
    describe: (r) => `Hurl a 96-gallon tote for ${Math.round(techMultiplier('binToss', r) * 100)}% tool damage that stuns for 0.8 s.`,
  },
  {
    id: 'strapDown',
    name: 'Strap Down',
    classId: 'tech',
    tree: 0,
    tier: 4,
    kind: 'spin',
    cost: (r) => r1(12 + 0.6 * r),
    cooldown: () => 0,
    castTime: 1.4,
    impact: 0,
    range: 600,
    describe: (r) => `Whirl a ratchet strap and spin through the trash toward a spot, hitting everything you pass for ${Math.round(techMultiplier('strapDown', r) * 100)}% tool damage.`,
  },
  // Tech: Safety First
  {
    id: 'toolboxTalk',
    name: 'Toolbox Talk',
    classId: 'tech',
    tree: 1,
    tier: 0,
    kind: 'buff',
    cost: (r) => r1(5 + 0.3 * r),
    cooldown: () => 2,
    castTime: 0.5,
    impact: 0.5,
    range: 0,
    describe: (r) => `A quick safety talk: +${30 + 12 * r}% Protection for 40 s.`,
  },
  {
    id: 'dollyDash',
    name: 'Dolly Dash',
    classId: 'tech',
    tree: 1,
    tier: 1,
    kind: 'dash',
    cost: (r) => r1(6 + 0.3 * r),
    cooldown: () => 1,
    castTime: 0.5,
    impact: 0.9,
    range: 480,
    describe: (r) => `Charge in behind a loaded hand truck and hit the trash for ${Math.round(techMultiplier('dollyDash', r) * 100)}% tool damage.`,
  },
  {
    id: 'stayHydrated',
    name: 'Stay Hydrated',
    classId: 'tech',
    tree: 1,
    tier: 2,
    kind: 'passive',
    cost: () => 0,
    cooldown: () => 0,
    castTime: 0,
    impact: 0,
    range: 0,
    describe: (r) => `Always on, like a water break every hour: regain ${1 + r} Pep on every hit, and ${r1(0.4 * r)}% of your Pep a second.`,
  },
  {
    id: 'allStop',
    name: 'All Stop!',
    classId: 'tech',
    tree: 1,
    tier: 3,
    kind: 'shout',
    cost: (r) => r1(10 + 0.4 * r),
    cooldown: () => 8,
    castTime: 0.5,
    impact: 0.5,
    range: 320,
    describe: (r) => `Shout "All stop!": trash nearby freezes for ${r1(1.6 + 0.15 * r)} s.`,
  },
  {
    id: 'safetyRecord',
    name: 'Safety Record',
    classId: 'tech',
    tree: 1,
    tier: 4,
    kind: 'passive',
    cost: () => 0,
    cooldown: () => 0,
    castTime: 0,
    impact: 0,
    range: 0,
    describe: (r) => `Always on: +${5 * r}% max Pep and take ${r1(1.5 * r)}% less damage.`,
  },
];

export const SKILL_BY_ID: Record<string, SkillDef> = Object.fromEntries(SKILLS.map((s) => [s.id, s]));

export function skillDef(id: string): SkillDef {
  const def = SKILL_BY_ID[id];
  if (!def) throw new Error(`Unknown skill ${id}`);
  return def;
}

export function classSkills(classId: ClassId): SkillDef[] {
  return SKILLS.filter((s) => s.classId === classId);
}

// Base spell damage before Smarts and item bonuses. Bag Toss is the yardstick: a throw that hits many
// things at once does less per hit than a Bag Toss of the same rank, and costs more.
export function valetDamage(id: string, rank: number): [number, number] {
  const r = Math.max(1, rank);
  switch (id) {
    case 'bagToss':
      return [Math.round(6 + 2.2 * r), Math.round(9 + 3 * r)];
    case 'cardboardBreakdown':
      return [Math.round(5 + 1.8 * r), Math.round(7 + 2.4 * r)];
    case 'rollingTote':
      return [Math.round(12 + 4 * r), Math.round(16 + 5.5 * r)];
    case 'fullRoute':
      return [Math.round(5 + 2 * r), Math.round(7 + 3 * r)];
    default:
      return [0, 0];
  }
}

export function techMultiplier(id: string, rank: number): number {
  const r = Math.max(1, rank);
  switch (id) {
    case 'heavyLift':
      return 1.5 + 0.18 * r;
    case 'sweep':
      return 1.0 + 0.12 * r;
    case 'breakItDown':
      return 0.9 + 0.13 * r;
    case 'binToss':
      return 1.6 + 0.2 * r;
    case 'strapDown':
      return 0.6 + 0.08 * r;
    case 'dollyDash':
      return 1.4 + 0.16 * r;
    default:
      return 1;
  }
}

export const cartCount = (rank: number) => (rank >= 10 ? 3 : rank >= 5 ? 2 : 1);
export const cartHp = (rank: number) => 40 + 16 * rank;
export const cartDamage = (rank: number): [number, number] => [Math.round(4 + 2.5 * rank), Math.round(7 + 3 * rank)];
// Pitch In and Cart Crew passives; 0 when unlearned.
export const strongArmPct = (rank: number) => (rank > 0 ? 8 + 4 * rank : 0);
export const tuneUpPep = (rank: number) => 10 * rank;
export const tuneUpDamage = (rank: number) => 6 * rank;
export const beepBeepMultiplier = (rank: number) => 2 + 0.25 * Math.max(1, rank);
export const fleetSpeedPct = (rank: number) => 5 * rank;
export const crewGuardPct = (rank: number) => (rank > 0 ? Math.min(60, 10 + 4 * rank) : 0);
export const crewHustle = (rank: number) => (rank > 0 ? 0.5 + 0.1 * rank : 0);
