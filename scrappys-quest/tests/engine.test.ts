import { readFileSync } from 'node:fs';

import { describe, expect, test } from 'vitest';

import { xpToNext } from '../src/content/classes';
import { GEAR_BY_ID } from '../src/content/items';
import { markFor, titleFor } from '../src/content/npcs';
import { BEACON_ZONES, ZONES } from '../src/content/zones';
import { canLearn, compareGear, derive, gainXp, learn, newCharacter } from '../src/engine/character';
import { acceptQuest, completeQuest, damageMonster, hero, spawnMonster } from '../src/engine/combat';
import { findPath, reachable } from '../src/engine/grid';
import { addItem, equipFromInventory, sortBelt } from '../src/engine/inventory';
import { makeConsumable, makeGear } from '../src/engine/items';
import { TILE, type Command, type NpcRole, type World } from '../src/engine/types';
import { createWorld, enterZone, saveRun, step, useRadio } from '../src/engine/world';
import { generateZone } from '../src/engine/zonegen';
import { loadCharacters } from '../src/save';

const DT = 1 / 60;

function run(world: World, seconds: number, cmd: (t: number) => Command = () => ({})) {
  for (let t = 0; t < seconds; t += DT) {
    step(world, cmd(t), DT);
    world.events = [];
  }
}

function fieldWorld(classId: 'valet' | 'tech' = 'tech'): World {
  const world = createWorld(newCharacter(classId, 'Test'), 42);
  enterZone(world, 'maple', 'start');
  // Clear the zone so tests control every monster.
  world.actors = world.actors.filter((a) => a.kind === 'hero');
  return world;
}

describe('zones', () => {
  test('every zone is connected: spawn reaches every exit, the beacon and the boss', () => {
    for (const def of ZONES) {
      // 13 and 155 once walled the tunnels' exit off behind a prop.
      for (const seed of [1, 7, 13, 99, 155]) {
        const { zone, spawns } = generateZone(def.id, seed, 0);
        const mask = reachable(zone, zone.spawn.x, zone.spawn.y);
        const reach = (x: number, y: number) => {
          const p = findPath(zone, zone.spawn.x, zone.spawn.y, x, y, 20000);
          const last = p[p.length - 1];
          return !!last && Math.hypot(last.x - x, last.y - y) < TILE * 2;
        };
        for (const exit of zone.exits) expect(reach(exit.x, exit.y)).toBe(true);
        if (zone.waypoint) expect(reach(zone.waypoint.x, zone.waypoint.y)).toBe(true);
        const boss = spawns.find((s) => s.boss);
        if (def.boss) {
          expect(boss).toBeDefined();
          expect(mask[Math.floor((boss?.y ?? 0) / TILE) * zone.width + Math.floor((boss?.x ?? 0) / TILE)]).toBe(1);
        }
        if (def.layout !== 'town') expect(spawns.filter((s) => !s.boss).length).toBeGreaterThan(def.packs);
        // Every monster starts somewhere the hero can walk to.
        for (const s of spawns) expect(mask[Math.floor(s.y / TILE) * zone.width + Math.floor(s.x / TILE)]).toBe(1);
      }
    }
  });

  test('layouts are random per run but repeat for the same seed', () => {
    const a = generateZone('maple', 1, 0).zone;
    const b = generateZone('maple', 1, 0).zone;
    const c = generateZone('maple', 2, 0).zone;
    expect([...a.grid]).toEqual([...b.grid]);
    expect([...a.grid]).not.toEqual([...c.grid]);
  });
});

