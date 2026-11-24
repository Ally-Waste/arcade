// World units are pixels on a flat ground plane seen from a 3/4 camera: x right, y down
// (toward the viewer). The collision and path grid is TILE px square.

import type { Rng } from './rng';

export const TILE = 64;

export type ClassId = 'valet' | 'tech';
export type Slot = 'head' | 'body' | 'hands' | 'feet' | 'weapon';
export const SLOTS: Slot[] = ['weapon', 'head', 'body', 'hands', 'feet'];

export type StatId =
  | 'maxPep'
  | 'maxHustle'
  | 'pepRegen'
  | 'hustleRegen'
  | 'protection'
  | 'protectionPct'
  | 'damagePct'
  | 'minDamage'
  | 'maxDamage'
  | 'attackSpeed'
  | 'moveSpeed'
  | 'muscle'
  | 'grit'
  | 'smarts'
  | 'allSkills'
  | 'classSkills'
  | 'pepOnHit'
  | 'acornFind'
  | 'itemFind'
  | 'skillDamagePct'
  | 'slipProof';

export type Stats = Partial<Record<StatId, number>>;

export type Rarity = 'basic' | 'upgraded' | 'heavyDuty' | 'legendary';

export interface Affix {
  stat: StatId;
  value: number;
}

export interface Item {
  uid: number;
  // A gear base id, or a consumable id (waterBottle, coffeeThermos, sportsDrink, dispatchRadio).
  base: string;
  rarity: Rarity;
  level: number;
  name: string;
  affixes: Affix[];
  // Rolled once from the base's range.
  protection?: number;
  // Consumables stack.
  count?: number;
  legendaryId?: string;
}

export type Difficulty = 'normal' | 'overtime';

export type NpcRole = 'sdm' | 'rm' | 'dm' | 'fleet' | 'kitchen';

export interface Character {
  name: string;
  classId: ClassId;
  level: number;
  xp: number;
  statPoints: number;
  skillPoints: number;
  base: { muscle: number; grit: number; smarts: number };
  skills: Record<string, number>;
  // Skill ids on the Q W E R hotkeys.
  hotbar: (string | null)[];
  // The skill on right click. Optional: saves from before it existed default to the first hotkey.
  rightSkill?: string | null;
  equipment: Partial<Record<Slot, Item>>;
  inventory: (Item | null)[];
  stash: (Item | null)[];
  belt: (Item | null)[];
  acorns: number;
  waypoints: string[];
  // Offered by a townsperson (a ! over their head), accepted, or finished.
  quests: Record<string, 'offered' | 'active' | 'done'>;
  // Thank-yous for finished jobs (`q1:done`) already heard from the townspeople.
  heard: string[];
  difficulty: Difficulty;
  overtimeUnlocked: boolean;
  nextUid: number;
  // The current run's map, so the next session picks up the same layouts and progress.
  run?: RunSave;
}

// Saved per zone visited: which of its spawns are still standing and which cells have been
// seen, as base64 bit sets (bit i is spawn i, or cell i), and whether its boss is down.
export interface ZoneProgress {
  alive: string;
  explored: string;
  boss?: boolean;
}

export interface RunSave {
  seed: number;
  difficulty: Difficulty;
  zones: Record<string, ZoneProgress>;
}

export type ActorState = 'idle' | 'walk' | 'attack' | 'cast' | 'hurt' | 'dead' | 'stunned' | 'channel';

export type MonsterAi = 'melee' | 'ranged' | 'charger' | 'thief' | 'boss' | 'cart';

export type ChampionMod = 'extraMessy' | 'speedy' | 'stinky' | 'sticky' | 'splitting';

export interface Buffs {
  // Seconds left on each timed effect.
  protectionUp: number;
  chill: number;
  stun: number;
  slow: number;
}

