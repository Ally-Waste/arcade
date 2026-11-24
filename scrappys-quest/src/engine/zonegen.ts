import { type ZoneDef, zoneDef } from '../content/zones';
import { MONSTERS } from '../content/monsters';
import { centerOf, reachable } from './grid';
import { type Rng, pick, random, randomInt, rollInt, weighted } from './rng';
import { TILE, type ChampionMod, type NpcRole, type Zone } from './types';

export interface Spawn {
  defId: string;
  x: number;
  y: number;
  champion?: ChampionMod;
  boss?: boolean;
  npc?: NpcRole;
  // Monsters spawned together share a home and aggro together.
  pack: number;
}

export interface GeneratedZone {
  zone: Zone;
  spawns: Spawn[];
}

const CHAMPION_MODS: ChampionMod[] = ['extraMessy', 'speedy', 'stinky', 'sticky', 'splitting'];

function blankZone(def: ZoneDef, level: number): Zone {
  const n = def.width * def.height;
  return {
    id: def.id,
    name: def.name,
    layout: def.layout,
    width: def.width,
    height: def.height,
    grid: new Uint8Array(n),
    ground: new Uint8Array(Math.ceil(def.width / 2) * Math.ceil(def.height / 2)),
    props: [],
    decals: [],
    explored: new Uint8Array(n),
    exits: [],
    spawn: { x: 0, y: 0 },
    monsterLevel: level,
    bossDefeated: false,
  };
}

const at = (zone: Zone, cx: number, cy: number) => cy * zone.width + cx;

function setGround(zone: Zone, gx: number, gy: number, tile: number) {
  const gw = Math.ceil(zone.width / 2);
  if (gx < 0 || gy < 0 || gx >= gw || gy >= Math.ceil(zone.height / 2)) return;
  zone.ground[gy * gw + gx] = tile;
}

// Reserved cells can't hold props (paths, clearings, exits).
function reserveDisc(reserved: Uint8Array, zone: Zone, cx: number, cy: number, r: number) {
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= zone.width || y >= zone.height) continue;
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) reserved[at(zone, x, y)] = 1;
    }
  }
}

// Footprint cells for a prop whose base centre sits at cell (cx, cy): w wide, h deep, ending at cy.
function footprint(cx: number, cy: number, w: number, h: number): [number, number][] {
  const cells: [number, number][] = [];
  const left = cx - Math.floor(w / 2);
  for (let y = cy - h + 1; y <= cy; y++) for (let x = left; x < left + w; x++) cells.push([x, y]);
  return cells;
}

function placeProp(zone: Zone, reserved: Uint8Array, key: string, w: number, h: number, cx: number, cy: number, gap = 1): boolean {
  const cells = footprint(cx, cy, w, h);
  for (const [x, y] of cells) {
    for (let dy = -gap; dy <= gap; dy++) {
      for (let dx = -gap; dx <= gap; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 1 || ny < 1 || nx >= zone.width - 1 || ny >= zone.height - 1) return false;
        if (dx === 0 && dy === 0 && reserved[at(zone, nx, ny)]) return false;
        if (zone.grid[at(zone, nx, ny)] !== 0) return false;
      }
    }
  }
  for (const [x, y] of cells) zone.grid[at(zone, x, y)] = 1;
  // Props are drawn from their base centre: x at the footprint centre, y at its bottom edge.
  const left = cx - Math.floor(w / 2);
  zone.props.push({ key, x: (left + w / 2) * TILE, y: (cy + 1) * TILE });
  return true;
}

// A wandering line of reserved, path-tiled cells through a list of points.
function carvePath(zone: Zone, reserved: Uint8Array, points: { x: number; y: number }[], width: number, tile: number) {
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i] as { x: number; y: number };
    const b = points[i + 1] as { x: number; y: number };
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 2);
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = Math.round(a.x + (b.x - a.x) * t);
      const cy = Math.round(a.y + (b.y - a.y) * t);
      reserveDisc(reserved, zone, cx, cy, width);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) setGround(zone, Math.floor((cx + dx) / 2), Math.floor((cy + dy) / 2), tile);
    }
  }
}