describe('combat and leveling', () => {
  test('clicking a monster walks over, swings, cleans it up, and pays XP', () => {
    const world = fieldWorld('tech');
    const h = hero(world);
    const grunt = spawnMonster(world, 'bagGrunt', h.x + 300, h.y, 1);
    grunt.ai = undefined;
    run(world, 6, () => ({ targetId: grunt.id }));
    expect(grunt.state).toBe('dead');
    expect(world.character.xp).toBeGreaterThan(0);
  });

  test('monsters fight back, and dying sends you to HQ minus 10% acorns', () => {
    const world = fieldWorld('valet');
    world.character.acorns = 200;
    const h = hero(world);
    for (let i = 0; i < 6; i++) spawnMonster(world, 'boxBrute', h.x + 60 + i * 10, h.y + (i % 2) * 30, 8);
    run(world, 30);
    expect(world.stats.deaths).toBeGreaterThan(0);
    run(world, 4);
    expect(world.zone.id).toBe('town');
    expect(world.character.acorns).toBe(180);
    expect(hero(world).hp).toBe(hero(world).maxHp);
  });

  test('hitting one monster from afar brings its whole pack', () => {
    const world = fieldWorld();
    const h = hero(world);
    const grunt = spawnMonster(world, 'bagGrunt', h.x + 700, h.y, 1);
    const packmate = spawnMonster(world, 'bagGrunt', h.x + 760, h.y, 1);
    grunt.hp = grunt.maxHp = packmate.hp = packmate.maxHp = 9999;
    const before = packmate.x;
    damageMonster(world, h, grunt, 1);
    run(world, 2);
    expect(packmate.x).toBeLessThan(before - 200);
  });

  test('levels give stat and skill points; skills unlock by level and need the one above', () => {
    const c = newCharacter('valet', 'Test');
    expect(gainXp(c, xpToNext(1) + xpToNext(2) + xpToNext(3) + xpToNext(4) + xpToNext(5))).toBe(5);
    expect(c.level).toBe(6);
    expect(c.statPoints).toBe(15);
    expect(c.skillPoints).toBe(6);
    expect(canLearn(c, 'rollingTote')).toBe('level');
    expect(canLearn(c, 'cardboardBreakdown')).toBe('prereq');
    expect(learn(c, 'bagToss')).toBe(true);
    expect(learn(c, 'cardboardBreakdown')).toBe(true);
    expect(c.hotbar.slice(0, 2)).toEqual(['bagToss', 'cardboardBreakdown']);
  });

  test('a skill costs Hustle and a ranged skill hits from afar', () => {
    const world = fieldWorld('valet');
    learn(world.character, 'bagToss');
    const h = hero(world);
    const grunt = spawnMonster(world, 'bagGrunt', h.x + 400, h.y, 1);
    grunt.ai = undefined;
    const before = world.hustle;
    step(world, { cast: { skill: 'bagToss', x: grunt.x, y: grunt.y } }, DT);
    run(world, 1.2);
    expect(world.hustle).toBeLessThan(before);
    expect(grunt.hp).toBeLessThan(grunt.maxHp);
  });

  test('Cart Crew: Tune-Up and Full Fleet grow the carts, Beep Beep! sends them, Zero Incidents shields them', () => {
    const world = fieldWorld('valet');
    const c = world.character;
    c.level = 24;
    c.skillPoints = 20;
    for (const id of ['valetCart', 'tuneUp', 'beepBeep', 'fullFleet', 'zeroIncidents']) learn(c, id);
    const h = hero(world);
    const carts = () => world.actors.filter((a) => a.ownerId === h.id && a.state !== 'dead');
    // One cart from Valet Cart at rank 1, one more from Full Fleet.
    for (let i = 0; i < 3; i++) {
      step(world, { cast: { skill: 'valetCart', x: h.x + 80, y: h.y } }, DT);
      run(world, 1.2);
    }
    expect(carts()).toHaveLength(2);
    expect(carts()[0]?.maxHp).toBe(Math.round(56 * 1.1));
    // A grunt off to the side: Beep Beep! sends both carts at it.
    const grunt = spawnMonster(world, 'bagGrunt', h.x + 600, h.y + 200, 1);
    grunt.ai = undefined;
    grunt.maxHp = grunt.hp = 10_000;
    world.hustle = derive(c).maxHustle;
    step(world, { cast: { skill: 'beepBeep', x: grunt.x, y: grunt.y, targetId: grunt.id } }, DT);
    run(world, 2.5);
    expect(carts().every((cart) => Math.hypot(cart.x - grunt.x, cart.y - grunt.y) < 160)).toBe(true);
    expect(grunt.hp).toBeLessThan(grunt.maxHp);
    // Zero Incidents at rank 1: carts take 14% less.
    const cart = carts()[0];
    if (!cart) throw new Error('no cart');
    const hpBefore = cart.hp;
    damageMonster(world, null, cart, 50);
    expect(hpBefore - cart.hp).toBe(43);
  });
});

