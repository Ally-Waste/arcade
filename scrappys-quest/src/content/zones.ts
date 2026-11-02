import type { NpcRole, ZoneLayout } from '../engine/types';

export interface PropDef {
  key: string;
  // Footprint in TILE cells at the prop's base (centred on its x, ending at its y).
  w: number;
  h: number;
  weight: number;
  // Only parked in a parking lot's stalls.
  lot?: boolean;
}

export interface ZoneDef {
  id: string;
  name: string;
  layout: ZoneLayout;
  // Size in TILE cells.
  width: number;
  height: number;
  // Monster level range, matched to Diablo 2's Act 1 areas on Normal (Blood Moor 1 up to the Catacombs, 12–13).
  levels: [number, number];
  // Ground tiles (art keys). The first is the base; the rest are for paths and variety.
  tiles: string[];
  wall?: string;
  props: PropDef[];
  // What lines the zone's edge: along the top and bottom, and down the sides.
  edge?: { h: string[]; v: string[] };
  // Parking lots (rows of painted stalls) for the lot props.
  lots?: number;
  decals: string[];
  monsters: { id: string; weight: number }[];
  packs: number;
  champions: number;
  boss?: string;
  prev?: string;
  next?: string;
  waypoint: boolean;
  music: string;
  tint: number;
}

