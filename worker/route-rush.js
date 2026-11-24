// Route Rush's leaderboard. A run is signed when it starts and replayed here with the game's own rules when it is
// submitted, so only the score its inputs earned is stored. Tables: migrations/0002_route_rush_leaderboard.sql.
import { RR, CFG } from '../route-rush/sim.js';

export const ROUTE_RUSH_API = '/api/route-rush/';

export const RULES = RR.hashStr(JSON.stringify(CFG)).toString(36);
// The board keeps one name while RULES changes, so a rules change refuses stale tabs without wiping scores.
const BOARD = 'd4oh72';
const MODES = new Set(['demo', 'endless']);
const MAX_RUN_TICKS = 60 * 60 * CFG.TICK_HZ;
const MAX_INPUTS = 20000;
const MAX_BODY_BYTES = 400000;
const TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
const SUBMITS_PER_MINUTE = 6;
const TOP_N = 10;
const BLOCKED_INITIALS = new Set([
  'ASS', 'CUM', 'FAG', 'FCK', 'FUC', 'FUK', 'FKU', 'JIZ', 'KKK', 'KYS', 'NAZ', 'NGR', 'NIG',
  'PIS', 'PUS', 'SEX', 'SHT', 'SUK', 'TIT', 'VAG', 'WTF', 'XXX', 'COK', 'DIK', 'DIC', 'CNT', 'HOE',
]);

const enc = new TextEncoder();
const toB64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), ch => ch.charCodeAt(0));
const hmacKey = secret => crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);

export async function signToken(secret, payload) {
  const body = toB64url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body));
  return `${body}.${toB64url(sig)}`;
}

export async function readToken(secret, token) {
  if (typeof token !== 'string' || token.length > 1000) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64url(sig), enc.encode(body));
    return ok ? JSON.parse(new TextDecoder().decode(fromB64url(body))) : null;
  } catch {
    return null;
  }
}

export async function runSeedFor(secret, nonce) {
  const mac = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(`run-seed:${nonce}`));
  return new DataView(mac).getUint32(0);
}

export function dayKey(ms) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: CFG.DAILY_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
}

export function cleanInitials(raw) {
  const s = typeof raw === 'string' ? raw.toUpperCase() : '';
  return /^[A-Z]{3}$/.test(s) && !BLOCKED_INITIALS.has(s) ? s : null;
}

function validInputs(inputs) {
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > MAX_INPUTS) return false;
  let last = 0;
  for (const e of inputs) {
    if (!Array.isArray(e) || e.length !== 2) return false;
    const [tick, d] = e;
    if (!Number.isInteger(tick) || tick < last || tick > MAX_RUN_TICKS) return false;
    if (!(d === 'brake' || (Number.isInteger(d) && d >= 0 && d <= 3))) return false;
    last = tick;
  }
  return inputs[0][0] === 0;
}

// Plays the recorded inputs through the same rules the game runs; the result is the only score that counts.
export function replay(day, mode, inputs, runSeed) {
  const g = RR.createGame(RR.hashStr('route-rush:' + day), { mode, runSeed });
  let i = 0;
  while (!g.over) {
    while (i < inputs.length && inputs[i][0] === g.tick) {
      const d = inputs[i++][1];
      if (d === 'brake') RR.brake(g); else RR.input(g, d);
    }
    if (!g.started || g.tick > MAX_RUN_TICKS) return null;
    RR.step(g);
  }
  if (i < inputs.length) return null;
  return { score: g.score, bins: g.binsDumped, level: g.level, ticks: g.tick };
}

// env carries DB (the arcade's D1) and TOKEN_SECRET. Without either (a preview, or before setup), or with a failing
// query, the API answers 503 and the game keeps its local bests.
export async function routeRush(request, env) {
  const url = new URL(request.url), path = url.pathname.slice(ROUTE_RUSH_API.length - 1);
  // Browsers always send Origin on a cross-site POST, so this stops other sites from posting runs for their visitors.
  const origin = request.headers.get('Origin');
  if (request.method === 'POST' && origin && origin !== url.origin) return json({ error: 'forbidden' }, 403);
  if (!env.DB || !env.TOKEN_SECRET) return json({ error: 'leaderboard offline' }, 503);
  const now = env.NOW ? env.NOW() : Date.now();
  try {
    if (path === '/start' && request.method === 'POST') return await start(request, env, now);
    if (path === '/submit' && request.method === 'POST') return await submit(request, env, now);
    if (path === '/top' && request.method === 'GET') return await top(url, env);
  } catch (err) {
    console.error('route-rush', err);
    return json({ error: 'leaderboard offline' }, 503);
  }
  return json({ error: 'not found' }, 404);
}