describe('loot and gear', () => {
  test('rarity sets how many bonuses gear rolls; legendaries are fixed', () => {
    const c = newCharacter('tech', 'Test');
    const rng = { state: 5 };
    for (let i = 0; i < 40; i++) {
      expect(makeGear(rng, c, 10, 'basic').affixes).toHaveLength(0);
      const up = makeGear(rng, c, 10, 'upgraded').affixes.length;
      expect(up).toBeGreaterThanOrEqual(1);
      expect(up).toBeLessThanOrEqual(2);
      const hd = makeGear(rng, c, 10, 'heavyDuty').affixes.length;
      expect(hd).toBeGreaterThanOrEqual(3);
      expect(hd).toBeLessThanOrEqual(5);
    }
    const leg = makeGear(rng, c, 20, 'legendary', 'steelToeBoots');
    expect(leg.name).toBe('Old Reliable');
  });

  test('wearing gear changes your stats, and level requirements apply', () => {
    const c = newCharacter('tech', 'Test');
    const before = derive(c);
    const shovel = makeGear({ state: 1 }, c, 9, 'basic', 'snowShovel');
    addItem(c, shovel);
    const index = c.inventory.indexOf(shovel);
    expect(equipFromInventory(c, index)).toBe(false);
    c.level = 9;
    expect(equipFromInventory(c, index)).toBe(true);
    expect(c.equipment.weapon?.base).toBe('snowShovel');
    expect(derive(c).maxDamage).toBeGreaterThan(before.maxDamage);
    expect(c.inventory[index]?.base).toBe('trashGrabber');
    expect(GEAR_BY_ID.snowShovel?.slot).toBe('weapon');
  });

  test('comparing gear shows what changes on the whole character, better and worse', () => {
    const c = newCharacter('tech', 'Test');
    c.level = 12;
    const rng = { state: 3 };
    // Steel-toe boots: more Protection than the starting canvas shoes, but slower (they lose
    // canvas's +8% walking speed and add -5%).
    const boots = makeGear(rng, c, 12, 'basic', 'steelToeBoots');
    const rows = Object.fromEntries(compareGear(c, boots).map((r) => [r.label, r]));
    expect(rows.Protection?.sign).toBe(1);
    expect(rows['Walking speed']?.sign).toBe(-1);
    expect(Number(rows['Walking speed']?.after)).toBeLessThan(Number(rows['Walking speed']?.before));
    // A Muscle bonus shows up as Muscle and as tool damage, since Muscle scales the hit.
    const vest = makeGear(rng, c, 12, 'basic', 'meshVest');
    vest.affixes = [{ stat: 'muscle', value: 10 }];
    const labels = compareGear(c, vest).map((r) => r.label);
    expect(labels).toContain('Muscle');
    expect(labels).toContain('Tool damage');
    // Nothing to compare for what's already worn.
    expect(compareGear(c, c.equipment.feet as NonNullable<typeof c.equipment.feet>)).toEqual([]);
  });

  test('drinks and radios stack into their own belt slot, and only up to a full stack', () => {
    const c = newCharacter('valet', 'Test');
    c.belt = [null, null, null, null];
    expect(addItem(c, makeConsumable(c, 'sportsDrink', 3))).toBe(true);
    expect(addItem(c, makeConsumable(c, 'dispatchRadio', 2))).toBe(true);
    expect(c.belt.map((it) => it?.base ?? null)).toEqual([null, null, 'sportsDrink', 'dispatchRadio']);
    expect(addItem(c, makeConsumable(c, 'waterBottle', 14))).toBe(true);
    const extra = makeConsumable(c, 'waterBottle', 3);
    expect(addItem(c, extra)).toBe(false);
    expect(c.belt[0]?.count).toBe(15);
    expect(extra.count).toBe(2);
    expect(c.inventory.some((it) => it?.base === 'waterBottle')).toBe(false);
  });

  test('an old save with drinks anywhere sorts onto the fixed belt', () => {
    const c = newCharacter('tech', 'Test');
    c.belt = [makeConsumable(c, 'coffeeThermos', 2), makeConsumable(c, 'waterBottle', 4), makeConsumable(c, 'waterBottle', 3), null];
    c.inventory[5] = makeConsumable(c, 'dispatchRadio', 1);
    c.inventory[6] = makeConsumable(c, 'sportsDrink', 2);
    sortBelt(c);
    expect(c.belt.map((it) => [it?.base, it?.count])).toEqual([['waterBottle', 7], ['coffeeThermos', 2], ['sportsDrink', 2], ['dispatchRadio', 1]]);
    expect(c.inventory.filter(Boolean)).toHaveLength(0);
  });

  test('a dispatch radio rides to HQ and the ride brings you back to the same spot', () => {
    const world = fieldWorld('tech');
    const h = hero(world);
    h.x += 200;
    const spot = { x: h.x, y: h.y };
    useRadio(world);
    expect(world.zone.id).toBe('town');
    run(world, 8, () => ({ usePortal: true }));
    expect(world.zone.id).toBe('maple');
    expect(Math.hypot(hero(world).x - spot.x, hero(world).y - spot.y)).toBeLessThan(5);
  });

  test("cleaning up a zone's boss finishes its job and pays a skill point", () => {
    const world = fieldWorld('tech');
    const h = hero(world);
    const boss = spawnMonster(world, 'overflow', h.x + 120, h.y, 3, { boss: true });
    boss.hp = 1;
    boss.ai = undefined;
    const points = world.character.skillPoints;
    run(world, 3, () => ({ targetId: boss.id }));
    expect(world.character.quests.q1).toBe('done');
    expect(world.character.quests.q2).toBe('offered');
    expect(world.character.skillPoints).toBeGreaterThanOrEqual(points + 1);
    expect(world.drops.some((d) => d.item && d.item.rarity !== 'basic')).toBe(true);
  });
});