function scatterDecals(zone: Zone, rng: Rng, def: ZoneDef, count: number) {
  if (def.decals.length === 0) return;
  for (let i = 0; i < count; i++) {
    const cx = randomInt(rng, zone.width);
    const cy = randomInt(rng, zone.height);
    if (zone.grid[at(zone, cx, cy)] !== 0) continue;
    // Flower beds and leaves stay off the parking lots.
    if (def.lots && zone.ground[Math.floor(cy / 2) * Math.ceil(zone.width / 2) + Math.floor(cx / 2)] === 3) continue;
    zone.decals.push({ key: pick(rng, def.decals), x: centerOf(cx), y: centerOf(cy) });
  }
}

// Monster packs on reachable cells, away from the entrance and from each other.
function placePacks(zone: Zone, rng: Rng, def: ZoneDef, mask: Uint8Array, avoid: { x: number; y: number }[], spawns: Spawn[]) {
  const homes: { x: number; y: number }[] = [];
  let packId = 1;
  for (let attempt = 0; attempt < def.packs * 30 && homes.length < def.packs; attempt++) {
    const cx = 2 + randomInt(rng, zone.width - 4);
    const cy = 2 + randomInt(rng, zone.height - 4);
    if (!mask[at(zone, cx, cy)]) continue;
    const x = centerOf(cx);
    const y = centerOf(cy);
    if (avoid.some((p) => Math.hypot(p.x - x, p.y - y) < 12 * TILE)) continue;
    if (homes.some((p) => Math.hypot(p.x - x, p.y - y) < 5 * TILE)) continue;
    homes.push({ x, y });
    const monster = weighted(rng, def.monsters.map((m) => ({ weight: m.weight, value: m.id })));
    const mdef = MONSTERS[monster];
    const [lo, hi] = mdef?.pack ?? [3, 4];
    const size = rollInt(rng, lo, hi);
    const champion = homes.length <= def.champions ? pick(rng, CHAMPION_MODS) : undefined;
    for (let i = 0; i < size; i++) {
      // Packs huddle in a little ring; the leader of a champion pack is the champion.
      const angle = (i / size) * Math.PI * 2 + random(rng);
      const dist = i === 0 ? 0 : TILE * (0.8 + random(rng) * 1.2);
      const px = x + Math.cos(angle) * dist;
      const py = y + Math.sin(angle) * dist;
      if (!mask[at(zone, Math.floor(px / TILE), Math.floor(py / TILE))]) continue;
      spawns.push({ defId: monster, x: px, y: py, champion: champion && i === 0 ? champion : undefined, pack: packId });
      // Champion packs bring extra friends, on open ground like the rest.
      if (champion && i === size - 1 && mask[at(zone, Math.floor((px + 30) / TILE), Math.floor((py + 30) / TILE))]) {
        spawns.push({ defId: monster, x: px + 30, y: py + 30, pack: packId });
      }
    }
    packId++;
  }
}

// Parking lots: an asphalt rectangle with a row of stalls along the top and bottom and an
// aisle between. The cars face the viewer, so they park side by side between upright stripes,
// with lamps at the aisle ends. Lots sit off the paths, on open ground.
const LOT_W = 14;
const LOT_H = 10;
const STALL = 3.5;