export const ZONES: ZoneDef[] = [
  {
    id: 'town',
    name: 'Ally Headquarters',
    layout: 'town',
    width: 40,
    height: 30,
    levels: [1, 1],
    tiles: ['tiles/yardAsphalt', 'tiles/yardConcrete'],
    props: [],
    decals: [],
    monsters: [],
    packs: 0,
    champions: 0,
    next: 'maple',
    waypoint: true,
    music: 'yard',
    tint: 0xffffff,
  },
  {
    id: 'maple',
    name: 'Maple Court Apartments',
    layout: 'outdoor',
    width: 104,
    height: 92,
    levels: [1, 2],
    tiles: ['tiles/grass', 'tiles/sidewalk', 'tiles/grass2', 'tiles/asphalt'],
    props: [
      { key: 'props/maple/apartmentBlock', w: 8, h: 3, weight: 3 },
      { key: 'props/maple/oakTree', w: 1, h: 1, weight: 8 },
      { key: 'props/maple/roundTree', w: 1, h: 1, weight: 8 },
      { key: 'props/maple/hedge', w: 2, h: 1, weight: 6 },
      { key: 'props/maple/bench', w: 2, h: 1, weight: 3 },
      { key: 'props/maple/mailboxes', w: 1, h: 1, weight: 2 },
      { key: 'props/maple/carRed', w: 3, h: 1, weight: 2, lot: true },
      { key: 'props/maple/carBlue', w: 3, h: 1, weight: 2, lot: true },
      { key: 'props/maple/dumpsterEnclosure', w: 4, h: 2, weight: 2 },
      { key: 'props/maple/streetLamp', w: 1, h: 1, weight: 3 },
    ],
    edge: { h: ['props/maple/hedge', 'props/maple/oakTree', 'props/maple/roundTree'], v: ['props/maple/oakTree', 'props/maple/roundTree'] },
    lots: 7,
    decals: ['props/maple/flowerBed', 'props/maple/leaves', 'props/maple/crack'],
    monsters: [
      { id: 'bagGrunt', weight: 5 },
      { id: 'litterBug', weight: 4 },
      { id: 'leakyBag', weight: 2 },
      { id: 'trashPanda', weight: 1 },
    ],
    packs: 60,
    champions: 4,
    boss: 'overflow',
    prev: 'town',
    next: 'bulk',
    waypoint: true,
    music: 'maple',
    tint: 0xffffff,
  },
  {
    id: 'bulk',
    name: 'Oak Hollow Bulk Lot',
    layout: 'outdoor',
    width: 104,
    height: 92,
    levels: [4, 5],
    tiles: ['tiles/lotAsphalt', 'tiles/gravel', 'tiles/lotAsphalt', 'tiles/gravel'],
    props: [
      { key: 'props/bulk/couchPile', w: 3, h: 1, weight: 5 },
      { key: 'props/bulk/mattressStack', w: 3, h: 1, weight: 5 },
      { key: 'props/bulk/appliancePile', w: 3, h: 1, weight: 4 },
      { key: 'props/bulk/pallets', w: 2, h: 1, weight: 5 },
      { key: 'props/bulk/woodFence', w: 2, h: 1, weight: 6 },
      { key: 'props/bulk/rollOff', w: 5, h: 2, weight: 2 },
      { key: 'props/bulk/cones', w: 1, h: 1, weight: 4 },
      { key: 'props/bulk/brushPile', w: 2, h: 1, weight: 4 },
    ],
    edge: { h: ['props/bulk/woodFence'], v: ['props/bulk/cones'] },
    decals: ['props/bulk/oilStain', 'props/bulk/paintLines'],
    monsters: [
      { id: 'bagGrunt', weight: 3 },
      { id: 'wishcycler', weight: 3 },
      { id: 'boxBrute', weight: 2 },
      { id: 'trashPanda', weight: 2 },
      { id: 'litterBug', weight: 3 },
    ],
    packs: 66,
    champions: 6,
    boss: 'couchPotato',
    prev: 'maple',
    next: 'tunnels1',
    waypoint: true,
    music: 'bulk',
    tint: 0xffffff,
  },
  {
    id: 'tunnels1',
    name: 'The Chute Tunnels',
    layout: 'dungeon',
    width: 92,
    height: 92,
    levels: [6, 7],
    tiles: ['tiles/tunnelFloor', 'tiles/tunnelFloor2'],
    wall: 'tiles/tunnelWall',
    props: [
      { key: 'props/tunnels/chuteBin', w: 2, h: 1, weight: 4 },
      { key: 'props/tunnels/pipeRun', w: 2, h: 1, weight: 4 },
      { key: 'props/tunnels/crateStack', w: 2, h: 1, weight: 4 },
    ],
    decals: ['props/tunnels/drain', 'props/tunnels/puddle', 'props/tunnels/hazardStripe'],
    monsters: [
      { id: 'leakyBag', weight: 4 },
      { id: 'bagGrunt', weight: 3 },
      { id: 'boxBrute', weight: 2 },
      { id: 'litterBug', weight: 3 },
    ],
    packs: 54,
    champions: 4,
    prev: 'bulk',
    next: 'tunnels2',
    waypoint: true,
    music: 'tunnels',
    tint: 0xffffff,
  },
  {
    id: 'tunnels2',
    name: 'The Chute Tunnels, Lower Level',
    layout: 'dungeon',
    width: 92,
    height: 92,
    levels: [8, 9],
    tiles: ['tiles/tunnelFloor2', 'tiles/tunnelFloor'],
    wall: 'tiles/tunnelWall',
    props: [
      { key: 'props/tunnels/chuteBin', w: 2, h: 1, weight: 4 },
      { key: 'props/tunnels/pipeRun', w: 2, h: 1, weight: 4 },
      { key: 'props/tunnels/crateStack', w: 2, h: 1, weight: 4 },
    ],
    decals: ['props/tunnels/drain', 'props/tunnels/puddle', 'props/tunnels/hazardStripe'],
    monsters: [
      { id: 'boxBrute', weight: 3 },
      { id: 'leakyBag', weight: 3 },
      { id: 'wishcycler', weight: 2 },
      { id: 'trashPanda', weight: 2 },
    ],
    packs: 54,
    champions: 6,
    boss: 'mattressMonster',
    prev: 'tunnels1',
    next: 'pine',
    waypoint: false,
    music: 'tunnels',
    tint: 0xffffff,
  },
  {
    id: 'pine',
    name: 'Pinecone Point',
    layout: 'outdoor',
    width: 110,
    height: 98,
    levels: [10, 11],
    tiles: ['tiles/pineGrass', 'tiles/trail', 'tiles/pineGrass', 'tiles/trail'],
    props: [
      { key: 'props/pine/pineTree', w: 1, h: 1, weight: 12 },
      { key: 'props/pine/boulder', w: 2, h: 1, weight: 5 },
      { key: 'props/pine/log', w: 3, h: 1, weight: 4 },
      { key: 'props/pine/picnicTable', w: 2, h: 1, weight: 2 },
      { key: 'props/pine/recycleStation', w: 3, h: 1, weight: 2 },
      { key: 'props/pine/cabin', w: 6, h: 3, weight: 2 },
    ],
    edge: { h: ['props/pine/pineTree'], v: ['props/pine/pineTree'] },
    decals: ['props/pine/needles', 'props/pine/pinecones'],
    monsters: [
      { id: 'trashPanda', weight: 3 },
      { id: 'wishcycler', weight: 3 },
      { id: 'leakyBag', weight: 2 },
      { id: 'bagGrunt', weight: 2 },
      { id: 'boxBrute', weight: 2 },
    ],
    packs: 72,
    champions: 6,
    boss: 'fridgeasaurus',
    prev: 'tunnels2',
    next: 'compactor',
    waypoint: true,
    music: 'pine',
    tint: 0xffffff,
  },
  {
    id: 'compactor',
    name: 'The Compactor Yard',
    layout: 'outdoor',
    width: 104,
    height: 92,
    levels: [12, 13],
    tiles: ['tiles/yardDark', 'tiles/hazardConcrete', 'tiles/yardDark', 'tiles/hazardConcrete'],
    props: [
      { key: 'props/yard/baleStack', w: 3, h: 1, weight: 6 },
      { key: 'props/yard/compactor', w: 6, h: 2, weight: 1 },
      { key: 'props/yard/yardTruck', w: 5, h: 2, weight: 2 },
      { key: 'props/yard/barrels', w: 2, h: 1, weight: 5 },
      { key: 'props/yard/lightTower', w: 1, h: 1, weight: 4 },
      { key: 'props/yard/container', w: 5, h: 2, weight: 3 },
    ],
    edge: { h: ['props/town/yardFence'], v: ['props/yard/barrels'] },
    decals: ['props/yard/hazardLines', 'props/yard/scuffs'],
    monsters: [
      { id: 'boxBrute', weight: 3 },
      { id: 'wishcycler', weight: 3 },
      { id: 'bagGrunt', weight: 3 },
      { id: 'leakyBag', weight: 2 },
      { id: 'trashPanda', weight: 2 },
    ],
    packs: 72,
    champions: 8,
    boss: 'compactorKing',
    prev: 'pine',
    waypoint: true,
    music: 'compactor',
    tint: 0xffffff,
  },
];

