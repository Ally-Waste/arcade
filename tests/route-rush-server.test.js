import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../worker/index.js';
import { dayKey, replay, runSeedFor, signToken } from '../worker/route-rush.js';
import { RR } from '../route-rush/sim.js';

const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];

// In-memory SQLite with the real migration applied, so the worker's SQL runs as written.
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0002_route_rush_leaderboard.sql', import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => ({ meta: { last_row_id: Number(db.prepare(sql).run(...args).lastInsertRowid) } }),
  });
  return {
    raw: db,
    prepare: sql => stmt(sql),
    batch: async stmts => {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

function nextDir(g) {
  const m = g.map, c = g.cart, hx = c.moving ? c.x + DX[c.dir] : c.x, hy = c.moving ? c.y + DY[c.dir] : c.y;
  const targets = new Set(g.cargo.length >= 3 ? [`${m.compactor.x},${m.compactor.y}`] : g.bins.map(b => `${b.x},${b.y}`));
  const residents = new Set(g.residents.flatMap(p => [`${p.x},${p.y}`, `${p.x + DX[p.dir]},${p.y + DY[p.dir]}`]));
  const prev = new Map([[`${hx},${hy}`, null]]), queue = [[hx, hy]];
  let found = null;
  while (queue.length) {
    const [x, y] = queue.shift();
    if (targets.has(`${x},${y}`)) { found = `${x},${y}`; break; }
    for (let d = 0; d < 4; d++) {
      const k = `${x + DX[d]},${y + DY[d]}`;
      if (!RR.isWalk(m, x + DX[d], y + DY[d]) || prev.has(k) || residents.has(k)) continue;
      prev.set(k, [x, y, d]);
      queue.push([x + DX[d], y + DY[d]]);
    }
  }
  if (!found) return null;
  let k = found, first = null;
  while (prev.get(k)) { const [px, py, d] = prev.get(k); first = d; k = `${px},${py}`; }
  return first;
}

function botRun(day, mode, runSeed) {
  const g = RR.createGame(RR.hashStr('route-rush:' + day), { mode, runSeed });
  RR.input(g, [0, 1, 2, 3].find(d => RR.canGo(g.map, g.cart.x, g.cart.y, d)));
  while (!g.over) {
    if (g.tick % 3 === 0) {
      const d = nextDir(g);
      if (d !== null && (d !== g.cart.dir || !g.cart.moving)) RR.input(g, d);
    }
    RR.step(g);
  }
  return g.inputs;
}

function server(t0) {
  let now = t0;
  const env = { LEADERBOARD_DB: fakeD1(), ROUTE_RUSH_TOKEN_SECRET: 'test-secret', NOW: () => now, ASSETS: { fetch: () => new Response('asset') } };
  const post = async (path, body) => {
    const r = await worker.fetch(new Request(`https://rr.test${path}`, { method: 'POST', body: JSON.stringify(body), headers: { 'cf-connecting-ip': '203.0.113.7' } }), env);
    return { status: r.status, body: await r.json() };
  };
  return { env, post, at: ms => { now = ms; } };
}

test('an Endless run with resident hits replays to the score it earned', () => {
  const day = dayKey(Date.UTC(2026, 10, 3, 18)), runSeed = 77;
  const g = RR.createGame(RR.hashStr('route-rush:' + day), { mode: 'endless', runSeed });
  const rng = RR.mulberry32(5);
  while (!g.over) {
    if (g.tick % 50 === 0) { if (rng() < 0.1) RR.brake(g); else RR.input(g, Math.floor(rng() * 4)); }
    RR.step(g);
  }
  assert.ok(g.residentHits > 0, 'the run should hit residents');
  const replayed = replay(day, 'endless', g.inputs, runSeed);
  assert.deepEqual({ ...replayed }, { score: g.score, bins: g.binsDumped, level: g.level, ticks: g.tick });
});

test('the leaderboard keeps the score the server replays from the inputs, never the score a client claims', async () => {
  const t0 = Date.UTC(2026, 10, 3, 18);
  const day = dayKey(t0);
  const { env, post, at } = server(t0);
  const { body: { token, runSeed } } = await post('/api/route-rush/start', { mode: 'demo', day });
  const inputs = botRun(day, 'demo', runSeed);
  const earned = replay(day, 'demo', inputs, runSeed).score;
  assert.ok(earned > 0, 'the bot run should score');
  at(t0 + 61000);
  const res = await post('/api/route-rush/submit', { token, inputs, initials: 'ace', score: 999999 });
  assert.equal(res.status, 200);
  assert.equal(res.body.score, earned);
  assert.deepEqual({ ...env.LEADERBOARD_DB.raw.prepare('SELECT initials, score FROM route_rush_scores').get() }, { initials: 'ACE', score: earned });

  const [body, sig] = token.split('.');
  const forged = `${Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url')), t: 0 })).toString('base64url')}.${sig}`;
  assert.equal((await post('/api/route-rush/submit', { token: forged, inputs, initials: 'ACE' })).status, 401);
  assert.equal((await post('/api/route-rush/submit', { token, inputs, initials: 'ACE' })).status, 409);

  const { body: { token: fresh } } = await post('/api/route-rush/start', { mode: 'demo', day });
  assert.equal((await post('/api/route-rush/submit', { token: fresh, inputs, initials: 'ACE' })).status, 400);
  assert.equal(env.LEADERBOARD_DB.raw.prepare('SELECT COUNT(*) AS n FROM route_rush_scores').get().n, 1);
});

test('every submit attempt counts toward the per-minute limit, including rejected ones', async () => {
  const { post } = server(Date.UTC(2026, 10, 3, 18));
  const statuses = [];
  for (let i = 0; i < 7; i++) statuses.push((await post('/api/route-rush/submit', { token: 'nope', inputs: [[0, 1]], initials: 'ACE' })).status);
  assert.deepEqual(statuses, [401, 401, 401, 401, 401, 401, 429]);
});

test('a run solved offline against the public day seed does not keep its score under a real run token', async () => {
  const day = '2026-11-03';
  const solved = botRun(day, 'demo', undefined);
  const offlineScore = replay(day, 'demo', solved).score;
  const runSeed = await runSeedFor('test-secret', 'fixed-nonce');
  assert.ok(offlineScore > 0);
  assert.ok(replay(day, 'demo', solved, runSeed).score < offlineScore);
});

test('the high-score board is all-time: runs from different days rank together and each keeps its date', async () => {
  const day1 = Date.UTC(2026, 10, 3, 18), day2 = day1 + 86400000;
  const { env, post, at } = server(day1);
  const play = async t0 => {
    at(t0);
    const day = dayKey(t0);
    const { body: { token, runSeed } } = await post('/api/route-rush/start', { mode: 'demo', day });
    const inputs = botRun(day, 'demo', runSeed);
    at(t0 + 61000);
    const res = await post('/api/route-rush/submit', { token, inputs, initials: 'ACE' });
    assert.equal(res.status, 200);
    return { day, score: res.body.score, rank: res.body.rank };
  };
  const first = await play(day1), second = await play(day2);
  assert.equal(second.rank, first.score > second.score ? 2 : 1);
  const days = [first.day, second.day];
  const { top } = await (await worker.fetch(new Request('https://rr.test/api/route-rush/top?mode=demo'), env)).json();
  assert.deepEqual(top.map(r => r.day).sort(), days.sort());
  assert.deepEqual(top.map(r => r.score), top.map(r => r.score).sort((a, b) => b - a));
});

test('scores from before a rules change stay on the board and rank beside new runs', async () => {
  const t0 = Date.UTC(2026, 10, 3, 18);
  const { env, post, at } = server(t0);
  env.LEADERBOARD_DB.raw.prepare('INSERT INTO route_rush_scores (day, mode, rules, initials, score, bins, level, created_at, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run('2026-10-01', 'demo', 'd4oh72', 'EDS', 100000, 99, 1, t0 - 86400000, 'old');
  const day = dayKey(t0);
  const { body: { token, runSeed } } = await post('/api/route-rush/start', { mode: 'demo', day });
  const inputs = botRun(day, 'demo', runSeed);
  at(t0 + 61000);
  const res = await post('/api/route-rush/submit', { token, inputs, initials: 'ACE' });
  assert.equal(res.status, 200);
  assert.equal(res.body.rank, 2);
  const { top } = await (await worker.fetch(new Request('https://rr.test/api/route-rush/top?mode=demo'), env)).json();
  assert.deepEqual(top.map(r => r.initials), ['EDS', 'ACE']);
});

test('a run from an older version of the game is refused and stores nothing', async () => {
  const t0 = Date.UTC(2026, 10, 3, 18);
  const { env, post, at } = server(t0);
  const day = dayKey(t0);
  const { body: { runSeed } } = await post('/api/route-rush/start', { mode: 'demo', day });
  const inputs = botRun(day, 'demo', runSeed);
  const token = await signToken(env.ROUTE_RUSH_TOKEN_SECRET, { m: 'demo', d: day, r: 'older', t: t0, n: 'stale' });
  at(t0 + 61000);
  const res = await post('/api/route-rush/submit', { token, inputs, initials: 'ACE' });
  assert.equal(res.status, 409);
  assert.match(res.body.error, /updated/);
  assert.equal(env.LEADERBOARD_DB.raw.prepare('SELECT COUNT(*) AS n FROM route_rush_scores').get().n, 0);
});

test('a run posted from another site is refused before anything is read or stored', async () => {
  const { env } = server(Date.UTC(2026, 10, 3, 18));
  const res = await worker.fetch(new Request('https://rr.test/api/route-rush/start', { method: 'POST', body: '{}', headers: { Origin: 'https://evil.test' } }), env);
  assert.equal(res.status, 403);
});

test('without its database or secret, or with a failing query, the leaderboard answers offline and the site still serves', async () => {
  const assets = { fetch: () => new Response('asset') };
  assert.equal((await worker.fetch(new Request('https://rr.test/api/route-rush/top?mode=demo'), { ASSETS: assets })).status, 503);
  const broken = { prepare: () => { throw new Error('D1 is down'); }, batch: async () => { throw new Error('D1 is down'); } };
  const res = await worker.fetch(new Request('https://rr.test/api/route-rush/top?mode=demo'), { ASSETS: assets, LEADERBOARD_DB: broken, ROUTE_RUSH_TOKEN_SECRET: 's' });
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal(await (await worker.fetch(new Request('https://rr.test/route-rush/'), { ASSETS: assets })).text(), 'asset');
});