function placeLots(zone: Zone, rng: Rng, def: ZoneDef, reserved: Uint8Array) {
  const cars = def.props.filter((p) => p.lot);
  let placed = 0;
  for (let attempt = 0; attempt < 300 && placed < (def.lots ?? 0); attempt++) {
    // Lots line up with the 128 px ground tiles.
    const left = 2 * (2 + randomInt(rng, Math.floor(zone.width / 2) - 4 - LOT_W / 2));
    const top = 2 * (2 + randomInt(rng, Math.floor(zone.height / 2) - 4 - LOT_H / 2));
    let free = true;
    for (let y = top - 1; y <= top + LOT_H && free; y++) {
      for (let x = left - 1; x <= left + LOT_W && free; x++) {
        if (x < 2 || y < 2 || x >= zone.width - 2 || y >= zone.height - 2 || reserved[at(zone, x, y)] || zone.grid[at(zone, x, y)] !== 0) free = false;
      }
    }
    if (!free) continue;
    placed++;
    for (let y = top; y < top + LOT_H; y++) for (let x = left; x < left + LOT_W; x++) reserved[at(zone, x, y)] = 1;
    for (let gy = top / 2; gy < (top + LOT_H) / 2; gy++) for (let gx = left / 2; gx < (left + LOT_W) / 2; gx++) setGround(zone, gx, gy, 3);
    // The top row backs onto the lot's top edge, the bottom row onto its bottom edge.
    for (const [row, back] of [
      [top + 2, -90],
      [top + 8, 90],
    ] as const) {
      for (let i = 0; i <= 4; i++) {
        zone.decals.push({ key: 'props/maple/parkingStall', x: (left + i * STALL) * TILE, y: (row - 0.2) * TILE, angle: back, scale: 0.8 });
      }
      for (let i = 0; i < 4; i++) {
        if (random(rng) > 0.7 || cars.length === 0) continue;
        const cx = left + STALL * (i + 0.5);
        for (let x = Math.floor(cx - 1.5); x < Math.floor(cx - 1.5) + 3; x++) zone.grid[at(zone, x, row)] = 1;
        zone.props.push({ key: pick(rng, cars).key, x: cx * TILE, y: (row + 1) * TILE });
      }
    }
    for (const x of [left, left + LOT_W - 1]) {
      zone.grid[at(zone, x, top + 5)] = 1;
      zone.props.push({ key: 'props/maple/streetLamp', x: (x + 0.5) * TILE, y: (top + 6) * TILE });
    }
    zone.decals.push({ key: 'props/maple/crosswalk', x: (left + LOT_W / 2) * TILE, y: (top + 5) * TILE });
  }
}