export const ZONE_BY_ID: Record<string, ZoneDef> = Object.fromEntries(ZONES.map((z) => [z.id, z]));

export function zoneDef(id: string): ZoneDef {
  const def = ZONE_BY_ID[id];
  if (!def) throw new Error(`Unknown zone ${id}`);
  return def;
}

// Overtime difficulty raises every zone's monster level by this much.
export const OVERTIME_LEVELS = 14;

export interface QuestDef {
  id: string;
  name: string;
  giver: NpcRole;
  // Main jobs unlock one after another; side jobs are open from the start.
  side?: boolean;
  zone?: string;
  boss?: string;
  brief: string;
  thanks: string;
  acorns: number;
  skillPoints: number;
}

export const QUESTS: QuestDef[] = [
  { id: 'q1', name: 'Overflowing at Maple Court', giver: 'sdm', zone: 'maple', boss: 'overflow', brief: "Maple Court's main dumpster is overflowing, and now it's walking around. Head out the east gate and clean it up.", thanks: 'Maple Court is spotless again. Nice work!', acorns: 150, skillPoints: 1 },
  { id: 'q2', name: 'Bulk Day Backup', giver: 'sdm', zone: 'bulk', boss: 'couchPotato', brief: 'A couch at the Oak Hollow bulk lot refuses to be picked up. It is being very dramatic about it.', thanks: 'That couch is finally on the truck. Great lift!', acorns: 300, skillPoints: 1 },
  { id: 'q3', name: 'Down the Chute', giver: 'rm', zone: 'tunnels2', boss: 'mattressMonster', brief: "Something big is bouncing around the lower Chute Tunnels and jamming every chute. Find it.", thanks: 'The chutes are flowing again. The residents say thanks!', acorns: 500, skillPoints: 1 },
  { id: 'q4', name: 'Fridge Pickup at Pinecone Point', giver: 'rm', zone: 'pine', boss: 'fridgeasaurus', brief: 'Pinecone Point reported an old fridge. Then they reported it roaring. Bring a coat.', thanks: 'Recycled, refrigerant and all. Well done!', acorns: 800, skillPoints: 1 },
  { id: 'q5', name: 'The Big Jam', giver: 'dm', zone: 'compactor', boss: 'compactorKing', brief: "The Compactor Yard's big machine crowned itself king and jammed the whole district. Time to un-jam it.", thanks: 'The district is running smooth. You earned some Overtime!', acorns: 1500, skillPoints: 2 },
  { id: 'q6', name: 'Route Audit', giver: 'dm', side: true, brief: 'Light up every dispatch beacon in the district. A crew that can get anywhere fast is a crew that gets everything done.', thanks: 'Every beacon lit. The whole district is a short ride away now. Nice audit!', acorns: 400, skillPoints: 1 },
];

// Beacons the Route Audit needs.
export const BEACON_ZONES = ZONES.filter((z) => z.waypoint).map((z) => z.id);
