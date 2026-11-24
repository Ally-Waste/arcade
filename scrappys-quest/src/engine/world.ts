import { CONSUMABLES } from '../content/items';
import { MONSTERS } from '../content/monsters';
import { skillDef } from '../content/skills';
import { BEACON_ZONES, OVERTIME_LEVELS, zoneDef } from '../content/zones';
import { monsterStep } from './ai';
import { derive, skillRank } from './character';
import { CORPSE_TIME, completeQuest, damageHero, damageMonster, freshBuffs, hero, spawnMonster } from './combat';
import { cellOf, nearestOpen, pointOpen } from './grid';
import { actionTime, castProblem, enemies, heroChannel, heroImpact, needsTarget, skillReach } from './heroskills';
import { addItem, beltSlot, hasRoom, useOne } from './inventory';
import { isConsumable, shopStock } from './items';
import { chase, dist, followPath, pathTo } from './movement';
import { random } from './rng';
import { generateZone } from './zonegen';
import { TILE, type Actor, type Character, type Command, type RunSave, type World } from './types';

const SIM_RADIUS = 1700;

// Starts a session. A saved run on the same difficulty keeps its seed, so its maps come back.
export function createWorld(character: Character, newSeed: number): World {
  const d = derive(character);
  const saved = character.run?.difficulty === character.difficulty ? character.run : undefined;
  const runSeed = saved?.seed ?? newSeed;
  const heroActor: Actor = {
    id: 1,
    kind: 'hero',
    defId: character.classId,
    x: 0,
    y: 0,
    radius: 22,
    facing: 1,
    state: 'idle',
    stateTime: 0,
    hp: d.maxPep,
    maxHp: d.maxPep,
    level: character.level,
    path: [],
    targetId: null,
    buffs: freshBuffs(),
    hitFlash: 0,
    deadTime: 0,
    looted: true,
  };
  const world = {
    rng: { state: runSeed ^ 0x5bd1e995 },
    time: 0,
    nextId: 2,
    character,
    zone: undefined as unknown as World['zone'],
    zones: {},
    heroId: 1,
    actors: [heroActor],
    projectiles: [],
    effects: [],
    drops: [],
    events: [],
    cooldowns: {},
    hustle: d.maxHustle,
    runSeed,
    savedZones: { ...saved?.zones },
    zoneActors: {},
    zoneDrops: {},
    intent: null,
    queued: null,
    heroBuff: { protectionPct: 0 },
    shop: [],
    respawnIn: 0,
    repath: 0,
    stuck: 0,
    stuckFrom: { x: 0, y: 0 },
    stuckIntent: null,
    exploreTimer: 0,
    stats: { kills: 0, deaths: 0, timePlayed: 0 },
  } satisfies World;
  enterZone(world, 'town', 'start');
  return world;
}

// The run's maps and progress, small enough to keep with the character: layouts come back
// from the seed, so only standing spawns, seen cells and beaten bosses are stored.
export function saveRun(world: World): RunSave {
  const zones = { ...world.savedZones };
  for (const [id, zone] of Object.entries(world.zones)) {
    const actors = id === world.zone.id ? world.actors : (world.zoneActors[id] ?? []);
    const alive = new Uint8Array(Math.max(0, ...actors.map((a) => (a.spawnIndex ?? -1) + 1)));
    for (const a of actors) if (a.spawnIndex !== undefined && a.state !== 'dead') alive[a.spawnIndex] = 1;
    zones[id] = { alive: packBits(alive), explored: packBits(zone.explored), ...(zone.bossDefeated ? { boss: true } : {}) };
  }
  return { seed: world.runSeed, difficulty: world.character.difficulty, zones };
}

function packBits(bits: Uint8Array): string {
  const bytes = new Uint8Array(Math.ceil(bits.length / 8));
  bits.forEach((bit, i) => {
    if (bit) bytes[i >> 3] = (bytes[i >> 3] as number) | (1 << (i & 7));
  });
  return btoa(String.fromCharCode(...bytes));
}

