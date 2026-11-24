import { CHAMPION_FIRST, CHAMPION_LAST, damageAt, hpAt, monsterDef, xpAt } from '../content/monsters';
import { crewGuardPct } from '../content/skills';
import { QUESTS } from '../content/zones';
import { derive, gainXp, mitigate, skillRank, xpScale } from './character';
import { nearestOpen } from './grid';
import { makeConsumable, makeGear, rollRarity } from './items';
import { type Rng, pick, random, range, weighted } from './rng';
import type { Actor, ChampionMod, Character, Drop, Item, World } from './types';

export const CORPSE_TIME = 2.5;

export function hero(world: World): Actor {
  const h = world.actors.find((a) => a.id === world.heroId);
  if (!h) throw new Error('No hero');
  return h;
}

export function freshBuffs() {
  return { protectionUp: 0, chill: 0, stun: 0, slow: 0 };
}

export function spawnMonster(world: World, defId: string, x: number, y: number, level: number, opts: { champion?: ChampionMod; boss?: boolean; ownerId?: number } = {}): Actor {
  const def = monsterDef(defId);
  let maxHp = hpAt(def.hp, level);
  if (opts.champion) maxHp = Math.round(maxHp * (opts.champion === 'extraMessy' ? 3 : 2));
  if (world.character.difficulty === 'overtime' && !opts.ownerId) maxHp = Math.round(maxHp * 1.3);
  const actor: Actor = {
    id: world.nextId++,
    kind: 'monster',
    defId,
    x,
    y,
    radius: def.radius,
    facing: -1,
    state: 'idle',
    stateTime: 0,
    hp: maxHp,
    maxHp,
    level,
    path: [],
    targetId: null,
    buffs: freshBuffs(),
    hitFlash: 0,
    ai: { mode: 'idle', homeX: x, homeY: y, cooldown: 0.5 + random(world.rng), repath: 0, aggro: false, phase: 0, stolen: 0, moveCd: {}, summons: 0 },
    champion: opts.champion,
    boss: opts.boss,
    ownerId: opts.ownerId,
    deadTime: 0,
    looted: false,
  };
  if (opts.champion) actor.uniqueName = `${pick(world.rng, CHAMPION_FIRST)} ${pick(world.rng, CHAMPION_LAST)}`;
  world.actors.push(actor);
  return actor;
}

// A monster move's damage at its level, scaled for champions and difficulty.
export function monsterDamage(world: World, monster: Actor, base: [number, number]): number {
  let dmg = damageAt(range(world.rng, base[0], base[1]), monster.level);
  if (monster.champion) dmg *= 1.3;
  if (world.character.difficulty === 'overtime' && monster.ownerId === undefined) dmg *= 1.2;
  return dmg;
}

export interface HitOptions {
  stun?: number;
  chill?: number;
  knockback?: { dx: number; dy: number };
  // Valet skill hits don't heal via Pep-on-hit; tool hits do.
  melee?: boolean;
}

// A monster notices the hero, and so does the rest of its pack.
export function engage(world: World, m: Actor) {
  for (const o of world.actors) {
    if (o.kind !== 'monster' || !o.ai || o.ownerId !== undefined || o.state === 'dead') continue;
    if (o === m || Math.hypot(o.ai.homeX - (m.ai?.homeX ?? m.x), o.ai.homeY - (m.ai?.homeY ?? m.y)) < 380) o.ai.aggro = true;
  }
  if (m.boss) world.events.push({ kind: 'boss', actorId: m.id });
}