describe('headquarters', () => {
  test('clicking a townsperson walks over and starts a conversation; clicking the lockers opens them', () => {
    const world = createWorld(newCharacter('valet', 'Test'), 42);
    const roles = world.actors.filter((a) => a.kind === 'npc').map((a) => a.npcRole);
    expect(roles.sort()).toEqual(['dm', 'fleet', 'kitchen', 'rm', 'sdm']);
    const rm = world.actors.find((a) => a.npcRole === 'rm');
    const talks: string[] = [];
    let lockers = false;
    const listen = (seconds: number, cmd: Command) => {
      step(world, cmd, DT);
      for (let t = 0; t < seconds; t += DT) {
        for (const e of world.events) {
          if (e.kind === 'talk') talks.push(e.role);
          if (e.kind === 'stashMenu') lockers = true;
        }
        world.events = [];
        step(world, {}, DT);
      }
    };
    listen(10, { targetId: rm?.id });
    expect(talks).toEqual(['rm']);
    listen(10, { useStash: true });
    expect(lockers).toBe(true);
  });

  test('jobs are offered, then accepted; marks show who has one or a thank-you waiting', () => {
    const world = fieldWorld('tech');
    const c = world.character;
    expect(markFor('sdm', c)).toBe('!');
    expect(markFor('rm', c)).toBeNull();
    expect(markFor('dm', c)).toBe('!');
    // Accepting takes the job off the table; a job can only be accepted once it's offered.
    expect(acceptQuest(c, 'q1')).toBe(true);
    expect(c.quests.q1).toBe('active');
    expect(acceptQuest(c, 'q2')).toBe(false);
    expect(markFor('sdm', c)).toBeNull();
    completeQuest(world, 'q1');
    expect(markFor('sdm', c)).toBe('?');
    c.heard.push('q1:done');
    expect(markFor('sdm', c)).toBe('!');
    expect(c.quests.q2).toBe('offered');
    // Cleaning up a boss finishes its job even if it was never accepted.
    completeQuest(world, 'q2');
    expect(c.quests.q2).toBe('done');
    expect(c.quests.q3).toBe('offered');
    expect(markFor('rm', c)).toBe('!');
  });

  test('the manager who is not yours is an RM to you', () => {
    expect(['sdm', 'rm', 'dm'].map((r) => titleFor(r as NpcRole, 'valet'))).toEqual(['RM', 'RM', 'DM']);
    expect(['sdm', 'rm', 'dm'].map((r) => titleFor(r as NpcRole, 'tech'))).toEqual(['SDM', 'RM', 'RM']);
  });

  test('the Route Audit side job pays out when the last beacon is lit, without touching the main jobs', () => {
    const world = fieldWorld('tech');
    const c = world.character;
    c.waypoints = BEACON_ZONES.filter((id) => id !== 'maple');
    const points = c.skillPoints;
    run(world, 12, () => ({ moveTo: world.zone.waypoint }));
    expect(c.quests.q6).toBe('done');
    expect(c.skillPoints).toBe(points + 1);
    expect(c.quests.q1).toBe('offered');
    expect(c.quests.q2).toBeUndefined();
  });
});