export interface Actor {
  id: number;
  kind: 'hero' | 'monster' | 'npc';
  defId: string;
  x: number;
  y: number;
  // Collision radius.
  radius: number;
  facing: 1 | -1;
  state: ActorState;
  stateTime: number;
  hp: number;
  maxHp: number;
  level: number;
  // Path the actor is following, as world points.
  path: { x: number; y: number }[];
  // A target to attack once in range.
  targetId: number | null;
  // The action in progress (an attack swing or a cast).
  action?: ActionState;
  buffs: Buffs;
  hitFlash: number;
  // Monsters.
  ai?: MonsterAiState;
  champion?: ChampionMod;
  boss?: boolean;
  uniqueName?: string;
  // The valet cart belongs to the hero.
  ownerId?: number;
  // Index into the zone's generated spawns, so a save can tell which are still standing.
  spawnIndex?: number;
  // NPCs.
  npcRole?: NpcRole;
  deadTime: number;
  // Monsters already rolled their loot.
  looted: boolean;
}

export interface ActionState {
  // A skill id, or 'attack' for a basic swing, or a monster move name.
  skill: string;
  rank: number;
  // Total time, and when the effect lands.
  duration: number;
  impactAt: number;
  impacted: boolean;
  targetX: number;
  targetY: number;
  targetId: number | null;
}

export interface MonsterAiState {
  mode: 'idle' | 'chase' | 'flee' | 'return' | 'charge';
  homeX: number;
  homeY: number;
  cooldown: number;
  repath: number;
  aggro: boolean;
  phase: number;
  stolen: number;
  chargeDx?: number;
  chargeDy?: number;
  // Seconds a big move (a charge or a slam) keeps moving the monster.
  moveTime?: number;
  // Per-move cooldowns for bosses.
  moveCd: Record<string, number>;
  fleeTime?: number;
  // Bosses: how many times they've called for backup.
  summons: number;
  // Valet carts sent charging by Beep Beep!: the target, seconds left, and the skill's rank.
  rushId?: number;
  rushTime?: number;
  rushRank?: number;
}

export interface Projectile {
  id: number;
  kind: 'bottle' | 'compost' | 'bale' | 'bin' | 'splat' | 'bag' | 'crown' | 'leaf' | 'box';
  team: 'hero' | 'monster';
  ownerId: number;
  x: number;
  y: number;
  // Height, for lobbed shots.
  z: number;
  vx: number;
  vy: number;
  vz: number;
  gravity: number;
  damage: number;
  radius: number;
  ttl: number;
  pierce: boolean;
  hit: number[];
  // Lobbed shots burst where they land.
  burst?: { radius: number; cloud?: boolean; puddle?: boolean };
  stun?: number;
}

export interface GroundEffect {
  id: number;
  kind: 'stink' | 'puddle' | 'storm' | 'iceRing' | 'shockwave' | 'portal';
  team: 'hero' | 'monster';
  ownerId: number;
  x: number;
  y: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  // Damage per tick, and seconds between ticks.
  damage: number;
  tick: number;
  nextTick: number;
}

export interface Drop {
  id: number;
  x: number;
  y: number;
  item?: Item;
  acorns?: number;
  // Seconds since it hit the ground, for the bounce.
  age: number;
}

export interface Exit {
  x: number;
  y: number;
  to: string;
  label: string;
}

export type ZoneLayout = 'town' | 'outdoor' | 'dungeon';

export interface Zone {
  id: string;
  name: string;
  layout: ZoneLayout;
  width: number;
  height: number;
  // TILE grid: 0 open, 1 blocked (obstacle), 2 wall (indoor walls).
  grid: Uint8Array;
  // Ground tile index per 128 px cell (2x2 TILE cells), into the zone theme's tile list.
  ground: Uint8Array;
  props: PlacedProp[];
  decals: PlacedProp[];
  explored: Uint8Array;
  exits: Exit[];
  waypoint?: { x: number; y: number };
  // The crew lockers (HQ only).
  stash?: { x: number; y: number };
  spawn: { x: number; y: number };
  monsterLevel: number;
  bossDefeated: boolean;
}