// Hits a monster (or the hero's cart). Returns the damage dealt.
export function damageMonster(world: World, attacker: Actor | null, target: Actor, amount: number, opts: HitOptions = {}): number {
  if (target.state === 'dead' || target.kind !== 'monster') return 0;
  // Zero Incidents: the Valet's carts shrug off part of every hit.
  const guard = target.ownerId !== undefined ? crewGuardPct(skillRank(world.character, 'zeroIncidents')) : 0;
  const dealt = Math.max(1, Math.round(amount * (1 - guard / 100)));
  target.hp -= dealt;
  target.hitFlash = 0.12;
  if (target.ai && !target.ai.aggro) engage(world, target);
  world.events.push({ kind: 'hit', targetId: target.id, damage: dealt, x: target.x, y: target.y, heroHit: false });
  if (opts.stun) target.buffs.stun = Math.max(target.buffs.stun, target.boss ? opts.stun * 0.4 : opts.stun);
  if (opts.chill) target.buffs.chill = Math.max(target.buffs.chill, opts.chill);
  if (opts.knockback && !target.boss) {
    target.x += opts.knockback.dx;
    target.y += opts.knockback.dy;
  }
  const def = monsterDef(target.defId);
  if (target.hp > 0 && def.stagger > 0 && dealt >= target.maxHp * 0.18 && !target.boss) {
    target.state = 'hurt';
    target.stateTime = 0;
    target.action = undefined;
  }
  if (attacker && attacker.kind === 'hero' && opts.melee) {
    const d = derive(world.character);
    if (d.pepOnHit > 0) attacker.hp = Math.min(attacker.maxHp, attacker.hp + d.pepOnHit);
  }
  if (target.hp <= 0) killMonster(world, target);
  return dealt;
}

export function damageHero(world: World, attacker: Actor | null, amount: number, opts: { slow?: number; chill?: number; level?: number } = {}) {
  const h = hero(world);
  if (h.state === 'dead') return;
  const d = derive(world.character);
  const protection = d.protection * (1 + (h.buffs.protectionUp > 0 ? world.heroBuff.protectionPct : 0) / 100);
  const dealt = Math.max(1, Math.round(mitigate(amount, protection, opts.level ?? attacker?.level ?? 1) * d.damageTakenMult));
  h.hp -= dealt;
  h.hitFlash = 0.15;
  world.events.push({ kind: 'hit', targetId: h.id, damage: dealt, x: h.x, y: h.y, heroHit: true });
  if (attacker?.champion === 'sticky' || opts.slow) h.buffs.slow = Math.max(h.buffs.slow, opts.slow ?? 2);
  if (opts.chill) h.buffs.chill = Math.max(h.buffs.chill, opts.chill);
  if (h.hp <= 0) {
    h.hp = 0;
    h.state = 'dead';
    h.stateTime = 0;
    h.action = undefined;
    h.path = [];
    world.intent = null;
    world.respawnIn = 3;
    world.stats.deaths++;
    world.events.push({ kind: 'heroDown' });
  }
}

function killMonster(world: World, m: Actor) {
  m.hp = 0;
  m.state = 'dead';
  m.stateTime = 0;
  m.action = undefined;
  m.path = [];
  world.events.push({ kind: 'death', actorId: m.id, x: m.x, y: m.y });
  if (m.ownerId !== undefined) return;
  world.stats.kills++;
  const c = world.character;
  const def = monsterDef(m.defId);
  const xp = xpAt(def.xp, m.level) * (m.champion ? 3 : 1) * xpScale(c.level, m.level) * (c.difficulty === 'overtime' ? 1.4 : 1);
  const gained = gainXp(c, xp);
  if (gained > 0) {
    const h = hero(world);
    const d = derive(c);
    h.maxHp = d.maxPep;
    h.hp = d.maxPep;
    world.hustle = d.maxHustle;
    world.events.push({ kind: 'levelUp', level: c.level });
  }
  if (m.champion === 'splitting') {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const bug = spawnMonster(world, 'litterBug', m.x + Math.cos(a) * 40, m.y + Math.sin(a) * 40, m.level);
      if (bug.ai) bug.ai.aggro = true;
    }
  }
  if (m.ai && m.ai.stolen > 0) addDrop(world, m.x, m.y, { acorns: m.ai.stolen });
  rollLoot(world, m);
  if (m.boss) {
    world.zone.bossDefeated = true;
    const quest = QUESTS.find((q) => q.boss === m.defId && q.zone === world.zone.id);
    if (quest && c.quests[quest.id] !== 'done') completeQuest(world, quest.id);
  }
}

