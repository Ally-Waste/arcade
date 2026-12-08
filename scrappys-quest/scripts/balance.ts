// Balance simulator: a bot plays the whole district headlessly with each class and reports
// level, deaths and time per zone. Run with `npm run quest:balance -- [runs]`.
//
// The bot plays like a steady first-timer: it spends points on a simple build, fights the
// nearest trash, drinks when low, wears better gear it finds, rides back to HQ to
// restock drinks, clears most of each zone, kills its boss and takes the exit onward.

import { GEAR_BY_ID } from '../src/content/items';
import { classSkills, skillDef } from '../src/content/skills';
import { ZONES, zoneDef } from '../src/content/zones';
import { derive, learn, skillRank, spendStat } from '../src/engine/character';
import { hero } from '../src/engine/combat';
import { castProblem } from '../src/engine/heroskills';
import { addItem, countOf, equipFromInventory, hasRoom } from '../src/engine/inventory';
import { makeConsumable } from '../src/engine/items';
import { lineOpen } from '../src/engine/grid';
import { dist } from '../src/engine/movement';
import { newCharacter } from '../src/engine/character';
import type { Actor, ClassId, Command, Item, World } from '../src/engine/types';
import { createWorld, drink, enterZone, step, useRadio } from '../src/engine/world';

const DT = 1 / 60;
const ROUTE = ['maple', 'bulk', 'tunnels1', 'tunnels2', 'pine', 'compactor'];

// Skill order per class: first is the main attack.
const BUILD: Record<ClassId, string[]> = {
  valet: ['bagToss', 'bagToss', 'valetCart', 'cardboardBreakdown', 'tuneUp', 'bagToss', 'cardboardBreakdown', 'strongArm', 'beepBeep', 'valetCart', 'rollingTote', 'fullFleet', 'fullRoute', 'zeroIncidents'],
  tech: ['heavyLift', 'toolboxTalk', 'heavyLift', 'sweep', 'dollyDash', 'sweep', 'stayHydrated', 'breakItDown', 'stayHydrated', 'binToss', 'allStop', 'breakItDown', 'strapDown', 'safetyRecord'],
};
const STATS: Record<ClassId, ('muscle' | 'grit' | 'smarts')[]> = { valet: ['smarts', 'grit', 'grit'], tech: ['muscle', 'grit', 'grit'] };

// FOCUS=<skill id> plays a build around that skill instead: it's learned as soon as it opens (with a point in
// each skill above it), takes every point after that, and is the bot's main attack. Without it the bot only
// ever leans on the first skill of its build, so this is how to try the others.
const FOCUS = process.env.FOCUS;

function spendPoints(world: World) {
  const c = world.character;
  let order = BUILD[c.classId];
  if (FOCUS && skillDef(FOCUS).classId === c.classId) {
    const focus = skillDef(FOCUS);
    const above = classSkills(c.classId).filter((s) => s.tree === focus.tree && s.tier < focus.tier && skillRank(c, s.id) === 0);
    order = [FOCUS, ...above.sort((x, y) => x.tier - y.tier).map((s) => s.id), ...order];
  }
  let guard = 0;
  while (c.skillPoints > 0 && guard++ < 50) {
    let learned = false;
    for (const id of order) {
      if (learn(c, id)) {
        learned = true;
        break;
      }
    }
    if (!learned) break;
  }
  let i = 0;
  while (c.statPoints > 0) spendStat(c, STATS[c.classId][i++ % 3] as 'muscle');
  // Hotbar: the build's actives in order.
  const actives = order.filter((id, idx) => order.indexOf(id) === idx && skillRank(c, id) > 0 && skillDef(id).kind !== 'passive');
  c.hotbar = [0, 1, 2, 3].map((k) => actives[k] ?? null);
}

function itemScore(world: World, item: Item | undefined): number {
  if (!item) return 0;
  const g = GEAR_BY_ID[item.base];
  if (!g) return 0;
  let s = (item.protection ?? 0) * 1.5;
  const caster = world.character.classId === 'valet';
  if (g.damage) s += ((g.damage[0] + g.damage[1]) / 2) * (g.speed ?? 1) * (caster ? 0.3 : 3);
  if (g.style === 'caster' && caster) s += 15 + g.level * 2;
  for (const a of item.affixes) s += a.value * (a.stat === 'allSkills' || a.stat === 'classSkills' ? 30 : a.stat.endsWith('Pct') ? 0.4 : 1);
  return s;
}

