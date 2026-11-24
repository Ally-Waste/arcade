import { cartCount, cartHp, skillDef, strongArmPct, techMultiplier, tuneUpPep, valetDamage } from '../content/skills';
import { derive, skillRank } from './character';
import { damageMonster, hero, spawnMonster } from './combat';
import { circleOpen, lineOpen, nearestOpen } from './grid';
import { dist } from './movement';
import { random, range } from './rng';
import type { Actor, World } from './types';

export function enemies(world: World): Actor[] {
  return world.actors.filter((a) => a.kind === 'monster' && a.ownerId === undefined && a.state !== 'dead');
}

function toolHit(world: World, mult: number): number {
  const d = derive(world.character);
  return range(world.rng, d.minDamage, d.maxDamage + 0.99) * mult;
}

// Valet throws; Strong Arm adds to every one of them (they're all Pitch In).
function spellHit(world: World, id: string, rank: number): number {
  const [lo, hi] = valetDamage(id, rank);
  const d = derive(world.character);
  const arm = 1 + strongArmPct(skillRank(world.character, 'strongArm')) / 100;
  return range(world.rng, lo, hi + 0.99) * d.skillDamageMult * arm;
}

// Most carts the Valet can have out: Valet Cart's own count, plus one with Full Fleet.
export function maxCarts(world: World, rank: number): number {
  return cartCount(rank) + (skillRank(world.character, 'fullFleet') > 0 ? 1 : 0);
}

// How long one swing or cast takes, faster with swing speed.
export function actionTime(world: World, skill: string): { duration: number; impact: number } {
  const d = derive(world.character);
  const swing = 1 / d.swingsPerSecond;
  if (skill === 'attack') return { duration: swing, impact: swing * 0.5 };
  const def = skillDef(skill);
  if (def.kind === 'melee') return { duration: swing * 1.15, impact: swing * 1.15 * def.impact };
  if (def.kind === 'spin') return { duration: def.castTime, impact: 0 };
  const speedUp = 1 + (d.swingsPerSecond / 1.4 - 1) * 0.5;
  const t = def.castTime / Math.max(0.6, speedUp);
  return { duration: t, impact: t * def.impact };
}

export function skillReach(world: World, skill: string): number {
  const d = derive(world.character);
  if (skill === 'attack' || skillDef(skill).kind === 'melee') return d.reach;
  return skillDef(skill).range;
}

// Needs a target to walk up to and hit (as opposed to casting at a point).
export function needsTarget(skill: string): boolean {
  return skill === 'attack' || skillDef(skill).kind === 'melee';
}

function projectile(world: World, kind: 'bag' | 'bale' | 'bin' | 'leaf', h: Actor, angle: number, speed: number, damage: number, opts: { pierce?: boolean; radius?: number; ttl?: number; stun?: number } = {}) {
  world.projectiles.push({
    id: world.nextId++,
    kind,
    team: 'hero',
    ownerId: h.id,
    x: h.x + Math.cos(angle) * 30,
    y: h.y - 10 + Math.sin(angle) * 30,
    z: 50,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    vz: 0,
    gravity: 0,
    damage,
    radius: opts.radius ?? 26,
    ttl: opts.ttl ?? 1.4,
    pierce: opts.pierce ?? false,
    hit: [],
    stun: opts.stun,
  });
}