function unpackBits(text: string): Uint8Array {
  const bytes = Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0));
  const bits = new Uint8Array(bytes.length * 8);
  bits.forEach((_, i) => (bits[i] = ((bytes[i >> 3] as number) >> (i & 7)) & 1));
  return bits;
}

export type Arrival = 'start' | 'back' | 'waypoint' | 'portal' | 'respawn';

export function enterZone(world: World, zoneId: string, arrival: Arrival, fromZone?: string) {
  const h = hero(world);
  const carts = world.actors.filter((a) => a.ownerId === h.id && a.state !== 'dead');
  if (world.zone) {
    world.zoneActors[world.zone.id] = world.actors.filter((a) => a.kind !== 'hero' && a.ownerId === undefined && a.state !== 'dead');
    world.zoneDrops[world.zone.id] = world.drops;
  }
  let zone = world.zones[zoneId];
  if (!zone) {
    const bonus = world.character.difficulty === 'overtime' && zoneId !== 'town' ? OVERTIME_LEVELS : 0;
    const gen = generateZone(zoneId, world.runSeed, bonus);
    zone = gen.zone;
    world.zones[zoneId] = zone;
    world.actors = [h];
    const saved = world.savedZones[zoneId];
    delete world.savedZones[zoneId];
    const alive = saved && unpackBits(saved.alive);
    const fresh = gen.zone;
    if (saved) {
      const explored = unpackBits(saved.explored);
      for (let i = 0; i < fresh.explored.length; i++) fresh.explored[i] = explored[i] ?? 0;
      fresh.bossDefeated = !!saved.boss;
    }
    gen.spawns.forEach((s, i) => {
      if (s.npc) {
        world.actors.push({ ...npcActor(world, s.defId, s.x, s.y), npcRole: s.npc });
      } else if (MONSTERS[s.defId] && (!alive || alive[i])) {
        // As in Diablo 2, champions are 2 levels above the area and bosses a level above.
        const m = spawnMonster(world, s.defId, s.x, s.y, fresh.monsterLevel + (s.boss ? 1 : s.champion ? 2 : 0), { champion: s.champion, boss: s.boss });
        m.spawnIndex = i;
      }
    });
    world.zoneActors[zoneId] = world.actors.filter((a) => a.kind !== 'hero');
  }
  world.zone = zone;
  world.actors = [h, ...carts, ...(world.zoneActors[zoneId] ?? [])];
  world.drops = world.zoneDrops[zoneId] ?? [];
  world.projectiles = [];
  world.effects = [];
  world.intent = null;
  world.queued = null;
  h.path = [];
  h.action = undefined;
  h.state = 'idle';

  let spot = zone.spawn;
  if (arrival === 'back' && fromZone) {
    const exit = zone.exits.find((e) => e.to === fromZone);
    if (exit) {
      const inward = { x: exit.x + Math.sign(zone.width * TILE * 0.5 - exit.x) * TILE * 3, y: exit.y };
      spot = nearestOpen(zone, inward.x, inward.y) ?? zone.spawn;
    }
  } else if ((arrival === 'waypoint' || arrival === 'portal') && zone.waypoint) {
    spot = nearestOpen(zone, zone.waypoint.x + 40, zone.waypoint.y + 110) ?? zone.spawn;
  } else if (arrival === 'portal' && world.portal) {
    spot = { x: world.portal.x, y: world.portal.y };
  }
  if (arrival === 'portal' && world.portal && zoneId === world.portal.zoneId) spot = { x: world.portal.x, y: world.portal.y };
  h.x = spot.x;
  h.y = spot.y;
  for (const cart of carts) {
    cart.x = h.x - 60 + random(world.rng) * 40;
    cart.y = h.y + 40;
  }

  if (zoneId === 'town') {
    world.shop = shopStock(world.rng, world.character);
    const d = derive(world.character);
    h.hp = h.maxHp = d.maxPep;
    world.hustle = d.maxHustle;
    if (world.portal && zone.waypoint) {
      world.effects.push({ id: world.nextId++, kind: 'portal', team: 'hero', ownerId: h.id, x: zone.waypoint.x + 230, y: zone.waypoint.y + 30, radius: 70, ttl: Infinity, maxTtl: Infinity, damage: 0, tick: 1, nextTick: 0 });
    }
  }
  world.events.push({ kind: 'zone', zoneId });
}

