// Junk Run's shared leaderboard, stored in D1 so concurrent submissions from the booth and from home never overwrite
// each other. Runs are ranked by stopwatch time alone, the earlier run first on a tie.
import { BOARD_SIZE, checkRun } from "../games/junk-run/src/leaderboard-rules.js";

export const LEADERBOARD_PATH = "/api/junk-run/leaderboard";

// A run is a few short fields; anything bigger is not from the game.
const MAX_BODY = 1024;

const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });

const toEntry = (row) => ({
  initials: row.initials,
  time: row.time,
  safety: row.safety,
  infractions: row.infractions,
  clean: row.infractions === 0,
  at: row.created_at,
});

async function topEntries(db) {
  const { results } = await db
    .prepare("SELECT initials, time, safety, infractions, created_at FROM junk_run_runs ORDER BY time, id LIMIT ?1")
    .bind(BOARD_SIZE)
    .all();
  return results.map(toEntry);
}

async function submit(request, db) {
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
  const { run, error } = checkRun(body);
  if (error) return json({ error }, 400);
  const { id } = await db
    .prepare("INSERT INTO junk_run_runs (initials, time, safety, infractions) VALUES (?1, ?2, ?3, ?4) RETURNING id")
    .bind(run.initials, run.time, run.safety, run.infractions)
    .first();
  // Every run at or under this time that was stored no later than it places at or above it.
  const [{ n }, entries] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS n FROM junk_run_runs WHERE time < ?1 OR (time = ?1 AND id <= ?2)").bind(run.time, id).first(),
    topEntries(db),
  ]);
  return json({ rank: n, entries });
}

export async function leaderboard(request, db) {
  if (request.method !== "GET" && request.method !== "POST") return json({ error: "method not allowed" }, 405, { Allow: "GET, POST" });
  // Browsers always send Origin on a cross-site POST, so this stops other sites from posting runs for their visitors.
  const origin = request.headers.get("Origin");
  if (request.method === "POST" && origin && origin !== new URL(request.url).origin) return json({ error: "forbidden" }, 403);
  // No binding (a preview, or the database not yet created) or a failing query: the game falls back to its local board.
  if (!db) return json({ error: "leaderboard unavailable" }, 503);
  try {
    return request.method === "GET" ? json({ entries: await topEntries(db) }) : await submit(request, db);
  } catch (err) {
    console.error("leaderboard", err);
    return json({ error: "leaderboard unavailable" }, 503);
  }
}