function manageGear(world: World) {
  const c = world.character;
  for (let i = 0; i < c.inventory.length; i++) {
    const item = c.inventory[i];
    if (!item) continue;
    const g = GEAR_BY_ID[item.base];
    if (!g) continue;
    if (c.level >= item.level && itemScore(world, item) > itemScore(world, c.equipment[g.slot])) equipFromInventory(c, i);
    else c.inventory[i] = null;
  }
}

function restock(world: World) {
  const c = world.character;
  for (const [base, want, price] of [
    ['waterBottle', 12, 12],
    ['coffeeThermos', world.character.classId === 'valet' ? 8 : 3, 12],
    ['dispatchRadio', 2, 25],
  ] as const) {
    while (countOf(c, base) < want && c.acorns >= price) {
      if (!addItem(c, makeConsumable(c, base, 1))) break;
      c.acorns -= price;
    }
  }
}

function beltIndex(world: World, base: string): number {
  return world.character.belt.findIndex((it) => it?.base === base);
}

function nearestEnemy(world: World, h: Actor, range: number): Actor | null {
  let best: Actor | null = null;
  let bestD = range;
  for (const a of world.actors) {
    if (a.kind !== 'monster' || a.ownerId !== undefined || a.state === 'dead') continue;
    const d = dist(a, h);
    if (!lineOpen(world.zone, h.x, h.y, a.x, a.y)) continue;
    if (d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return best;
}

const CLEAR = Number(process.env.CLEAR ?? 0.7);
// The most trash seen alive in each zone, to know how much has been cleared.
const zoneTotals = new Map<string, number>();
let clearTarget = -1;
let clearBest = Infinity;
let clearSince = 0;
const skipped = new Set<number>();

function botCommand(world: World, goalZone: string): Command {
  const h = hero(world);
  const c = world.character;
  const d = derive(c);
  if (h.state === 'dead') return {};
  if (h.hp < d.maxPep * 0.45) {
    const i = beltIndex(world, 'waterBottle') >= 0 ? beltIndex(world, 'waterBottle') : beltIndex(world, 'sportsDrink');
    if (i >= 0 && h.buffs.stun <= 0) drink(world, i);
  }
  if (world.hustle < d.maxHustle * 0.25) {
    const i = beltIndex(world, 'coffeeThermos');
    if (i >= 0) drink(world, i);
  }
  // Low on drinks deep in a zone: ride back.
  if (world.zone.id !== 'town' && countOf(c, 'waterBottle') + countOf(c, 'sportsDrink') === 0 && h.hp < d.maxPep * 0.5 && c.acorns > 60) {
    if (countOf(c, 'dispatchRadio') > 0) {
      useRadio(world);
      return {};
    }
  }
  if (world.zone.id === 'town') {
    restock(world);
    if (world.portal) return { usePortal: true };
    // Ride to the furthest beacon found along the way.
    const ride = ROUTE.slice(0, ROUTE.indexOf(goalZone) + 1).reverse().find((z) => c.waypoints.includes(z));
    if (ride) return { travel: ride };
    const exit = world.zone.exits.findIndex((e) => e.to === 'maple');
    return { useExit: exit };
  }
  // Pick up nearby loot first, sticking with the drop already headed for so two at the edge
  // of range don't make it dither in place.
  const intent = world.intent;
  const heading = intent?.kind === 'pickup' ? world.drops.find((dr) => dr.id === intent.dropId) : undefined;
  const fits = (dr: (typeof world.drops)[number]) => !dr.item || hasRoom(c, dr.item);
  const drop = (heading && fits(heading) ? heading : undefined) ?? world.drops.find((dr) => dist(dr, h) < 300 && fits(dr));
  if (drop) return { pickupId: drop.id };
  // Stick with the trash already being chased, so two equally close packs don't make it dither.
  const chasing = world.intent?.kind === 'attack' ? world.actors.find((a) => a.id === (world.intent as { targetId: number }).targetId && a.state !== 'dead' && dist(a, h) < 900) : undefined;
  const enemy = chasing ?? nearestEnemy(world, h, 700);
  const main = c.hotbar[0];
  if (enemy) {
    // A few situational skills.
    const crowd = world.actors.filter((a) => a.kind === 'monster' && a.ownerId === undefined && a.state !== 'dead' && dist(a, h) < 260).length;
    for (const s of c.hotbar) {
      if (!s) continue;
      const kind = skillDef(s).kind;
      if (castProblem(world, s)) continue;
      if ((kind === 'buff' && h.buffs.protectionUp <= 0) || (kind === 'summon' && !world.actors.some((a) => a.ownerId === h.id && a.state !== 'dead')) || ((kind === 'nova' || kind === 'shout') && crowd >= 3)) {
        return { cast: { skill: s, x: enemy.x, y: enemy.y, targetId: enemy.id } };
      }
    }
    if (main && !castProblem(world, main) && skillDef(main).kind !== 'buff') return { cast: { skill: main, x: enemy.x, y: enemy.y, targetId: enemy.id } };
    return { targetId: enemy.id };
  }
  // Nothing close: clear most of the zone the way a player would (CLEAR=0..1, default 0.7),
  // then head for the boss, then the exit.
  const def = zoneDef(world.zone.id);
  const alive = world.actors.filter((a) => a.kind === 'monster' && a.ownerId === undefined && !a.boss && a.state !== 'dead');
  const seen = Math.max(zoneTotals.get(world.zone.id) ?? 0, alive.length);
  zoneTotals.set(world.zone.id, seen);
  if (alive.length > seen * (1 - CLEAR)) {
    // Stick with one target until it's gone, so two equally far packs don't make it dither,
    // but skip one it hasn't got closer to in 8 seconds.
    const open = alive.filter((a) => !skipped.has(a.id));
    if (open.length > 0) {
      const next = open.find((a) => a.id === clearTarget) ?? open.reduce((best, a) => (dist(a, h) < dist(best, h) ? a : best));
      if (next.id !== clearTarget) {
        clearTarget = next.id;
        clearBest = Infinity;
      }
      if (dist(next, h) < clearBest - 20) {
        clearBest = dist(next, h);
        clearSince = world.time;
      } else if (world.time - clearSince > 8) skipped.add(next.id);
      return { moveTo: { x: next.x, y: next.y } };
    }
  }
  const target = world.actors.find((a) => a.boss && a.state !== 'dead');
  if (target && !world.zone.bossDefeated) return { moveTo: { x: target.x, y: target.y } };
  const exitIndex = world.zone.exits.findIndex((e) => e.to === def.next);
  if (exitIndex >= 0) return { useExit: exitIndex };
  return {};
}

interface Result {
  classId: ClassId;
  reached: string;
  finished: boolean;
  levels: Record<string, number>;
  deaths: Record<string, number>;
  minutes: Record<string, number>;
  totalMinutes: number;
  legendaries: number;
}

function play(classId: ClassId, seed: number): Result {
  zoneTotals.clear();
  clearTarget = -1;
  skipped.clear();
  const c = newCharacter(classId, 'Bot');
  const world = createWorld(c, seed);
  const res: Result = { classId, reached: 'town', finished: false, levels: {}, deaths: {}, minutes: {}, totalMinutes: 0, legendaries: 0 };
  let zoneStart = 0;
  let deathsAt = 0;
  let frame = 0;
  const LIMIT = Number(process.env.LIMIT ?? 240) * 60;
  let goal = 0;
  enterZone(world, 'maple', 'start');
  while (world.time < LIMIT) {
    const goalZone = ROUTE[goal] as string;
    if (frame % 30 === 0) {
      spendPoints(world);
      manageGear(world);
    }
    const before = world.zone.id;
    if (process.env.DEBUG && (frame % (60 * 30) === 0 || (process.env.FINE && world.time > Number(process.env.FINE) && world.time < Number(process.env.FINE) + 1.2 && frame % 6 === 0))) {
      const h = hero(world);
      console.log(`t=${Math.round(world.time)}s zone=${world.zone.id} goal=${goalZone} lvl=${c.level} hp=${Math.round(h.hp)}/${h.maxHp} pos=${Math.round(h.x)},${Math.round(h.y)} state=${h.state} intent=${world.intent?.kind ?? '-'} kills=${world.stats.kills} deaths=${world.stats.deaths} boss=${world.zone.bossDefeated} acorns=${c.acorns} water=${countOf(c, 'waterBottle')} stun=${h.buffs.stun.toFixed(1)} slow=${h.buffs.slow.toFixed(1)} chill=${h.buffs.chill.toFixed(1)} action=${h.action?.skill ?? '-'} stuck=${world.stuck.toFixed(1)} near=${world.actors.filter((a) => a.kind === 'monster' && Math.hypot(a.x - h.x, a.y - h.y) < 200).map((a) => a.defId + ':' + a.state).join(',')}`);
      const it = world.intent;
      if (it?.kind === 'attack') {
        const t = world.actors.find((x) => x.id === it.targetId);
        if (t) console.log(`   target ${t.defId} at ${Math.round(t.x)},${Math.round(t.y)} state=${t.state} skill=${it.skill} los=${lineOpen(world.zone, h.x, h.y, t.x, t.y, h.radius)} path=${JSON.stringify(h.path.slice(0, 2).map((p) => [Math.round(p.x), Math.round(p.y)]))} hustle=${Math.round(world.hustle)}`);
      }
    }
    const botCmd = botCommand(world, goalZone);
    if (process.env.FINE && world.time > Number(process.env.FINE) && world.time < Number(process.env.FINE) + 0.05) console.log('CMD', JSON.stringify(botCmd), 'intent', JSON.stringify(world.intent), 'exits', JSON.stringify(world.zone.exits), 'hero', hero(world).x, hero(world).y, 'queued', JSON.stringify(world.queued), 'zone', world.zone.id);
    step(world, botCmd, DT);
    for (const e of world.events) if (e.kind === 'drop' && e.rarity === 'legendary') res.legendaries++;
    (globalThis as { __hook?: (w: World) => void }).__hook?.(world);
    world.events = [];
    frame++;
    if (world.zone.id !== before && world.zone.id !== 'town' && world.zone.id !== goalZone) {
      // Wandered somewhere unexpected (an earlier zone): head back.
      if (ROUTE.indexOf(world.zone.id) > goal) goal = ROUTE.indexOf(world.zone.id);
    }
    if (world.zone.id === goalZone && world.zone.bossDefeated !== undefined) {
      const boss = zoneDef(goalZone).boss;
      const done = boss ? world.zone.bossDefeated : world.zone.id !== before && false;
      // Zones without a boss count as done once you leave forward.
      if (done || (!boss && world.character.waypoints.includes(goalZone) && hero(world).x > world.zone.width * 64 * 0.7)) {
        res.levels[goalZone] = world.character.level;
        res.deaths[goalZone] = world.stats.deaths - deathsAt;
        res.minutes[goalZone] = Math.round(((world.time - zoneStart) / 60) * 10) / 10;
        res.reached = goalZone;
        deathsAt = world.stats.deaths;
        zoneStart = world.time;
        goal++;
        if (goal >= ROUTE.length) {
          res.finished = true;
          break;
        }
      }
    }
    // The tunnels' first level has no boss: once its exit is close, move on.
    if (goalZone === 'tunnels1' && world.zone.id === 'tunnels2') {
      res.levels.tunnels1 = world.character.level;
      res.deaths.tunnels1 = world.stats.deaths - deathsAt;
      res.minutes.tunnels1 = Math.round(((world.time - zoneStart) / 60) * 10) / 10;
      deathsAt = world.stats.deaths;
      zoneStart = world.time;
      goal++;
    }
  }
  res.totalMinutes = Math.round(world.time / 6) / 10;
  return res;
}

const runs = Number(process.argv[2] ?? 3);
const classes = (process.env.CLASS ? [process.env.CLASS] : ['valet', 'tech']) as ClassId[];
console.log(`\n${runs} runs per class\n`);
for (const classId of classes) {
  const results = Array.from({ length: runs }, (_, i) => play(classId, Number(process.env.SEED ?? 1000) + i * 77));
  console.log(`${classId}: finished ${results.filter((r) => r.finished).length}/${runs}, avg ${Math.round(results.reduce((s, r) => s + r.totalMinutes, 0) / runs)} min, legendaries seen ${results.reduce((s, r) => s + r.legendaries, 0)}`);
  for (const zone of ROUTE) {
    const got = results.filter((r) => r.levels[zone] !== undefined);
    if (!got.length) {
      console.log(`  ${zone.padEnd(10)} not reached`);
      continue;
    }
    const avg = (f: (r: Result) => number) => (got.reduce((s, r) => s + f(r), 0) / got.length).toFixed(1);
    console.log(`  ${zone.padEnd(10)} reached ${got.length}/${runs}  level ${avg((r) => r.levels[zone] ?? 0)}  deaths ${avg((r) => r.deaths[zone] ?? 0)}  minutes ${avg((r) => r.minutes[zone] ?? 0)}  (zone level ${ZONES.find((z) => z.id === zone)?.levels.join('-')})`);
  }
}