function generateOutdoor(def: ZoneDef, rng: Rng, level: number): GeneratedZone {
  const zone = blankZone(def, level);
  const reserved = new Uint8Array(def.width * def.height);
  const spawns: Spawn[] = [];
  const w = def.width;
  const h = def.height;

  // Hedges, fences or trees around the edge.
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < 2 || y < 2 || x >= w - 2 || y >= h - 2) zone.grid[at(zone, x, y)] = 1;

  // Entrance on the west edge, exit on the east edge.
  const entry = { x: 3, y: 6 + randomInt(rng, h - 12) };
  const exit = { x: w - 4, y: 6 + randomInt(rng, h - 12) };
  for (let x = 0; x <= entry.x; x++) for (let dy = -1; dy <= 1; dy++) zone.grid[at(zone, x, entry.y + dy)] = 0;
  for (let x = exit.x; x < w; x++) for (let dy = -1; dy <= 1; dy++) zone.grid[at(zone, x, exit.y + dy)] = 0;

  // A wandering main path with a couple of bends, plus a side loop.
  const bends = [entry, { x: Math.round(w * 0.3), y: 6 + randomInt(rng, h - 12) }, { x: Math.round(w * 0.55), y: 6 + randomInt(rng, h - 12) }, { x: Math.round(w * 0.8), y: 6 + randomInt(rng, h - 12) }, exit];
  carvePath(zone, reserved, bends, 2, 1);
  const loopA = bends[1] as { x: number; y: number };
  const loopB = bends[3] as { x: number; y: number };
  carvePath(zone, reserved, [loopA, { x: Math.round((loopA.x + loopB.x) / 2), y: loopA.y < h / 2 ? h - 8 : 8 }, loopB], 1, 1);

  // Patches of variety ground, and a couple of plazas/lots.
  for (let i = 0; i < 14; i++) {
    const gx = randomInt(rng, Math.ceil(w / 2));
    const gy = randomInt(rng, Math.ceil(h / 2));
    const r = 1 + randomInt(rng, 3);
    for (let y = gy - r; y <= gy + r; y++) for (let x = gx - r; x <= gx + r; x++) if ((x - gx) ** 2 + (y - gy) ** 2 <= r * r + 1) setGround(zone, x, y, 2);
  }
  if (!def.lots) {
    for (let i = 0; i < 3; i++) {
      const gx = 3 + randomInt(rng, Math.ceil(w / 2) - 8);
      const gy = 3 + randomInt(rng, Math.ceil(h / 2) - 8);
      for (let y = gy; y < gy + 3 + randomInt(rng, 2); y++) for (let x = gx; x < gx + 4 + randomInt(rng, 3); x++) setGround(zone, x, y, 3);
    }
  }

  // Clearings: the waypoint near the entrance, the boss near the exit.
  const waypointCell = { x: (bends[1] as { x: number }).x, y: (bends[1] as { y: number }).y };
  if (def.waypoint) reserveDisc(reserved, zone, waypointCell.x, waypointCell.y, 3);
  const bossCell = { x: Math.round(w * 0.86), y: exit.y };
  reserveDisc(reserved, zone, bossCell.x, bossCell.y, 6);
  reserveDisc(reserved, zone, entry.x + 2, entry.y, 4);

  if (def.lots) placeLots(zone, rng, def, reserved);

  // Props.
  const props = def.props.filter((p) => !p.lot).map((p) => ({ weight: p.weight, value: p }));
  const target = Math.round((w * h) / 34);
  let placed = 0;
  for (let attempt = 0; attempt < target * 12 && placed < target; attempt++) {
    const p = weighted(rng, props);
    if (placeProp(zone, reserved, p.key, p.w, p.h, 2 + randomInt(rng, w - 4), 2 + randomInt(rng, h - 4))) placed++;
  }
  // Dress the border so the edge reads as the zone's hedges, fences or trees.
  const edge = def.edge ?? { h: [def.props[0]?.key ?? ''], v: [def.props[0]?.key ?? ''] };
  for (let x = 1; x < w - 1; x += 2) {
    for (const y of [1, h - 1]) {
      zone.props.push({ key: pick(rng, edge.h), x: (x + 0.5) * TILE + (random(rng) - 0.5) * 12, y: y * TILE + (y === 1 ? TILE : 0) });
    }
  }
  for (let y = 3; y < h - 1; y += 2) {
    for (const x of [1, w - 2]) {
      if ((x === 1 && Math.abs(y - entry.y) < 3) || (x === w - 2 && Math.abs(y - exit.y) < 3)) continue;
      zone.props.push({ key: pick(rng, edge.v), x: (x + 0.5) * TILE, y: (y + 1) * TILE });
    }
  }

  zone.spawn = { x: centerOf(entry.x + 2), y: centerOf(entry.y) };
  // Anything the entrance can't reach becomes blocked, so nothing spawns or paths there.
  const mask = reachable(zone, zone.spawn.x, zone.spawn.y);
  for (let i = 0; i < zone.grid.length; i++) if (zone.grid[i] === 0 && !mask[i]) zone.grid[i] = 1;

  if (def.prev) zone.exits.push({ x: centerOf(0), y: centerOf(entry.y), to: def.prev, label: `To ${zoneDef(def.prev).name}` });
  if (def.next) zone.exits.push({ x: centerOf(w - 1), y: centerOf(exit.y), to: def.next, label: `To ${zoneDef(def.next).name}` });
  if (def.waypoint) zone.waypoint = { x: centerOf(waypointCell.x), y: centerOf(waypointCell.y) };

  scatterDecals(zone, rng, def, Math.round((w * h) / 60));
  const avoid = [zone.spawn, ...(zone.waypoint ? [zone.waypoint] : [])];
  placePacks(zone, rng, def, mask, avoid, spawns);
  if (def.boss) spawns.push({ defId: def.boss, x: centerOf(bossCell.x), y: centerOf(bossCell.y), boss: true, pack: 0 });
  return { zone, spawns };
}

interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}

const roomCenter = (r: Room) => ({ x: Math.floor(r.x + r.w / 2), y: Math.floor(r.y + r.h / 2) });