export const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
});

async function readJson(request) {
  if (Number(request.headers.get('content-length') || 0) > MAX_BODY_BYTES) return null;
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return null;
  try { return JSON.parse(text); } catch { return null; }
}

async function topScores(db, mode) {
  const { results } = await db.prepare(
    'SELECT id, day, initials, score, bins, level FROM route_rush_scores WHERE mode = ? AND rules = ? ORDER BY score DESC, id ASC LIMIT ?',
  ).bind(mode, BOARD, TOP_N).all();
  return results;
}

async function ipHash(secret, request) {
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`${secret}:${ip}`));
  return [...new Uint8Array(digest)].slice(0, 12).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function start(request, env, now) {
  const body = await readJson(request);
  if (!body || !MODES.has(body.mode)) return json({ error: 'bad mode' }, 400);
  if (body.day !== dayKey(now)) return json({ error: 'not today' }, 400);
  const nonce = toB64url(crypto.getRandomValues(new Uint8Array(16)));
  const token = await signToken(env.TOKEN_SECRET, { m: body.mode, d: body.day, r: RULES, t: now, n: nonce });
  return json({ token, rules: RULES, runSeed: await runSeedFor(env.TOKEN_SECRET, nonce) });
}

export async function submit(request, env, now) {
  const ip = await ipHash(env.TOKEN_SECRET, request);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM route_rush_attempts WHERE created_at < ?').bind(now - 60000),
    env.DB.prepare('INSERT INTO route_rush_attempts (ip_hash, created_at) VALUES (?, ?)').bind(ip, now),
  ]);
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM route_rush_attempts WHERE ip_hash = ?').bind(ip).first();
  if (recent.n > SUBMITS_PER_MINUTE) return json({ error: 'slow down' }, 429);

  const body = await readJson(request);
  if (!body) return json({ error: 'bad request' }, 400);
  const run = await readToken(env.TOKEN_SECRET, body.token);
  if (!run) return json({ error: 'bad token' }, 401);
  if (run.r !== RULES) return json({ error: 'the game was updated, reload to play' }, 409);
  if (now - run.t > TOKEN_TTL_MS) return json({ error: 'run expired' }, 401);
  const initials = cleanInitials(body.initials);
  if (!initials) return json({ error: 'pick three letters' }, 400);
  if (!validInputs(body.inputs)) return json({ error: 'bad run' }, 400);

  const elapsed = now - run.t;
  if (elapsed < (body.inputs[body.inputs.length - 1][0] / CFG.TICK_HZ) * 1000 * 0.95) return json({ error: 'run too fast' }, 400);

  const result = replay(run.d, run.m, body.inputs, await runSeedFor(env.TOKEN_SECRET, run.n));
  if (!result) return json({ error: 'bad run' }, 400);
  if (elapsed < (result.ticks / CFG.TICK_HZ) * 1000 * 0.95) return json({ error: 'run too fast' }, 400);

  let saved;
  try {
    saved = await env.DB.batch([
      env.DB.prepare('DELETE FROM route_rush_used_tokens WHERE created_at < ?').bind(now - TOKEN_TTL_MS),
      env.DB.prepare('INSERT INTO route_rush_used_tokens (nonce, created_at) VALUES (?, ?)').bind(run.n, now),
      env.DB.prepare('INSERT INTO route_rush_scores (day, mode, rules, initials, score, bins, level, created_at, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(run.d, run.m, BOARD, initials, result.score, result.bins, result.level, now, ip),
    ]);
  } catch (err) {
    if (/UNIQUE/.test(String(err && err.message))) return json({ error: 'run already submitted' }, 409);
    throw err;
  }
  const ahead = await env.DB.prepare('SELECT COUNT(*) AS n FROM route_rush_scores WHERE mode = ? AND rules = ? AND score > ?')
    .bind(run.m, BOARD, result.score).first();
  return json({ ...result, initials, id: saved[2].meta.last_row_id, rank: ahead.n + 1, top: await topScores(env.DB, run.m) });
}

export async function top(url, env) {
  const mode = url.searchParams.get('mode');
  if (!MODES.has(mode)) return json({ error: 'bad query' }, 400);
  return json({ top: await topScores(env.DB, mode), rules: RULES });
}