// Taking a job its giver offered puts it in the jobs log. Cleaning up a job's boss finishes it
// either way, accepted or not.
export function acceptQuest(c: Character, questId: string): boolean {
  if (c.quests[questId] !== 'offered') return false;
  c.quests[questId] = 'active';
  return true;
}

export function completeQuest(world: World, questId: string) {
  const c = world.character;
  const quest = QUESTS.find((q) => q.id === questId);
  if (!quest) return;
  c.quests[questId] = 'done';
  c.acorns += quest.acorns;
  c.skillPoints += quest.skillPoints;
  const next = quest.side ? undefined : QUESTS.slice(QUESTS.indexOf(quest) + 1).find((q) => !q.side);
  if (next && !c.quests[next.id]) c.quests[next.id] = 'offered';
  if (questId === 'q5') c.overtimeUnlocked = true;
  world.events.push({ kind: 'quest', questId, done: true });
}

export function addDrop(world: World, x: number, y: number, what: { item?: Item; acorns?: number }) {
  const a = random(world.rng) * Math.PI * 2;
  const r = 20 + random(world.rng) * 50;
  // Never inside a wall or a prop, where nobody could pick it up.
  const spot = nearestOpen(world.zone, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.7) ?? { x, y };
  const drop: Drop = { id: world.nextId++, x: spot.x, y: spot.y, ...what, age: 0 };
  world.drops.push(drop);
  world.events.push({ kind: 'drop', dropId: drop.id, rarity: what.item?.rarity });
}

function rollDrink(rng: Rng): string {
  return weighted(rng, [
    { weight: 55, value: 'waterBottle' },
    { weight: 30, value: 'coffeeThermos' },
    { weight: 10, value: 'sportsDrink' },
    { weight: 5, value: 'dispatchRadio' },
  ]);
}

export function rollLoot(world: World, m: Actor) {
  if (m.looted) return;
  m.looted = true;
  const c = world.character;
  const d = derive(c);
  const rng = world.rng;
  const level = m.level;
  const overtime = c.difficulty === 'overtime' ? 0.5 : 0;
  // Roughly Diablo 2's Act 1 Normal treasure classes, trimmed by a quarter: most trash drops
  // nothing; about 1 in 13 drops gear, mostly plain. Bosses drop a pile.
  const rate = 0.75;
  const rolls = m.boss ? 5 : m.champion ? 2 : 1;
  for (let i = 0; i < rolls; i++) {
    if (random(rng) < (m.boss ? 1 : m.champion ? 0.6 : 0.18) * rate) {
      const acorns = Math.round((4 + level * 2) * range(rng, 0.6, 1.4) * (m.boss ? 5 : 1) * (1 + d.acornFind / 100));
      addDrop(world, m.x, m.y, { acorns });
    }
    if (random(rng) < (m.boss ? 0.5 : m.champion ? 0.7 : 0.12) * rate) addDrop(world, m.x, m.y, { item: makeConsumable(c, rollDrink(rng), 1) });
    const gearChance = (m.boss ? 0.7 : m.champion ? 0.4 : 0.1) * rate;
    // A boss's first drop is always gear: Heavy Duty, now and then Legendary.
    if (random(rng) < gearChance || (m.boss && i === 0)) {
      const bonus = (m.boss ? 1.5 : m.champion ? 0.3 : 0) + overtime;
      const rarity = m.boss && i === 0 ? (random(rng) < 0.12 * (1 + d.itemFind / 100) ? 'legendary' : 'heavyDuty') : rollRarity(rng, d.itemFind, bonus);
      addDrop(world, m.x, m.y, { item: makeGear(rng, c, level, rarity) });
    }
  }
}