describe('saves', () => {
  // The game is live: every save written by an earlier release must still load and play.
  // Add a fixture here whenever the save format changes, and never edit an old one.
  for (const file of ['save-2026-10-29.json']) {
    test(`a save from ${file.slice(5, -5)} still loads and plays`, async () => {
      const raw = readFileSync(new URL(`./fixtures/${file}`, import.meta.url), 'utf8');
      globalThis.localStorage = { getItem: () => raw, setItem: () => {} } as unknown as Storage;
      const [c] = loadCharacters();
      if (!c) throw new Error('no character');
      const world = createWorld(c, 1);
      // Same map as before, with the same monsters still standing.
      expect(world.runSeed).toBe(c.run?.seed as number);
      enterZone(world, 'maple', 'waypoint');
      const standing = world.actors.filter((a) => a.kind === 'monster' && a.state !== 'dead').length;
      const saved = Uint8Array.from(atob(c.run?.zones.maple?.alive ?? ''), (ch) => ch.charCodeAt(0)).reduce((n, byte) => n + byte.toString(2).replaceAll('0', '').length, 0);
      expect(standing).toBe(saved);
      // Skills, gear and the belt still work.
      expect(derive(c).maxPep).toBeGreaterThan(0);
      const h = hero(world);
      const before = world.hustle;
      step(world, { cast: { skill: 'bagToss', x: h.x + 300, y: h.y } }, DT);
      run(world, 1);
      expect(world.hustle).toBeLessThan(before);
      expect(c.belt.map((it) => it?.base ?? null)).toEqual(['waterBottle', 'coffeeThermos', null, 'dispatchRadio']);
    });
  }

  test("the Valet's retired skills give their points back and passives leave the hotbar", () => {
    const c = newCharacter('valet', 'Old');
    c.skills = { bagToss: 3, wetFloorSign: 2, shortcut: 1, zeroIncidents: 1 };
    c.hotbar = ['bagToss', 'wetFloorSign', 'zeroIncidents', null];
    c.skillPoints = 0;
    globalThis.localStorage = { getItem: () => JSON.stringify([c]), setItem: () => {} } as unknown as Storage;
    const [loaded] = loadCharacters();
    expect(loaded?.skills).toEqual({ bagToss: 3, zeroIncidents: 1 });
    expect(loaded?.skillPoints).toBe(3);
    expect(loaded?.hotbar).toEqual(['bagToss', null, null, null]);
  });

  test('a new session brings back the same maps, with cleared trash, seen ground and beaten bosses kept', () => {
    const c = newCharacter('tech', 'Test');
    const first = createWorld(c, 42);
    enterZone(first, 'maple', 'start');
    const monsters = first.actors.filter((a) => a.kind === 'monster');
    const cleared = monsters.slice(0, 5).map((m) => m.spawnIndex);
    for (const m of monsters.slice(0, 5)) m.state = 'dead';
    first.zone.explored.fill(1, 0, 300);
    first.zone.bossDefeated = true;
    enterZone(first, 'town', 'start');
    c.run = JSON.parse(JSON.stringify(saveRun(first)));

    const next = createWorld(c, 7);
    enterZone(next, 'maple', 'start');
    expect(next.zone.props).toEqual(first.zones.maple?.props as never);
    const left = next.actors.filter((a) => a.kind === 'monster').map((a) => a.spawnIndex);
    expect(left).toHaveLength(monsters.length - 5);
    for (const i of cleared) expect(left).not.toContain(i);
    expect([...next.zone.explored]).toEqual([...(first.zones.maple?.explored ?? [])]);
    expect(next.zone.bossDefeated).toBe(true);

    // A different difficulty is a new run with new maps.
    c.difficulty = 'overtime';
    expect(createWorld(c, 7).runSeed).toBe(7);
  });
});