// The swing or cast lands. Called once, at the action's impact time.
export function heroImpact(world: World) {
  const h = hero(world);
  const a = h.action;
  if (!a) return;
  const c = world.character;
  const skill = a.skill;
  const rank = a.rank;
  const angle = Math.atan2(a.targetY - h.y, a.targetX - h.x);
  const target = a.targetId !== null ? world.actors.find((t) => t.id === a.targetId) : undefined;
  const d = derive(c);
  world.events.push({ kind: 'cast', skill, x: a.targetX, y: a.targetY });

  if (skill === 'attack' || skill === 'heavyLift') {
    if (target && target.state !== 'dead' && dist(target, h) <= d.reach + target.radius + h.radius + 30) {
      const mult = skill === 'attack' ? 1 : techMultiplier(skill, rank);
      damageMonster(world, h, target, toolHit(world, mult), { melee: true });
    }
    return;
  }
  switch (skill) {
    case 'sweep': {
      for (const e of enemies(world)) {
        const dx = e.x - h.x;
        const dy = e.y - h.y;
        if (Math.hypot(dx, dy) > d.reach + e.radius + 60) continue;
        if (dx * Math.cos(angle) + dy * Math.sin(angle) < -10) continue;
        damageMonster(world, h, e, toolHit(world, techMultiplier(skill, rank)), { melee: true });
      }
      return;
    }
    case 'bagToss':
      projectile(world, 'bag', h, angle, 950, spellHit(world, skill, rank));
      return;
    case 'rollingTote':
      projectile(world, 'bin', h, angle, 620, spellHit(world, skill, rank), { pierce: true, radius: 46, ttl: 1.8 });
      return;
    case 'binToss':
      projectile(world, 'bin', h, angle, 820, toolHit(world, techMultiplier(skill, rank)), { radius: 34, ttl: 1, stun: 0.8 });
      return;
    case 'cardboardBreakdown': {
      const dd = Math.min(skillDef(skill).range, Math.hypot(a.targetX - h.x, a.targetY - h.y));
      const speed = Math.max(380, dd * 1.4);
      const flight = dd / speed;
      world.projectiles.push({
        id: world.nextId++,
        kind: 'box',
        team: 'hero',
        ownerId: h.id,
        x: h.x,
        y: h.y - 10,
        z: 60,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        vz: (1600 * flight) / 2,
        gravity: 1600,
        damage: spellHit(world, skill, rank),
        radius: 30,
        ttl: flight + 0.05,
        pierce: false,
        hit: [],
        burst: { radius: 150 },
      });
      return;
    }
    case 'fullRoute':
      world.effects.push({ id: world.nextId++, kind: 'storm', team: 'hero', ownerId: h.id, x: a.targetX, y: a.targetY, radius: 230, ttl: 3, maxTtl: 3, damage: spellHit(world, skill, rank), tick: 0.12, nextTick: 0 });
      return;
    case 'breakItDown': {
      const radius = skillDef(skill).range;
      world.events.push({ kind: 'burst', x: h.x, y: h.y, radius, fx: 'shockwave' });
      for (const e of enemies(world)) {
        if (dist(e, h) > radius + e.radius) continue;
        damageMonster(world, h, e, toolHit(world, techMultiplier(skill, rank)), { stun: 1 + 0.1 * rank, melee: true });
      }
      return;
    }
    case 'allStop': {
      const radius = skillDef(skill).range;
      world.events.push({ kind: 'burst', x: h.x, y: h.y, radius, fx: 'shout' });
      for (const e of enemies(world)) if (dist(e, h) <= radius + e.radius) e.buffs.stun = Math.max(e.buffs.stun, (1.6 + 0.15 * rank) * (e.boss ? 0.4 : 1));
      return;
    }
    case 'toolboxTalk':
      world.events.push({ kind: 'burst', x: h.x, y: h.y, radius: 150, fx: 'shield' });
      h.buffs.protectionUp = 40;
      world.heroBuff.protectionPct = 30 + 12 * rank;
      return;
    case 'valetCart': {
      const carts = world.actors.filter((x) => x.ownerId === h.id && x.state !== 'dead');
      if (carts.length >= maxCarts(world, rank)) {
        const oldest = carts[0] as Actor;
        oldest.hp = 0;
        oldest.state = 'dead';
      }
      const spot = nearestOpen(world.zone, a.targetX, a.targetY) ?? { x: h.x, y: h.y };
      const cart = spawnMonster(world, 'valetCart', spot.x, spot.y, rank, { ownerId: h.id });
      cart.maxHp = cart.hp = Math.round(cartHp(rank) * (1 + tuneUpPep(skillRank(c, 'tuneUp')) / 100));
      world.events.push({ kind: 'burst', x: spot.x, y: spot.y, radius: 70, fx: 'sparkle' });
      return;
    }
    case 'beepBeep': {
      // Every cart charges the trash under the cursor (or the closest to where you pointed).
      const goal = target && target.state !== 'dead' ? target : enemies(world).filter((e) => Math.hypot(e.x - a.targetX, e.y - a.targetY) < 260).sort((p, q) => Math.hypot(p.x - a.targetX, p.y - a.targetY) - Math.hypot(q.x - a.targetX, q.y - a.targetY))[0];
      world.events.push({ kind: 'burst', x: h.x, y: h.y, radius: 120, fx: 'shout' });
      if (!goal) return;
      for (const cart of world.actors) {
        if (cart.ownerId !== h.id || cart.state === 'dead' || !cart.ai) continue;
        cart.ai.rushId = goal.id;
        cart.ai.rushTime = 2.5;
        cart.ai.rushRank = rank;
      }
      return;
    }
    case 'dollyDash': {
      // The dash itself happens over the wind-up (see dashStep); this is the hit.
      if (target && target.state !== 'dead' && dist(target, h) <= d.reach + target.radius + h.radius + 50) {
        damageMonster(world, h, target, toolHit(world, techMultiplier(skill, rank)), { melee: true, stun: 0.4 });
      }
      return;
    }
    default:
      return;
  }
}