function npcActor(world: World, defId: string, x: number, y: number): Actor {
  return {
    id: world.nextId++,
    kind: 'npc',
    defId,
    x,
    y,
    radius: 34,
    facing: 1,
    state: 'idle',
    stateTime: 0,
    hp: 1,
    maxHp: 1,
    level: 1,
    path: [],
    targetId: null,
    buffs: freshBuffs(),
    hitFlash: 0,
    deadTime: 0,
    looted: true,
  };
}

// Drinks from a belt slot.
export function drink(world: World, beltIndex: number) {
  const c = world.character;
  const h = hero(world);
  if (h.state === 'dead') return;
  const item = c.belt[beltIndex];
  if (!item) return;
  const def = CONSUMABLES[item.base];
  if (!def) return;
  if (def.portal) return useRadio(world);
  useOne(c.belt, beltIndex);
  const d = derive(c);
  if (def.pep) h.hp = Math.min(h.maxHp, h.hp + d.maxPep * def.pep);
  if (def.hustle) world.hustle = Math.min(d.maxHustle, world.hustle + d.maxHustle * def.hustle);
  world.events.push({ kind: 'potion', base: item.base });
}

// Uses the belt's dispatch radio: a ride back to HQ that waits to bring you back.
export function useRadio(world: World) {
  if (world.zone.id === 'town') {
    world.events.push({ kind: 'say', text: "You're already at HQ." });
    return;
  }
  const slot = beltSlot('dispatchRadio');
  if (!world.character.belt[slot]) return;
  useOne(world.character.belt, slot);
  const h = hero(world);
  world.portal = { zoneId: world.zone.id, x: h.x, y: h.y };
  world.events.push({ kind: 'say', text: 'Dispatch, this is Scrappy. Requesting a ride back!' });
  enterZone(world, 'town', 'portal');
}

function startAction(world: World, skill: string, tx: number, ty: number, targetId: number | null): boolean {
  const h = hero(world);
  const c = world.character;
  const rank = skill === 'attack' ? 0 : skillRank(c, skill);
  if (skill !== 'attack') {
    if (rank <= 0) return false;
    const problem = castProblem(world, skill);
    if (problem === 'hustle') {
      world.events.push({ kind: 'noHustle' });
      return false;
    }
    if (problem) return false;
    const def = skillDef(skill);
    world.hustle -= def.cost(rank);
    const cd = def.cooldown(rank);
    if (cd > 0) world.cooldowns[skill] = cd;
  }
  const { duration, impact } = actionTime(world, skill);
  const kind = skill === 'attack' ? 'melee' : skillDef(skill).kind;
  h.state = kind === 'melee' || kind === 'dash' ? 'attack' : kind === 'spin' ? 'channel' : 'cast';
  h.stateTime = 0;
  h.path = [];
  if (Math.abs(tx - h.x) > 4) h.facing = tx > h.x ? 1 : -1;
  h.action = { skill, rank, duration, impactAt: impact, impacted: false, targetX: tx, targetY: ty, targetId };
  world.events.push({ kind: 'swing', actorId: h.id });
  return true;
}

