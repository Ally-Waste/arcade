import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../route-rush/index.html', import.meta.url), 'utf8');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(html.match(/<script id="sim">([\s\S]*?)<\/script>/)[1], ctx);
const { RR } = ctx;

function runUntil(g, done, maxTicks = 600) {
  for (let i = 0; i < maxTicks && !done(); i++) RR.step(g);
  assert.ok(done(), 'condition never reached');
}

test('bins score only once dumped at the compactor, and a full cart leaves the next bin on the doorstep', () => {
  const map = RR.mapFromAscii(['C.......']);
  const g = RR.createGame(1, { map, bins: [[1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [7, 0]] });

  RR.input(g, 1);
  runUntil(g, () => g.cart.x === 7);
  assert.equal(g.cargo.length, 6);
  assert.equal(g.score, 0);
  assert.equal(g.bins.map(b => `${b.x},${b.y}`).join(" "), "7,0");

  RR.input(g, 3);
  runUntil(g, () => g.cart.x === 0 && !g.cart.moving);
  assert.equal(g.cargo.length, 0);
  assert.equal(g.binsDumped, 6);
  assert.ok(g.score >= 60, `score ${g.score}`);
  assert.equal(g.bins.map(b => `${b.x},${b.y}`).join(" "), "7,0");
});

test('driving over a boost pad gets the cart down the street faster', () => {
  const ticksToEnd = rows => {
    const g = RR.createGame(1, { map: RR.mapFromAscii(rows), bins: [] });
    RR.input(g, 1);
    runUntil(g, () => g.cart.x === rows[0].length - 1);
    return g.tick;
  };
  const plain = ticksToEnd(['C.............']);
  const boosted = ticksToEnd(['CB............']);
  assert.equal(plain, 130);
  assert.ok(boosted <= 100, `boosted run took ${boosted} ticks`);
});

test('bumping into a resident on the sidewalk counts as a hit; passing one on the next street does not', () => {
  const rows = ['C......', '#......'];
  const run = residentRow => {
    const g = RR.createGame(1, { map: RR.mapFromAscii(rows), bins: [], residents: [[4, residentRow, 3, 3]] });
    RR.input(g, 1);
    runUntil(g, () => g.cart.x === 6);
    return g.residentHits;
  };
  assert.equal(run(0), 1, 'resident in the cart\'s path');
  assert.equal(run(1), 0);
});

test('in Endless, dumped bins buy clock and missed bins cost it; in Demo the clock ignores both', () => {
  const clockAfter = (mode, bins, ticks, play) => {
    const g = RR.createGame(1, { map: RR.mapFromAscii(['C.......']), bins, mode });
    play(g);
    for (let i = 0; i < ticks && !g.over; i++) RR.step(g);
    return g.clock;
  };
  const dumpRun = g => { RR.input(g, 1); runUntil(g, () => g.cart.x === 7); RR.input(g, 3); runUntil(g, () => g.cart.x === 0 && !g.cart.moving); };
  const idle = g => RR.input(g, 3);
  const pickedUp = [[1, 0], [2, 0], [3, 0]];

  assert.ok(clockAfter('endless', pickedUp, 0, dumpRun) > clockAfter('endless', [], 0, dumpRun));
  assert.equal(clockAfter('demo', pickedUp, 0, dumpRun), clockAfter('demo', [], 0, dumpRun));

  assert.ok(clockAfter('endless', [[5, 0]], 1300, idle) < clockAfter('endless', [], 1300, idle));
  assert.equal(clockAfter('demo', [[5, 0]], 1300, idle), clockAfter('demo', [], 1300, idle));
});

test('a resident hit costs 50 points in both modes but never takes the score below zero', () => {
  const after = (score, mode) => {
    const g = RR.createGame(1, { map: RR.mapFromAscii(['C........']), bins: [], residents: [[5, 0, 3, 30]], mode });
    g.score = score;
    RR.input(g, 1);
    runUntil(g, () => g.residentHits === 1);
    return g.score;
  };
  for (const mode of ['demo', 'endless']) {
    assert.equal(after(80, mode), 30, mode);
    assert.equal(after(20, mode), 0, mode);
  }
});

test('bumping into a resident costs clock only in Endless', () => {
  const rows = ['C......', '#......'];
  const clock = (mode, residentRow) => {
    const g = RR.createGame(1, { map: RR.mapFromAscii(rows), bins: [], residents: [[4, residentRow, 3, 3]], mode });
    RR.input(g, 1);
    runUntil(g, () => g.cart.x === 6);
    return g.clock;
  };
  assert.ok(clock('endless', 0) < clock('endless', 1));
  assert.equal(clock('demo', 0), clock('demo', 1));
});

test('hitting a resident dumps the load in both modes, so those bags never score, and the cart rolls straight on', () => {
  const hit = mode => {
    const g = RR.createGame(1, { map: RR.mapFromAscii(['C.........']), bins: [[1, 0], [2, 0]], residents: [[6, 0, 3, 30]], mode });
    RR.input(g, 1);
    let before = g.clock;
    runUntil(g, () => { if (g.residentHits) return true; before = g.clock; return false; });
    const at = { cargo: g.cargo.length, score: g.score, clockLost: before - g.clock, x: g.cart.x, prog: g.cart.prog };
    RR.step(g);
    const rolling = g.cart.x !== at.x || g.cart.prog !== at.prog;
    RR.input(g, 3);
    runUntil(g, () => g.cart.x === 0);
    return { ...at, rolling, dumped: g.binsDumped };
  };
  for (const mode of ['endless', 'demo']) {
    const r = hit(mode);
    assert.equal(r.cargo, 0, mode);
    assert.equal(r.dumped, 0, mode);
    assert.equal(r.rolling, true, mode);
  }
  assert.equal(hit('endless').clockLost, 5 * 60 + 1);
});

test('no daily map has a vertical street running more than half the map without a side street', () => {
  const walk = (m, x, y) => x >= 0 && x < m.w && RR.isWalk(m, x, y);
  for (let d = new Date(Date.UTC(2026, 0, 1)); d < new Date(Date.UTC(2027, 0, 1)); d.setUTCDate(d.getUTCDate() + 1)) {
    const day = d.toISOString().slice(0, 10), m = RR.generateMap(RR.hashStr('route-rush:' + day));
    for (let x = 0; x < m.w; x++) {
      let last = -1;
      for (let y = 0; y < m.h; y++) {
        if (!walk(m, x, y)) { last = -1; continue; }
        if (!walk(m, x - 1, y) && !walk(m, x + 1, y)) continue;
        if (last >= 0) assert.ok(y - last <= m.h / 2, `${day}: column ${x} runs from row ${last} to row ${y} with no side street`);
        last = y;
      }
    }
  }
});

test('every daily map has a boost pad a short hop from the compactor', () => {
  for (let day = 1; day <= 60; day++) {
    const m = RR.generateMap(RR.hashStr(`route-rush:map-${day}`));
    const near = m.boostPads.some(p => Math.abs(p.x - m.compactor.x) + Math.abs(p.y - m.compactor.y) <= 3);
    assert.ok(near, `day ${day}: pads ${JSON.stringify(m.boostPads)}, compactor ${m.compactor.x},${m.compactor.y}`);
  }
});

test('braking stops the cart on the spot so it never reaches the resident ahead, and steering rolls on from there', () => {
  const play = brakeAt => {
    const g = RR.createGame(1, { map: RR.mapFromAscii(['C........']), bins: [], residents: [[5, 0, 3, 3]] });
    RR.input(g, 1);
    for (let i = 0; i < 4; i++) RR.step(g);
    if (brakeAt) RR.brake(g);
    const stoppedAt = RR.cartPos(g.cart, 0).x;
    for (let i = 0; i < 120; i++) RR.step(g);
    return { g, stoppedAt };
  };
  assert.equal(play(false).g.residentHits, 1);

  const { g, stoppedAt } = play(true);
  assert.equal(g.residentHits, 0);
  assert.equal(RR.cartPos(g.cart, 0).x, stoppedAt);
  assert.ok(stoppedAt > 0 && stoppedAt < 1);

  RR.input(g, 1);
  RR.step(g);
  const rolled = RR.cartPos(g.cart, 0).x;
  assert.ok(rolled > stoppedAt && rolled < 1, `rolled on to ${rolled}`);
});

test('residents step out at least a second of boosted driving away, and still step out', () => {
  let spawns = 0, closest = Infinity;
  for (let seed = 1; seed <= 60; seed++) {
    const g = RR.createGame(seed, { mode: 'endless', runSeed: seed * 7 });
    let n = seed;
    RR.input(g, 1);
    for (let i = 0; i < 3000 && !g.over; i++) {
      g.cart.boost = 180;
      if (i % 15 === 0 || (!g.cart.moving && i % 5 === 0)) { n = (n * 1103515245 + 12345) & 0x7fffffff; RR.input(g, (n >> 8) & 3); }
      for (const e of RR.step(g)) {
        if (e.type !== 'resident') continue;
        spawns++;
        closest = Math.min(closest, Math.abs(e.res.x - g.cart.x) + Math.abs(e.res.y - g.cart.y));
      }
    }
  }
  assert.ok(closest >= 9, `a resident appeared ${closest} tiles from a boosted cart`);
  assert.ok(spawns >= 600, `only ${spawns} residents spawned`);
});

test('catching the golden bag lets the cart hold ten for ten seconds, and the cart keeps its load when that ends', () => {
  const g = RR.createGame(1, { map: RR.mapFromAscii(['C................']), golden: [1, 0, 1], bins: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15].map(x => [x, 0]) });
  RR.input(g, 1);
  runUntil(g, () => g.cart.x === 16);
  assert.equal(g.golden, null);
  assert.equal(g.cargo.length, 10);
  assert.equal(g.bins.map(b => b.x).join(' '), '15');

  runUntil(g, () => g.tick > 11 * 60, 900);
  RR.input(g, 3);
  runUntil(g, () => g.cart.x === 14);
  assert.equal(g.cargo.length, 10, 'load kept when the ten seconds end');
  runUntil(g, () => g.cart.x === 0);
  assert.equal(g.binsDumped, 10);

  const holdsAfter = wait => {
    const r = RR.createGame(1, { map: RR.mapFromAscii(['C..........']), golden: [1, 0, 1], bins: [4, 5, 6, 7, 8, 9, 10].map(x => [x, 0]) });
    RR.input(r, 1);
    runUntil(r, () => r.golden === null);
    RR.brake(r);
    const caught = r.tick;
    runUntil(r, () => r.tick >= caught + wait * 60, 900);
    RR.input(r, 1);
    runUntil(r, () => r.cart.x === 10);
    return r.cargo.length;
  };
  assert.equal(holdsAfter(8.2), 7, 'still at ten just before ten seconds');
  assert.equal(holdsAfter(9.6), 6, 'back to normal just after');

  const over = RR.createGame(1, { map: RR.mapFromAscii(['C..........']), golden: [1, 0, 1], bins: [4, 5, 6, 7, 8, 9, 10].map(x => [x, 0]) });
  RR.input(over, 1);
  runUntil(over, () => over.cart.x === 10);
  assert.equal(over.cargo.length, 7);
  over.bins.push({ id: 99, x: 9, y: 0, d: -1, born: over.tick, life: 0, variant: 2 });
  runUntil(over, () => over.bigCart === 0, 700);
  RR.input(over, 3);
  runUntil(over, () => over.cart.x === 8);
  assert.equal(over.cargo.length, 7, 'a load between the two limits picks up nothing once the ten seconds end');
});

