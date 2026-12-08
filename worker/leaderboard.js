// The arcade's shared leaderboards: one D1 table of scores for every game and board, so concurrent submissions from a
// booth and from home never overwrite each other. Which games and boards exist, and what a valid score is for each,
// comes from each game's games/<slug>/leaderboard.config.js, registered in worker/games.js; the rules every board
// shares (names, details, ordering) are @arcade/leaderboard/rules, which the games' clients use too.
//
//   GET  /api/leaderboard/<game>/<board>   → 200 { entries: [{ rank, name, score, details, at }] }
//   POST /api/leaderboard/<game>/<board>   { name, score, details, clientId }
//                                          → 201 { rank, entries }, or 200 with the same when clientId was sent before
// 400 a refused score, 403 a post from another site, 404 no such game or board, 405, 413 over 1 KB, 429 too many
// posts, 503 no database. rank is null past the first 1000, so a flooded board never makes a post scan all of it.
import { boardOf, checkScore, sortKey } from "@arcade/leaderboard/rules";
import { LEADERBOARDS } from "./games.js";

export const LEADERBOARD_PREFIX = "/api/leaderboard/";
const MAX_BODY = 1024;
const RANK_CAP = 1000;
const CLIENT_ID = /^[A-Za-z0-9-]{8,64}$/;

const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });

const toEntry = (row, i) => ({ rank: i + 1, name: row.name, score: row.score, details: JSON.parse(row.details), at: row.created_at });

async function topEntries(db, game, board, size) {
  const { results } = await db
    .prepare("SELECT name, score, details, created_at FROM scores WHERE game = ?1 AND board = ?2 ORDER BY sort_key, id LIMIT ?3")
    .bind(game, board, size)
    .all();
  return results.map(toEntry);
}

async function rankOf(db, game, board, row) {
  const { n } = await db
    .prepare(
      `SELECT COUNT(*) AS n FROM (SELECT 1 FROM scores WHERE game = ?1 AND board = ?2 AND (sort_key < ?3 OR (sort_key = ?3 AND id <= ?4)) LIMIT ${RANK_CAP + 1})`,
    )
    .bind(game, board, row.sort_key, row.id)
    .first();
  return n > RANK_CAP ? null : n;
}

async function submit(request, db, game, board, config, settings) {
  const length = Number(request.headers.get("Content-Length"));
  if (length > MAX_BODY) return json({ error: "too large" }, 413);
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY) return json({ error: "too large" }, 413);
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  if (!CLIENT_ID.test(body?.clientId ?? "")) return json({ error: "clientId is missing" }, 400);
  const { entry, error } = checkScore(config, board, body);
  if (error) return json({ error }, 400);
  const inserted = await db
    .prepare(
      "INSERT INTO scores (game, board, name, score, sort_key, details, client_id) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7) ON CONFLICT (game, client_id) DO NOTHING RETURNING id, sort_key",
    )
    .bind(game, board, entry.name, entry.score, sortKey(settings.order, entry.score), JSON.stringify(entry.details), body.clientId)
    .first();
  // A retry of a score already stored answers as the first post did.
  const row = inserted ?? (await db.prepare("SELECT id, sort_key FROM scores WHERE game = ?1 AND client_id = ?2").bind(game, body.clientId).first());
  const [rank, entries] = await Promise.all([rankOf(db, game, board, row), topEntries(db, game, board, settings.size)]);
  return json({ rank, entries }, inserted ? 201 : 200);
}

export async function leaderboard(request, env) {
  const [game, board, ...rest] = new URL(request.url).pathname.slice(LEADERBOARD_PREFIX.length).split("/");
  const config = rest.length === 0 && Object.hasOwn(LEADERBOARDS, game) ? LEADERBOARDS[game] : null;
  const settings = config && boardOf(config, board);
  if (!settings) return json({ error: "no such leaderboard" }, 404);
  if (request.method !== "GET" && request.method !== "POST") return json({ error: "method not allowed" }, 405, { Allow: "GET, POST" });
  // Browsers always send Origin on a cross-site POST, so this stops other sites from posting scores for their visitors.
  const origin = request.headers.get("Origin");
  if (request.method === "POST" && origin && origin !== new URL(request.url).origin) return json({ error: "forbidden" }, 403);
  // Posts per address, counted in memory by Cloudflare's rate limiter (nothing is stored); generous enough for a
  // booth's crowd behind one network.
  if (request.method === "POST" && env.LEADERBOARD_LIMIT) {
    const { success } = await env.LEADERBOARD_LIMIT.limit({ key: request.headers.get("CF-Connecting-IP") ?? "unknown" });
    if (!success) return json({ error: "too many scores, try again in a minute" }, 429);
  }
  // No binding (a preview, or the database not yet created) or a failing query: the game falls back to its local board.
  const db = env.LEADERBOARD_DB;
  if (!db) return json({ error: "leaderboard unavailable" }, 503);
  try {
    return request.method === "GET"
      ? json({ entries: await topEntries(db, game, board, settings.size) })
      : await submit(request, db, game, board, config, settings);
  } catch (err) {
    console.error("leaderboard", err);
    return json({ error: "leaderboard unavailable" }, 503);
  }
}