function applyCommand(world: World, cmd: Command) {
  const h = hero(world);
  if (cmd.stop) {
    world.intent = null;
    h.path = [];
  }
  if (cmd.travel) {
    if (world.character.waypoints.includes(cmd.travel) && cmd.travel !== world.zone.id) enterZone(world, cmd.travel, 'waypoint');
    return;
  }
  if (cmd.usePortal) world.intent = { kind: 'portal' };
  else if (cmd.useWaypoint) world.intent = { kind: 'waypoint' };
  else if (cmd.useStash) world.intent = { kind: 'stash' };
  else if (cmd.useExit !== undefined) world.intent = { kind: 'exit', index: cmd.useExit };
  else if (cmd.pickupId !== undefined) world.intent = { kind: 'pickup', dropId: cmd.pickupId };
  else if (cmd.cast) {
    const { skill, x, y, targetId } = cmd.cast;
    if (needsTarget(skill)) {
      const t = targetId !== undefined ? world.actors.find((a) => a.id === targetId && a.kind === 'monster' && a.ownerId === undefined) : undefined;
      const same = world.intent?.kind === 'attack' && world.intent.targetId === t?.id && world.intent.skill === skill;
      if (t) {
        if (!same) world.intent = { kind: 'attack', targetId: t.id, skill };
      } else startAction(world, skill, x, y, null);
    } else {
      world.intent = null;
      startAction(world, skill, x, y, targetId ?? null);
    }
    return;
  } else if (cmd.targetId !== undefined) {
    const t = world.actors.find((a) => a.id === cmd.targetId);
    // Holding the mouse on a target repeats the order every frame; keep the intent it started.
    const same = world.intent && 'targetId' in world.intent && world.intent.targetId === t?.id && (world.intent.kind !== 'attack' || world.intent.skill === 'attack');
    if (same) return;
    if (t?.kind === 'npc') world.intent = { kind: 'talk', targetId: t.id };
    else if (t?.kind === 'monster' && t.ownerId === undefined && t.state !== 'dead') world.intent = { kind: 'attack', targetId: t.id, skill: 'attack' };
  } else if (cmd.attackAt) {
    world.intent = null;
    startAction(world, 'attack', cmd.attackAt.x, cmd.attackAt.y, null);
  } else if (cmd.moveTo) {
    world.intent = null;
    const last = h.path[h.path.length - 1];
    world.repath -= 1;
    if (!last || Math.hypot(last.x - cmd.moveTo.x, last.y - cmd.moveTo.y) > 40 || world.repath <= 0) {
      pathTo(world, h, cmd.moveTo.x, cmd.moveTo.y);
      world.repath = 8;
    }
  }
}

function heroSpeed(h: Actor, moveSpeed: number) {
  return moveSpeed * (h.buffs.slow > 0 ? 0.6 : 1) * (h.buffs.chill > 0 ? 0.6 : 1);
}