export interface PlacedProp {
  key: string;
  x: number;
  y: number;
  // Decals only: turned (degrees) and resized.
  angle?: number;
  scale?: number;
}

export type WorldEvent =
  | { kind: 'hit'; targetId: number; damage: number; x: number; y: number; crit?: boolean; heroHit: boolean }
  | { kind: 'death'; actorId: number; x: number; y: number }
  | { kind: 'levelUp'; level: number }
  | { kind: 'cast'; skill: string; x: number; y: number }
  | { kind: 'swing'; actorId: number }
  | { kind: 'pickup'; label: string; x: number; y: number }
  | { kind: 'drop'; dropId: number; rarity?: Rarity }
  | { kind: 'potion'; base: string }
  | { kind: 'zone'; zoneId: string }
  | { kind: 'quest'; questId: string; done: boolean }
  | { kind: 'heroDown' }
  | { kind: 'say'; text: string }
  | { kind: 'boss'; actorId: number }
  | { kind: 'noHustle' }
  | { kind: 'burst'; x: number; y: number; radius: number; fx: string }
  | { kind: 'talk'; role: NpcRole }
  | { kind: 'stashMenu' }
  | { kind: 'waypointMenu' }
  | { kind: 'waypointFound'; zoneId: string }
  | { kind: 'inventoryFull'; belt?: boolean };

export interface Command {
  // Walk toward a point (hold-to-move sends this every frame).
  moveTo?: { x: number; y: number };
  // Attack or talk to an actor, or pick up a drop.
  targetId?: number;
  pickupId?: number;
  // Use a skill at a point (and target).
  cast?: { skill: string; x: number; y: number; targetId?: number };
  // Stand still and swing (shift-click).
  attackAt?: { x: number; y: number };
  drink?: number;
  useExit?: number;
  // Walk to the zone's dispatch beacon (opens the travel menu), or step into the ride back.
  useWaypoint?: boolean;
  usePortal?: boolean;
  // Walk to the crew lockers.
  useStash?: boolean;
  // Travel by dispatch beacon to a zone already found.
  travel?: string;
  stop?: boolean;
}

export interface World {
  rng: Rng;
  time: number;
  nextId: number;
  character: Character;
  zone: Zone;
  // Zones generated this run, so going back keeps the same layout.
  zones: Record<string, Zone>;
  heroId: number;
  actors: Actor[];
  projectiles: Projectile[];
  effects: GroundEffect[];
  drops: Drop[];
  events: WorldEvent[];
  // Seconds left on skill cooldowns.
  cooldowns: Record<string, number>;
  hustle: number;
  // Town portal: where the radio was used, to come back to.
  portal?: { zoneId: string; x: number; y: number };
  // Seed for this run's zone layouts.
  runSeed: number;
  // Saved progress for zones not yet generated this session.
  savedZones: Record<string, ZoneProgress>;
  // Monsters and drops left behind in zones the hero isn't in.
  zoneActors: Record<string, Actor[]>;
  zoneDrops: Record<string, Drop[]>;
  // What the hero is walking over to do.
  intent: Intent | null;
  // A click made mid-swing, applied when the swing ends.
  queued: Command | null;
  // Strength of the hero's active buffs (their timers are on the hero's buffs).
  heroBuff: { protectionPct: number };
  // Fleet & Safety's stock, rerolled each time the hero comes back to HQ.
  shop: Item[];
  respawnIn: number;
  repath: number;
  // Seconds the hero has walked toward an intent without getting anywhere.
  stuck: number;
  // Where the walk last made headway, and which intent it was for.
  stuckFrom: { x: number; y: number };
  stuckIntent: Intent | null;
  exploreTimer: number;
  stats: { kills: number; deaths: number; timePlayed: number };
}

export type Intent =
  | { kind: 'attack'; targetId: number; skill: string }
  | { kind: 'talk'; targetId: number }
  | { kind: 'pickup'; dropId: number }
  | { kind: 'exit'; index: number }
  | { kind: 'waypoint' }
  | { kind: 'stash' }
  | { kind: 'portal' };