function generateDungeon(def: ZoneDef, rng: Rng, level: number): GeneratedZone {
  const zone = blankZone(def, level);
  const spawns: Spawn[] = [];
  const w = def.width;
  const h = def.height;
  zone.grid.fill(2);

  const rooms: Room[] = [];
  for (let attempt = 0; attempt < 900 && rooms.length < 26; attempt++) {
    const rw = 7 + randomInt(rng, 6);
    const rh = 6 + randomInt(rng, 5);
    const room = { x: 2 + randomInt(rng, w - rw - 4), y: 3 + randomInt(rng, h - rh - 5), w: rw, h: rh };
    if (rooms.some((r) => room.x < r.x + r.w + 3 && room.x + room.w + 3 > r.x && room.y < r.y + r.h + 3 && room.y + room.h + 3 > r.y)) continue;
    rooms.push(room);
  }
  rooms.sort((a, b) => a.x - b.x);
  const carve = (x: number, y: number) => {
    if (x > 0 && y > 1 && x < w - 1 && y < h - 1) zone.grid[at(zone, x, y)] = 0;
  };
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) carve(x, y);
  // Halls stay clear of props, so no prop can wall a room off.
  const reserved = new Uint8Array(w * h);
  const hall = (x: number, y: number) => {
    carve(x, y);
    if (x >= 0 && y >= 0 && x < w && y < h) reserved[at(zone, x, y)] = 1;
  };
  // Connect each room to its nearest earlier room with an L-shaped hall, 3 wide.
  for (let i = 1; i < rooms.length; i++) {
    const room = rooms[i] as Room;
    const c = roomCenter(room);
    let best = rooms[0] as Room;
    for (let j = 0; j < i; j++) {
      const o = roomCenter(rooms[j] as Room);
      if (Math.hypot(o.x - c.x, o.y - c.y) < Math.hypot(roomCenter(best).x - c.x, roomCenter(best).y - c.y)) best = rooms[j] as Room;
    }
    const b = roomCenter(best);
    const horizontalFirst = random(rng) < 0.5;
    const corner = horizontalFirst ? { x: b.x, y: c.y } : { x: c.x, y: b.y };
    for (const [from, to] of [
      [c, corner],
      [corner, b],
    ] as const) {
      const steps = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
      for (let s = 0; s <= steps; s++) {
        const x = Math.round(from.x + ((to.x - from.x) * s) / Math.max(1, steps));
        const y = Math.round(from.y + ((to.y - from.y) * s) / Math.max(1, steps));
        for (let d = -1; d <= 1; d++) {
          hall(x + d, y);
          hall(x, y + d);
        }
      }
    }
  }
  // A few loops so it isn't a pure tree.
  for (let k = 0; k < 3 && rooms.length > 4; k++) {
    const a = roomCenter(rooms[randomInt(rng, rooms.length)] as Room);
    const b = roomCenter(rooms[randomInt(rng, rooms.length)] as Room);
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) for (let d = -1; d <= 1; d++) hall(x, a.y + d);
    for (let y = Math.min(a.y, b.y); y <= Math.max(a.y, b.y); y++) for (let d = -1; d <= 1; d++) hall(b.x + d, y);
  }

  const first = rooms[0] as Room;
  zone.spawn = { x: centerOf(roomCenter(first).x), y: centerOf(roomCenter(first).y) };
  // The far room, by straight distance from the entrance, holds the exit (and the boss).
  const far = [...rooms].sort((a, b) => Math.hypot(roomCenter(b).x - roomCenter(first).x, roomCenter(b).y - roomCenter(first).y) - Math.hypot(roomCenter(a).x - roomCenter(first).x, roomCenter(a).y - roomCenter(first).y))[0] as Room;

  // Ground variety per room.
  for (const r of rooms) {
    if (random(rng) < 0.5) continue;
    for (let y = r.y; y < r.y + r.h; y += 2) for (let x = r.x; x < r.x + r.w; x += 2) setGround(zone, Math.floor(x / 2), Math.floor(y / 2), 1);
  }

  // Props along room walls.
  reserveDisc(reserved, zone, roomCenter(first).x, roomCenter(first).y, 3);
  reserveDisc(reserved, zone, roomCenter(far).x, roomCenter(far).y, 4);
  for (const r of rooms) {
    for (let k = 0; k < 2 + randomInt(rng, 2); k++) {
      const p = pick(rng, def.props);
      const cx = r.x + 1 + randomInt(rng, Math.max(1, r.w - 2));
      const cy = random(rng) < 0.5 ? r.y + 1 : r.y + r.h - 1;
      placeProp(zone, reserved, p.key, p.w, p.h, cx, cy, 0);
    }
  }

  const mask = reachable(zone, zone.spawn.x, zone.spawn.y);
  const fc = roomCenter(far);
  if (def.prev) zone.exits.push({ x: zone.spawn.x - TILE * 2, y: zone.spawn.y, to: def.prev, label: `Up to ${zoneDef(def.prev).name}` });
  if (def.next) zone.exits.push({ x: centerOf(fc.x) + (def.boss ? TILE * 3 : 0), y: centerOf(fc.y), to: def.next, label: `${def.boss ? 'Out' : 'Down'} to ${zoneDef(def.next).name}` });
  if (def.waypoint) zone.waypoint = { x: zone.spawn.x + TILE * 2, y: zone.spawn.y };

  scatterDecals(zone, rng, def, Math.round((w * h) / 70));
  placePacks(zone, rng, def, mask, [zone.spawn], spawns);
  if (def.boss) spawns.push({ defId: def.boss, x: centerOf(fc.x), y: centerOf(fc.y), boss: true, pack: 0 });
  return { zone, spawns };
}