function processIntent(world: World, h: Actor, dt: number, moveSpeed: number) {
  const intent = world.intent;
  if (!intent) return;
  const repath = { t: world.repath / 20 };
  const walkTo = (x: number, y: number, within: number): boolean => {
    const before = Math.hypot(x - h.x, y - h.y);
    if (before <= within) {
      world.stuck = 0;
      return true;
    }
    chase(world, h, x, y, heroSpeed(h, moveSpeed), dt, repath);
    world.repath = repath.t * 20;
    h.state = 'walk';
    // Barely moving: something is in the way. Measured as distance from where the walk last
    // made headway, so a detour around a wall still counts as progress but jittering against
    // a corner doesn't.
    if (world.stuckIntent !== world.intent) {
      world.stuckIntent = world.intent;
      world.stuckFrom = { x: h.x, y: h.y };
    }
    if (Math.hypot(h.x - world.stuckFrom.x, h.y - world.stuckFrom.y) > 24) {
      world.stuckFrom = { x: h.x, y: h.y };
      world.stuck = 0;
    } else world.stuck += dt;
    return false;
  };
  const giveUp = () => {
    if (world.stuck < 0.8) return false;
    world.stuck = 0;
    world.intent = null;
    h.path = [];
    h.state = 'idle';
    return true;
  };
  switch (intent.kind) {
    case 'attack': {
      const t = world.actors.find((a) => a.id === intent.targetId);
      if (!t || t.state === 'dead') {
        world.intent = null;
        return;
      }
      const reach = skillReach(world, intent.skill) + t.radius + h.radius + 8;
      const close = Math.hypot(t.x - h.x, t.y - h.y) <= reach * 1.4;
      const arrived = walkTo(t.x, t.y, reach);
      if (arrived || (close && world.stuck >= 0.8)) {
        world.stuck = 0;
        // Wedged just out of reach: one swing, then let it go.
        if (!arrived) world.intent = null;
        // Out of Hustle: fall back to a plain swing.
        const skill = intent.skill !== 'attack' && castProblem(world, intent.skill) === 'hustle' ? 'attack' : intent.skill;
        if (skill !== intent.skill) world.events.push({ kind: 'noHustle' });
        startAction(world, skill, t.x, t.y, t.id);
      } else giveUp();
      return;
    }
    case 'talk': {
      const t = world.actors.find((a) => a.id === intent.targetId);
      if (!t) return void (world.intent = null);
      if (!walkTo(t.x, t.y, 210)) {
        giveUp();
      } else {
        world.intent = null;
        h.state = 'idle';
        if (t.npcRole) world.events.push({ kind: 'talk', role: t.npcRole });
      }
      return;
    }
    case 'pickup': {
      const drop = world.drops.find((d) => d.id === intent.dropId);
      if (!drop) return void (world.intent = null);
      if (walkTo(drop.x, drop.y, 95) || (world.stuck >= 0.8 && Math.hypot(drop.x - h.x, drop.y - h.y) < 170)) {
        world.intent = null;
        world.stuck = 0;
        pickUp(world, drop.id);
      } else giveUp();
      return;
    }
    case 'exit': {
      const exit = world.zone.exits[intent.index];
      if (!exit) return void (world.intent = null);
      if (walkTo(exit.x, exit.y, 90)) {
        const from = world.zone.id;
        const forward = zoneDef(from).next === exit.to;
        enterZone(world, exit.to, forward ? 'start' : 'back', from);
      }
      return;
    }
    case 'waypoint': {
      const wp = world.zone.waypoint;
      if (!wp) return void (world.intent = null);
      if (walkTo(wp.x, wp.y, 180)) {
        world.intent = null;
        h.state = 'idle';
        world.events.push({ kind: 'waypointMenu' });
      } else giveUp();
      return;
    }
    case 'stash': {
      const spot = world.zone.stash;
      if (!spot) return void (world.intent = null);
      if (walkTo(spot.x, spot.y, 180)) {
        world.intent = null;
        h.state = 'idle';
        world.events.push({ kind: 'stashMenu' });
      } else giveUp();
      return;
    }
    case 'portal': {
      const portal = world.effects.find((e) => e.kind === 'portal');
      if (!portal || !world.portal) return void (world.intent = null);
      if (walkTo(portal.x, portal.y, 110)) {
        const back = world.portal;
        enterZone(world, back.zoneId, 'portal');
        world.portal = undefined;
      }
      return;
    }
  }
}

export function pickUp(world: World, dropId: number) {
  const drop = world.drops.find((d) => d.id === dropId);
  if (!drop) return;
  const c = world.character;
  if (drop.acorns) {
    c.acorns += drop.acorns;
    world.events.push({ kind: 'pickup', label: `+${drop.acorns} acorns`, x: drop.x, y: drop.y });
  } else if (drop.item) {
    const label = drop.item.count && drop.item.count > 1 ? `${drop.item.name} x${drop.item.count}` : drop.item.name;
    if (!hasRoom(c, drop.item) || !addItem(c, drop.item)) {
      world.events.push({ kind: 'inventoryFull', belt: isConsumable(drop.item) });
      return;
    }
    world.events.push({ kind: 'pickup', label, x: drop.x, y: drop.y });
  }
  world.drops.splice(world.drops.indexOf(drop), 1);
}

