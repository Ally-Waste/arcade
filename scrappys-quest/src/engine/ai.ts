import { beepBeepMultiplier, cartDamage, crewHustle, fleetSpeedPct, tuneUpDamage } from '../content/skills';
import { derive, skillRank } from './character';
import { type MonsterMove, monsterDef } from '../content/monsters';
import { damageHero, damageMonster, engage, hero, monsterDamage, spawnMonster } from './combat';
import { circleOpen, lineOpen, nearestOpen } from './grid';
import { chase, dist, stepToward } from './movement';
import { random, weighted } from './rng';
import type { Actor, World } from './types';

const AGGRO_RANGE = 420;
const LEASH = 1400;

// The hero or one of the hero's carts, whichever is closer.
function pickTarget(world: World, m: Actor): Actor | null {
  let best: Actor | null = null;
  let bestD = Infinity;
  for (const a of world.actors) {
    if (a.state === 'dead') continue;
    if (a.kind !== 'hero' && a.ownerId === undefined) continue;
    const d = dist(a, m) + (a.kind === 'hero' ? 0 : 80);
    if (d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return best;
}

function startMove(m: Actor, move: MonsterMove, tx: number, ty: number, targetId: number, speedMult: number) {
  m.state = 'attack';
  m.stateTime = 0;
  m.path = [];
  m.facing = tx >= m.x ? 1 : -1;
  m.action = { skill: move.name, rank: 0, duration: (move.windup + move.recovery) / speedMult, impactAt: move.windup / speedMult, impacted: false, targetX: tx, targetY: ty, targetId };
}

function hitTarget(world: World, m: Actor, t: Actor, amount: number, opts: { slow?: number; chill?: number } = {}) {
  if (t.kind === 'hero') damageHero(world, m, amount, { ...opts, level: m.level });
  else damageMonster(world, m, t, amount);
}

// The move lands.
function impact(world: World, m: Actor, move: MonsterMove, t: Actor | undefined) {
  const a = m.action;
  if (!a) return;
  switch (move.kind) {
    case 'melee': {
      if (t && t.state !== 'dead' && dist(m, t) <= move.range + m.radius + t.radius + 20) {
        hitTarget(world, m, t, monsterDamage(world, m, move.damage));
        if (m.ai && monsterDef(m.defId).ai === 'thief' && t.kind === 'hero') {
          const take = Math.min(world.character.acorns, 4 + m.level * 2);
          if (take > 0) {
            world.character.acorns -= take;
            m.ai.stolen += take;
            m.ai.mode = 'flee';
            m.ai.fleeTime = 3;
            world.events.push({ kind: 'say', text: `A trash panda swiped ${take} acorns!` });
          }
        }
      }
      break;
    }
    case 'lob':
    case 'shot': {
      const lob = move.kind === 'lob';
      const dx = a.targetX - m.x;
      const dy = a.targetY - m.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const speed = lob ? Math.min(560, Math.max(260, d * 1.1)) : 720;
      const flight = d / speed;
      world.projectiles.push({
        id: world.nextId++,
        kind: move.name === 'crownToss' ? 'crown' : move.name === 'bagToss' ? 'bag' : 'splat',
        team: 'monster',
        ownerId: m.id,
        x: m.x,
        y: m.y,
        z: lob ? 60 : 50,
        vx: (dx / d) * speed,
        vy: (dy / d) * speed,
        vz: lob ? (1600 * flight) / 2 : 0,
        gravity: lob ? 1600 : 0,
        damage: monsterDamage(world, m, move.damage),
        radius: lob ? 30 : 34,
        ttl: lob ? flight + 0.05 : 1.6,
        pierce: false,
        hit: [],
        burst: lob ? { radius: move.radius ?? 60, puddle: m.defId === 'leakyBag' } : undefined,
      });
      break;
    }
    case 'charge':
    case 'slam': {
      if (!m.ai) break;
      const dx = a.targetX - m.x;
      const dy = a.targetY - m.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const time = move.kind === 'charge' ? 0.7 : 0.4;
      const reach = move.kind === 'charge' ? Math.min(move.range + 120, d + 160) : Math.min(move.range, d);
      m.ai.chargeDx = (dx / d) * (reach / time);
      m.ai.chargeDy = (dy / d) * (reach / time);
      m.ai.moveTime = time;
      m.ai.mode = 'charge';
      m.ai.phase = move.kind === 'slam' ? 2 : 1;
      m.state = 'channel';
      m.stateTime = 0;
      m.action = { ...a, duration: time + move.recovery, impactAt: 999 };
      break;
    }
    case 'breath': {
      if (!t) break;
      const dx = t.x - m.x;
      const dy = t.y - m.y;
      const d = Math.hypot(dx, dy);
      const facing = Math.atan2(a.targetY - m.y, a.targetX - m.x);
      const off = Math.abs(((Math.atan2(dy, dx) - facing + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      world.events.push({ kind: 'burst', x: m.x + Math.cos(facing) * 200, y: m.y + Math.sin(facing) * 200, radius: 200, fx: 'ice' });
      if (d <= move.range && off < 0.7) hitTarget(world, m, t, monsterDamage(world, m, move.damage), { chill: 2.5 });
      break;
    }
    case 'summon': {
      const s = move.summon;
      if (!s) break;
      for (let i = 0; i < s.count; i++) {
        const ang = (i / s.count) * Math.PI * 2 + random(world.rng);
        const spot = nearestOpen(world.zone, m.x + Math.cos(ang) * 150, m.y + Math.sin(ang) * 150);
        if (!spot) continue;
        const minion = spawnMonster(world, s.defId, spot.x, spot.y, m.level);
        if (minion.ai) minion.ai.aggro = true;
      }
      world.events.push({ kind: 'say', text: `${monsterDef(m.defId).name} calls for backup!` });
      break;
    }
  }
}

// Charges and slams move the monster for a moment and hit what they reach.
function moving(world: World, m: Actor, dt: number) {
  const ai = m.ai;
  if (!ai || ai.moveTime === undefined) return false;
  ai.moveTime -= dt;
  const nx = m.x + (ai.chargeDx ?? 0) * dt;
  const ny = m.y + (ai.chargeDy ?? 0) * dt;
  if (circleOpen(world.zone, nx, ny, m.radius)) {
    m.x = nx;
    m.y = ny;
  }
  const def = monsterDef(m.defId);
  const move = def.moves.find((mv) => mv.name === m.action?.skill);
  const t = pickTarget(world, m);
  if (move && t && ai.phase === 1 && !m.action?.impacted && dist(m, t) < m.radius + t.radius + 20) {
    m.action && (m.action.impacted = true);
    hitTarget(world, m, t, monsterDamage(world, m, move.damage), { slow: 1 });
  }
  if (ai.moveTime <= 0) {
    if (move && ai.phase === 2) {
      // The slam lands.
      world.events.push({ kind: 'burst', x: m.x, y: m.y, radius: move.radius ?? 180, fx: 'shockwave' });
      for (const o of world.actors) {
        if (o.state === 'dead' || (o.kind !== 'hero' && o.ownerId === undefined)) continue;
        if (dist(o, m) <= (move.radius ?? 180) + o.radius) hitTarget(world, m, o, monsterDamage(world, m, move.damage));
      }
    }
    ai.moveTime = undefined;
    ai.mode = 'chase';
    ai.phase = 0;
    m.state = 'attack';
  }
  return true;
}

function moveReady(m: Actor, move: MonsterMove) {
  return (m.ai?.moveCd[move.name] ?? 0) <= 0;
}

export function monsterStep(world: World, m: Actor, dt: number) {
  const ai = m.ai;
  if (!ai || m.state === 'dead') return;
  const def = monsterDef(m.defId);
  if (ai.cooldown > 0) ai.cooldown -= dt;
  for (const k of Object.keys(ai.moveCd)) ai.moveCd[k] = (ai.moveCd[k] ?? 0) - dt;
  if (m.buffs.stun > 0) {
    m.state = 'stunned';
    m.action = undefined;
    ai.moveTime = undefined;
    return;
  }
  if (m.state === 'stunned') m.state = 'idle';
  if (m.state === 'hurt') {
    if (m.stateTime >= def.stagger) m.state = 'idle';
    else return;
  }
  const speedMult = m.champion === 'speedy' ? 1.5 : 1;
  const speed = def.speed * speedMult * (m.buffs.chill > 0 ? 0.5 : 1);

  if (def.ai === 'cart') return cartStep(world, m, dt, speed);

  if (moving(world, m, dt)) return;

  const t = pickTarget(world, m);
  const h = hero(world);
  if (!t || h.state === 'dead') {
    ai.aggro = false;
    if (m.state !== 'attack') m.state = 'idle';
    return;
  }
  const d = dist(m, t);
  if (!ai.aggro && dist(m, h) < AGGRO_RANGE && lineOpen(world.zone, m.x, m.y, h.x, h.y)) engage(world, m);
  if (ai.aggro && Math.hypot(m.x - ai.homeX, m.y - ai.homeY) > LEASH && dist(m, h) > 600) ai.aggro = false;

  // A move in progress.
  if (m.action) {
    const move = def.moves.find((mv) => mv.name === m.action?.skill);
    if (move && !m.action.impacted && m.stateTime >= m.action.impactAt) {
      m.action.impacted = true;
      impact(world, m, move, t);
      if (m.state === 'channel') return;
    }
    if (m.stateTime >= m.action.duration) {
      m.action = undefined;
      m.state = 'idle';
    }
    return;
  }

  if (!ai.aggro) {
    // Wander home if pulled away.
    const home = Math.hypot(m.x - ai.homeX, m.y - ai.homeY);
    if (home > 40) {
      chase(world, m, ai.homeX, ai.homeY, speed * 0.7, dt, { t: ai.repath });
      m.state = 'walk';
    } else m.state = 'idle';
    return;
  }

  // Trash pandas run off for a bit after a swipe.
  if (ai.mode === 'flee' && (ai.fleeTime ?? 0) > 0) {
    ai.fleeTime = (ai.fleeTime ?? 0) - dt;
    const away = { x: m.x + (m.x - t.x), y: m.y + (m.y - t.y) };
    stepToward(world, m, away.x, away.y, speed * dt);
    m.state = 'walk';
    if ((ai.fleeTime ?? 0) <= 0) ai.mode = 'chase';
    return;
  }

  const reachOf = (mv: MonsterMove) => mv.range + m.radius + t.radius;
  const repath = { t: ai.repath };
  const finish = () => {
    ai.repath = repath.t;
  };

  if (def.ai === 'ranged') {
    const lob = def.moves[0] as MonsterMove;
    const clear = lineOpen(world.zone, m.x, m.y, t.x, t.y);
    if (d < 220 && ai.cooldown > 0.6) {
      // Back off slowly, so melee can still catch up.
      stepToward(world, m, m.x + (m.x - t.x), m.y + (m.y - t.y), speed * 0.55 * dt);
      m.state = 'walk';
    } else if (d > lob.range || !clear) {
      chase(world, m, t.x, t.y, speed, dt, repath);
      m.state = 'walk';
    } else if (ai.cooldown <= 0) {
      startMove(m, lob, t.x, t.y, t.id, speedMult);
      ai.cooldown = lob.cooldown;
    } else m.state = 'idle';
    return finish();
  }

  if (def.ai === 'boss' || def.ai === 'charger') {
    // Bosses call for backup once each time they drop past 75%, 50% and 25%.
    const summonDue = m.hp < m.maxHp * (0.75 - 0.25 * ai.summons) && ai.summons < 3;
    const options = def.moves.filter((mv) => moveReady(m, mv) && (mv.kind === 'summon' ? summonDue : d <= reachOf(mv)) && (mv.kind !== 'charge' || (d > 160 && lineOpen(world.zone, m.x, m.y, t.x, t.y, m.radius))));
    if (options.length > 0 && ai.cooldown <= 0) {
      const move = weighted(world.rng, options.map((mv) => ({ weight: mv.weight ?? 1, value: mv })));
      startMove(m, move, t.x, t.y, t.id, speedMult);
      ai.moveCd[move.name] = move.cooldown;
      if (move.kind === 'summon') ai.summons++;
      ai.cooldown = def.ai === 'boss' ? 0.6 : 0.9;
      return finish();
    }
    const melee = def.moves.find((mv) => mv.kind === 'melee') ?? (def.moves[0] as MonsterMove);
    if (d > reachOf(melee) - 10) {
      chase(world, m, t.x, t.y, speed, dt, repath);
      m.state = 'walk';
    } else m.state = 'idle';
    return finish();
  }

  // Melee and thieves.
  const swing = def.moves[0] as MonsterMove;
  if (d <= reachOf(swing)) {
    if (ai.cooldown <= 0) {
      startMove(m, swing, t.x, t.y, t.id, speedMult);
      ai.cooldown = swing.cooldown / speedMult;
    } else {
      m.state = 'idle';
      m.facing = t.x >= m.x ? 1 : -1;
    }
  } else {
    chase(world, m, t.x, t.y, speed, dt, repath);
    m.state = 'walk';
  }
  finish();
}

// The Valet's cart: stays near the hero and rams the closest trash. Cart Crew's passives make
// it faster and harder-hitting; Beep Beep! sends it charging at one target.
function cartStep(world: World, cart: Actor, dt: number, baseSpeed: number) {
  const h = hero(world);
  const ai = cart.ai;
  if (!ai) return;
  const c = world.character;
  const speed = baseSpeed * (1 + fleetSpeedPct(skillRank(c, 'fullFleet')) / 100);
  let target: Actor | null = null;
  let best = 460;
  for (const o of world.actors) {
    if (o.kind !== 'monster' || o.ownerId !== undefined || o.state === 'dead') continue;
    const d = dist(o, cart);
    if (d < best && dist(o, h) < 750) {
      best = d;
      target = o;
    }
  }
  // Beep Beep!: charge the chosen trash until it's hit, gone, or time runs out.
  const rushing = ai.rushId !== undefined && (ai.rushTime ?? 0) > 0 ? world.actors.find((a) => a.id === ai.rushId && a.state !== 'dead') : undefined;
  if (ai.rushId !== undefined && (!rushing || (ai.rushTime ?? 0) <= 0)) ai.rushId = undefined;
  if (rushing) {
    ai.rushTime = (ai.rushTime ?? 0) - dt;
    target = rushing;
    best = dist(rushing, cart);
  }
  if (cart.action) {
    if (!cart.action.impacted && cart.stateTime >= cart.action.impactAt) {
      cart.action.impacted = true;
      const t = world.actors.find((a) => a.id === cart.action?.targetId);
      if (t && t.state !== 'dead' && dist(t, cart) < t.radius + cart.radius + 70) {
        const [lo, hi] = cartDamage(cart.level);
        const charge = cart.action.skill === 'charge' ? beepBeepMultiplier(cart.action.rank) : 1;
        const tuned = 1 + tuneUpDamage(skillRank(c, 'tuneUp')) / 100;
        const push = cart.action.skill === 'charge' ? 45 : 20;
        damageMonster(world, cart, t, (lo + random(world.rng) * (hi - lo)) * tuned * charge, { knockback: { dx: Math.sign(t.x - cart.x) * push, dy: 0 }, stun: cart.action.skill === 'charge' ? 0.6 : undefined });
        // Zero Incidents: every ram gives the Valet a little Hustle back.
        const refund = crewHustle(skillRank(c, 'zeroIncidents'));
        if (refund > 0) world.hustle = Math.min(derive(c).maxHustle, world.hustle + refund);
      }
    }
    if (cart.stateTime >= cart.action.duration) {
      cart.action = undefined;
      cart.state = 'idle';
    }
    return;
  }
  const repath = { t: ai.repath };
  if (target) {
    if (best <= target.radius + cart.radius + 55) {
      if (ai.cooldown <= 0 || rushing) {
        cart.state = 'attack';
        cart.stateTime = 0;
        cart.facing = target.x >= cart.x ? 1 : -1;
        cart.action = { skill: rushing ? 'charge' : 'ram', rank: rushing ? (ai.rushRank ?? 1) : 0, duration: 0.6, impactAt: 0.25, impacted: false, targetX: target.x, targetY: target.y, targetId: target.id };
        ai.cooldown = 0.75;
        ai.rushId = undefined;
      }
    } else {
      chase(world, cart, target.x, target.y, rushing ? speed * 1.8 : speed, dt, repath);
      cart.state = 'walk';
    }
  } else if (dist(cart, h) > 160) {
    chase(world, cart, h.x - h.facing * 70, h.y + 30, speed, dt, repath);
    cart.state = 'walk';
  } else cart.state = 'idle';
  ai.repath = repath.t;
  // Carts left far behind catch up.
  if (dist(cart, h) > 1100) {
    cart.x = h.x - 60;
    cart.y = h.y + 40;
  }
}