// Ally Headquarters: handmade.
function generateTown(def: ZoneDef): GeneratedZone {
  const zone = blankZone(def, 1);
  const w = def.width;
  const h = def.height;
  const reserved = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x < 1 || y < 3 || x >= w - 1 || y >= h - 1) zone.grid[at(zone, x, y)] = 1;
  // East gate.
  const gateY = 15;
  for (let x = w - 2; x < w; x++) for (let dy = -2; dy <= 2; dy++) zone.grid[at(zone, x, gateY + dy)] = 0;
  // Concrete pad in the middle, asphalt around.
  for (let gy = 4; gy < 11; gy++) for (let gx = 6; gx < 15; gx++) setGround(zone, gx, gy, 1);

  const place = (key: string, w2: number, h2: number, cx: number, cy: number) => placeProp(zone, reserved, key, w2, h2, cx, cy, 0);
  place('props/town/dispatchOffice', 6, 2, 20, 6);
  place('props/town/supplyCage', 4, 2, 9, 9);
  place('props/town/hqTent', 5, 2, 31, 9);
  place('props/town/lockerBank', 3, 1, 36, 8);
  place('props/town/parkedTruck', 5, 2, 9, 24);
  place('props/town/parkedTruck', 5, 2, 17, 24);
  place('props/town/rollCarts', 2, 1, 27, 24);
  place('props/town/rollCarts', 2, 1, 30, 24);
  place('props/town/flowerPlanter', 2, 1, 14, 6);
  place('props/town/flowerPlanter', 2, 1, 26, 6);
  for (const [x, y] of [
    [4, 13],
    [35, 13],
    [4, 20],
    [35, 20],
  ] as const)
    place('props/town/lightPole', 1, 1, x, y);
  // Fence along the top and bottom.
  for (let x = 2; x < w - 1; x += 2) {
    zone.props.push({ key: 'props/town/yardFence', x: (x + 0.5) * TILE, y: 3 * TILE });
    zone.props.push({ key: 'props/town/yardFence', x: (x + 0.5) * TILE, y: h * TILE });
  }
  zone.decals.push({ key: 'props/town/dispatchBeacon', x: centerOf(20), y: centerOf(15) });
  zone.waypoint = { x: centerOf(20), y: centerOf(15) };
  zone.spawn = { x: centerOf(22), y: centerOf(17) };
  zone.stash = { x: centerOf(36), y: centerOf(9) };
  zone.exits.push({ x: centerOf(w - 1), y: centerOf(gateY), to: 'maple', label: 'To Maple Court Apartments' });
  const spawns: Spawn[] = [
    { defId: 'dispatcher', x: centerOf(18), y: centerOf(8) + 20, npc: 'sdm', pack: 0 },
    { defId: 'districtManager', x: centerOf(23), y: centerOf(8) + 20, npc: 'dm', pack: 0 },
    { defId: 'regionalManager', x: centerOf(13), y: centerOf(19), npc: 'rm', pack: 0 },
    { defId: 'fleetSafety', x: centerOf(9), y: centerOf(11), npc: 'fleet', pack: 0 },
    { defId: 'hqAttendant', x: centerOf(31), y: centerOf(11), npc: 'kitchen', pack: 0 },
  ];
  return { zone, spawns };
}

export function generateZone(zoneId: string, seed: number, levelBonus: number): GeneratedZone {
  const def = zoneDef(zoneId);
  const rng = { state: (seed ^ hashString(zoneId)) | 0 };
  const level = rollInt(rng, def.levels[0], def.levels[1]) + levelBonus;
  if (def.layout === 'town') return generateTown(def);
  if (def.layout === 'dungeon') return generateDungeon(def, rng, level);
  return generateOutdoor(def, rng, level);
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h | 0;
}