function respawn(world: World) {
  const h = hero(world);
  const c = world.character;
  const lost = Math.floor(c.acorns * 0.1);
  c.acorns -= lost;
  h.state = 'idle';
  h.buffs = freshBuffs();
  enterZone(world, 'town', 'respawn');
  world.events.push({ kind: 'say', text: lost > 0 ? `Back at HQ. You dropped ${lost} acorns on the way.` : 'Back at HQ. Shake it off!' });
}

function updateProjectiles(world: World, dt: number) {
  const h = hero(world);
  for (const p of [...world.projectiles]) {
    p.ttl -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    let done = p.ttl <= 0;
    if (p.gravity > 0) {
      p.vz -= p.gravity * dt;
      p.z += p.vz * dt;
      if (p.z <= 0) done = true;
    } else if (!pointOpen(world.zone, p.x, p.y) && world.zone.grid[cellOf(p.y) * world.zone.width + cellOf(p.x)] === 2) {
      // Tunnel walls stop straight shots.
      done = true;
    }
    if (!p.burst) {
      const targets = p.team === 'hero' ? enemies(world) : world.actors.filter((a) => a.state !== 'dead' && (a.kind === 'hero' || a.ownerId !== undefined));
      for (const t of targets) {
        if (done && !p.pierce) break;
        if (p.hit.includes(t.id) || dist(t, p) > t.radius + p.radius) continue;
        p.hit.push(t.id);
        if (t.kind === 'hero') damageHero(world, world.actors.find((a) => a.id === p.ownerId) ?? null, p.damage);
        else damageMonster(world, p.team === 'hero' ? h : null, t, p.damage, { stun: p.stun });
        if (!p.pierce) done = true;
      }
    }
    if (done) {
      if (p.burst) burst(world, p);
      world.projectiles.splice(world.projectiles.indexOf(p), 1);
    }
  }
}

function burst(world: World, p: World['projectiles'][number]) {
  const b = p.burst;
  if (!b) return;
  world.events.push({ kind: 'burst', x: p.x, y: p.y, radius: b.radius, fx: p.kind === 'compost' || p.kind === 'box' ? p.kind : 'splat' });
  if (p.team === 'hero') {
    for (const e of enemies(world)) if (dist(e, p) <= b.radius + e.radius) damageMonster(world, hero(world), e, p.damage);
    if (b.cloud) world.effects.push({ id: world.nextId++, kind: 'stink', team: 'hero', ownerId: p.ownerId, x: p.x, y: p.y, radius: b.radius * 0.85, ttl: 3, maxTtl: 3, damage: p.damage * 0.15, tick: 0.5, nextTick: 0.5 });
  } else {
    const owner = world.actors.find((a) => a.id === p.ownerId) ?? null;
    for (const t of world.actors) {
      if (t.state === 'dead' || (t.kind !== 'hero' && t.ownerId === undefined)) continue;
      if (dist(t, p) > b.radius + t.radius) continue;
      if (t.kind === 'hero') damageHero(world, owner, p.damage);
      else damageMonster(world, null, t, p.damage);
    }
    if (b.puddle) world.effects.push({ id: world.nextId++, kind: 'puddle', team: 'monster', ownerId: p.ownerId, x: p.x, y: p.y, radius: 70, ttl: 6, maxTtl: 6, damage: 0, tick: 1, nextTick: 1 });
  }
}