// Dolly Dash closes the distance before it hits; Strap Down moves and hits as it goes.
export function heroChannel(world: World, dt: number) {
  const h = hero(world);
  const a = h.action;
  if (!a) return;
  if (a.skill === 'dollyDash' && h.stateTime < a.impactAt) {
    const target = world.actors.find((t) => t.id === a.targetId);
    const tx = target?.x ?? a.targetX;
    const ty = target?.y ?? a.targetY;
    const dd = Math.hypot(tx - h.x, ty - h.y);
    const stop = (target?.radius ?? 0) + h.radius + 20;
    if (dd > stop) {
      const step = Math.min(dd - stop, 1300 * dt);
      const nx = h.x + ((tx - h.x) / dd) * step;
      const ny = h.y + ((ty - h.y) / dd) * step;
      if (circleOpen(world.zone, nx, ny, h.radius)) {
        h.x = nx;
        h.y = ny;
      }
    }
  }
  if (a.skill === 'strapDown') {
    const dd = Math.hypot(a.targetX - h.x, a.targetY - h.y);
    if (dd > 10) {
      const step = Math.min(dd, derive(world.character).moveSpeed * 1.1 * dt);
      const nx = h.x + ((a.targetX - h.x) / dd) * step;
      const ny = h.y + ((a.targetY - h.y) / dd) * step;
      if (circleOpen(world.zone, nx, ny, h.radius)) {
        h.x = nx;
        h.y = ny;
      }
    }
    // A hit on everything nearby every quarter second.
    const before = Math.floor((h.stateTime - dt) / 0.25);
    const now = Math.floor(h.stateTime / 0.25);
    if (now !== before) {
      const reach = derive(world.character).reach + 50;
      for (const e of enemies(world)) if (dist(e, h) <= reach + e.radius) damageMonster(world, h, e, toolHit(world, techMultiplier('strapDown', a.rank)), { melee: true });
    }
  }
}

// Can the hero use this skill right now? Returns why not, for a message.
export function castProblem(world: World, skill: string): 'hustle' | 'cooldown' | null {
  if (skill === 'attack') return null;
  const rank = skillRank(world.character, skill);
  const def = skillDef(skill);
  if ((world.cooldowns[skill] ?? 0) > 0) return 'cooldown';
  if (world.hustle < def.cost(rank)) return 'hustle';
  return null;
}

export function lineClear(world: World, ax: number, ay: number, bx: number, by: number) {
  return lineOpen(world.zone, ax, ay, bx, by);
}

export const jitter = (world: World, n: number) => (random(world.rng) - 0.5) * n;