describe('things the balance bot caught', () => {
  test('a boss calls for backup at most three times', () => {
    const world = fieldWorld('tech');
    const h = hero(world);
    const boss = spawnMonster(world, 'overflow', h.x + 200, h.y, 3, { boss: true });
    if (boss.ai) boss.ai.aggro = true;
    let calls = 0;
    for (let t = 0; t < 60; t += DT) {
      h.hp = h.maxHp;
      boss.hp = Math.max(1, boss.hp - boss.maxHp * 0.004);
      step(world, {}, DT);
      calls += world.events.filter((e) => e.kind === 'say' && e.text.includes('backup')).length;
      world.events = [];
    }
    expect(calls).toBeGreaterThan(0);
    expect(calls).toBeLessThanOrEqual(3);
  });

  test('the hero gives up on trash it can never reach instead of walking in place', () => {
    const world = fieldWorld('tech');
    const h = hero(world);
    const z = world.zone;
    // Wall the target into a pocket of its own.
    const cx = Math.floor(h.x / TILE) + 6;
    const cy = Math.floor(h.y / TILE);
    for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) z.grid[y * z.width + x] = Math.abs(x - cx) === 2 || Math.abs(y - cy) === 2 ? 1 : 0;
    const grunt = spawnMonster(world, 'bagGrunt', (cx + 0.5) * TILE, (cy + 0.5) * TILE, 1);
    grunt.ai = undefined;
    step(world, { targetId: grunt.id }, DT);
    run(world, 6);
    expect(world.intent).toBeNull();
    // Holding the mouse on it repeats the order every frame; the hero still notices it's stuck.
    let gaveUp = false;
    for (let t = 0; t < 6; t += DT) {
      step(world, { targetId: grunt.id }, DT);
      if (world.intent === null) gaveUp = true;
    }
    expect(gaveUp).toBe(true);
  });

  test('loot never lands inside a wall or a prop', () => {
    const world = fieldWorld('tech');
    const h = hero(world);
    const z = world.zone;
    const cx = Math.floor(h.x / TILE);
    const cy = Math.floor(h.y / TILE);
    for (let y = cy - 3; y <= cy + 3; y++) for (let x = cx - 3; x <= cx + 3; x++) if (x !== cx || y !== cy) z.grid[y * z.width + x] = 1;
    const boss = spawnMonster(world, 'overflow', h.x, h.y, 3, { boss: true });
    boss.hp = 1;
    boss.ai = undefined;
    run(world, 2, () => ({ targetId: boss.id }));
    expect(world.drops.length).toBeGreaterThan(0);
    for (const d of world.drops) expect(z.grid[Math.floor(d.y / TILE) * z.width + Math.floor(d.x / TILE)]).toBe(0);
  });
});