function updateEffects(world: World, dt: number, slipProof: boolean) {
  const h = hero(world);
  for (const e of [...world.effects]) {
    e.ttl -= dt;
    e.nextTick -= dt;
    if (e.kind === 'puddle' && !slipProof && h.state !== 'dead' && dist(h, e) < e.radius) h.buffs.slow = Math.max(h.buffs.slow, 0.3);
    if (e.nextTick <= 0 && e.damage > 0) {
      e.nextTick += e.tick;
      if (e.kind === 'storm') {
        // A bag drops somewhere on the route.
        const a = random(world.rng) * Math.PI * 2;
        const r = Math.sqrt(random(world.rng)) * e.radius;
        const x = e.x + Math.cos(a) * r;
        const y = e.y + Math.sin(a) * r * 0.8;
        world.events.push({ kind: 'burst', x, y, radius: 70, fx: 'bag' });
        for (const m of enemies(world)) if (Math.hypot(m.x - x, m.y - y) <= 70 + m.radius) damageMonster(world, h, m, e.damage);
      } else if (e.team === 'hero') {
        for (const m of enemies(world)) if (dist(m, e) <= e.radius + m.radius) damageMonster(world, h, m, e.damage);
      } else if (h.state !== 'dead' && dist(h, e) <= e.radius + h.radius) {
        damageHero(world, null, e.damage, { level: world.zone.monsterLevel });
      }
    }
    if (e.ttl <= 0) world.effects.splice(world.effects.indexOf(e), 1);
  }
}

function separate(world: World) {
  const list = world.actors.filter((a) => a.state !== 'dead' && a.kind !== 'npc');
  for (let i = 0; i < list.length; i++) {
    const a = list[i] as Actor;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j] as Actor;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = (a.radius + b.radius) * 0.85;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = (min - d) * 0.5;
      const nx = dx / d;
      const ny = dy / d;
      // The hero holds their ground; everything else shuffles.
      const aw = a.kind === 'hero' || a.boss ? 0 : b.kind === 'hero' || b.boss ? 1 : 0.5;
      const bw = 1 - aw;
      const ax = a.x - nx * push * 2 * aw;
      const ay = a.y - ny * push * 2 * aw;
      const bx = b.x + nx * push * 2 * bw;
      const by = b.y + ny * push * 2 * bw;
      if (aw > 0 && pointOpen(world.zone, ax, ay)) {
        a.x = ax;
        a.y = ay;
      }
      if (bw > 0 && pointOpen(world.zone, bx, by)) {
        b.x = bx;
        b.y = by;
      }
    }
  }
}

function explore(world: World, h: Actor) {
  const zone = world.zone;
  const cx = cellOf(h.x);
  const cy = cellOf(h.y);
  const r = 12;
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (x < 0 || y < 0 || x >= zone.width || y >= zone.height) continue;
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) zone.explored[y * zone.width + x] = 1;
    }
  }
  if (zone.waypoint && !world.character.waypoints.includes(zone.id) && dist(h, zone.waypoint) < 260) {
    world.character.waypoints.push(zone.id);
    world.events.push({ kind: 'waypointFound', zoneId: zone.id });
    if (world.character.quests.q6 && world.character.quests.q6 !== 'done' && BEACON_ZONES.every((id) => world.character.waypoints.includes(id))) completeQuest(world, 'q6');
  }
}