test('a golden bag roams the sidewalks for five seconds, away from the cart, then again later in the run', () => {
  let uncaught = 0;
  for (const mode of ['demo', 'endless']) for (let seed = 1; seed <= 30; seed++) {
    const g = RR.createGame(seed, { mode, runSeed: seed * 11 });
    g.clock = 1e6;
    RR.input(g, 1);
    RR.brake(g);
    const spawns = [], gone = [], tiles = new Set();
    let caught = false;
    for (let i = 0; i < 2800 && !g.over; i++) {
      const tick = g.tick;
      for (const e of RR.step(g)) {
        if (e.type === 'goldenSpawn') { spawns.push(tick); assert.ok(Math.abs(e.golden.x - g.cart.x) + Math.abs(e.golden.y - g.cart.y) >= 8, 'spawned next to the cart'); }
        if (e.type === 'goldenGone') gone.push(tick);
        if (e.type === 'golden') caught = true;
      }
      if (g.golden && spawns.length === 1) { assert.ok(RR.isWalk(g.map, g.golden.x, g.golden.y)); tiles.add(`${g.golden.x},${g.golden.y}`); }
    }
    if (caught) continue;
    uncaught++;
    assert.deepEqual(spawns, [900, 2700]);
    assert.equal(gone[0], 1200);
    assert.ok(tiles.size >= 8, `bag only covered ${tiles.size} tiles`);
  }
  assert.ok(uncaught >= 30, `only ${uncaught} runs left the bag alone`);
});

test('a replay of a recorded run meets the same golden bags and scores the same; another run seed gets different bags', () => {
  const play = (runSeed, inputs) => {
    const g = RR.createGame(5, { runSeed }), doors = [];
    let caught = 0, n = runSeed, i = 0;
    while (!g.over) {
      if (inputs) while (i < inputs.length && inputs[i][0] === g.tick) { const d = inputs[i++][1]; RR.input(g, d); }
      else if (g.tick % 8 === 0) {
        n = (n * 1103515245 + 12345) & 0x7fffffff;
        const b = g.golden, dx = b ? b.x - g.cart.x : 0, dy = b ? b.y - g.cart.y : 0;
        const toward = dx || dy ? (Math.abs(dx) > Math.abs(dy) === n % 4 > 0 ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0)) : (n >> 8) & 3;
        RR.input(g, RR.canGo(g.map, g.cart.x, g.cart.y, toward) ? toward : (n >> 8) & 3);
      }
      for (const e of RR.step(g)) {
        if (e.type === 'goldenSpawn') doors.push(`${e.golden.x},${e.golden.y}`);
        if (e.type === 'golden') caught++;
      }
    }
    return { doors: doors.join(' '), caught, score: g.score, inputs: g.inputs };
  };
  let caught = 0;
  const firsts = new Set();
  for (let runSeed = 1; runSeed <= 20; runSeed++) {
    const live = play(runSeed), again = play(runSeed, live.inputs);
    assert.deepEqual([again.doors, again.caught, again.score], [live.doors, live.caught, live.score]);
    caught += live.caught;
    firsts.add(live.doors.split(' ')[0]);
  }
  assert.ok(caught >= 5, `the driver only caught ${caught} bags`);
  assert.ok(firsts.size >= 5, `only ${firsts.size} different first doors across run seeds`);
});