// Advances the world by dt seconds with this frame's command.
export function step(world: World, cmd: Command, dt: number) {
  world.time += dt;
  world.stats.timePlayed += dt;
  const h = hero(world);
  const c = world.character;
  const d = derive(c);
  h.maxHp = d.maxPep;
  h.level = c.level;

  for (const a of world.actors) {
    a.stateTime += dt;
    a.hitFlash = Math.max(0, a.hitFlash - dt);
    const b = a.buffs;
    b.stun = Math.max(0, b.stun - dt);
    b.chill = Math.max(0, b.chill - dt);
    b.slow = Math.max(0, b.slow - dt);
    b.protectionUp = Math.max(0, b.protectionUp - dt);
  }
  for (const k of Object.keys(world.cooldowns)) world.cooldowns[k] = Math.max(0, (world.cooldowns[k] ?? 0) - dt);

  if (h.state === 'dead') {
    world.respawnIn -= dt;
    if (world.respawnIn <= 0) respawn(world);
  } else {
    // Regen.
    h.hp = Math.min(h.maxHp, h.hp + d.pepRegen * dt);
    world.hustle = Math.min(d.maxHustle, world.hustle + d.hustleRegen * dt);

    if (cmd.drink !== undefined) drink(world, cmd.drink);
    const hasOrder = cmd.cast || cmd.targetId !== undefined || cmd.pickupId !== undefined || cmd.useExit !== undefined || cmd.useWaypoint || cmd.usePortal || cmd.travel || cmd.attackAt || cmd.stop;
    if (h.action) {
      if (hasOrder || cmd.moveTo) world.queued = cmd;
    } else if (h.buffs.stun <= 0) {
      applyCommand(world, world.queued && !hasOrder && !cmd.moveTo ? world.queued : cmd);
      world.queued = null;
    }

    if (h.action) {
      heroChannel(world, dt);
      if (!h.action.impacted && h.stateTime >= h.action.impactAt) {
        h.action.impacted = true;
        heroImpact(world);
      }
      if (h.action && h.stateTime >= h.action.duration) {
        h.action = undefined;
        h.state = 'idle';
        // Keep swinging at the same target while it's still up.
        if (world.queued) {
          applyCommand(world, world.queued);
          world.queued = null;
        }
      }
    } else if (world.intent) {
      processIntent(world, h, dt, d.moveSpeed);
    } else if (h.path.length > 0) {
      followPath(world, h, heroSpeed(h, d.moveSpeed), dt);
      h.state = h.path.length > 0 ? 'walk' : 'idle';
    } else if (h.state === 'walk') {
      h.state = 'idle';
    }
  }

  for (const a of [...world.actors]) {
    if (a.kind !== 'monster') continue;
    if (a.state === 'dead') {
      a.deadTime += dt;
      if (a.deadTime > CORPSE_TIME) world.actors.splice(world.actors.indexOf(a), 1);
      continue;
    }
    if (!a.ai?.aggro && a.ownerId === undefined && dist(a, h) > SIM_RADIUS) continue;
    monsterStep(world, a, dt);
    // Stinky champions leave a cloud behind them.
    if (a.champion === 'stinky' && a.state === 'walk' && Math.floor(a.stateTime / 1.2) !== Math.floor((a.stateTime - dt) / 1.2)) {
      world.effects.push({ id: world.nextId++, kind: 'stink', team: 'monster', ownerId: a.id, x: a.x, y: a.y, radius: 70, ttl: 3, maxTtl: 3, damage: 2 + a.level, tick: 0.5, nextTick: 0.5 });
    }
  }
  separate(world);
  updateProjectiles(world, dt);
  updateEffects(world, dt, d.slipProof);
  for (const drop of world.drops) drop.age += dt;

  world.exploreTimer -= dt;
  if (world.exploreTimer <= 0) {
    world.exploreTimer = 0.2;
    explore(world, h);
  }
}

// Things under a world point, for the mouse: the actor or drop the player is pointing at.
export function actorAt(world: World, x: number, y: number): Actor | null {
  let best: Actor | null = null;
  let bestD = Infinity;
  for (const a of world.actors) {
    if (a.kind === 'hero' || a.state === 'dead' || a.ownerId !== undefined) continue;
    const def = a.kind === 'monster' ? MONSTERS[a.defId] : undefined;
    const height = def?.boss ? 200 : a.kind === 'npc' ? 150 : 110;
    // Sprites stand on their point, so the clickable box rises above it.
    const dx = Math.abs(x - a.x);
    const dy = a.y - y;
    if (dx > a.radius + 20 || dy < -20 || dy > height) continue;
    const dd = dx + Math.abs(dy - height / 2) * 0.5;
    if (dd < bestD) {
      bestD = dd;
      best = a;
    }
  }
  return best;
}
