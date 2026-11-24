import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../worker/index.js";
import { LEADERBOARDS } from "../worker/games.js";
import { BLOCKED_INITIALS } from "@arcade/leaderboard/rules";

// The slice of D1's API the worker uses, over an in-memory SQLite with the real migrations applied, so the worker's
// SQL is exercised as written.
function fakeD1() {
  const sqlite = new DatabaseSync(":memory:");
  for (const file of readdirSync(new URL("../migrations/", import.meta.url)).sort())
    sqlite.exec(readFileSync(new URL(`../migrations/${file}`, import.meta.url), "utf8"));
  return {
    sqlite,
    prepare: (sql) => {
      const statement = sqlite.prepare(sql);
      const bound = (args) => ({
        bind: (...more) => bound(more),
        all: async () => ({ results: statement.all(...args).map((r) => ({ ...r })), success: true }),
        first: async () => {
          const row = statement.get(...args);
          return row ? { ...row } : null;
        },
        run: async () => ({ success: true, meta: statement.run(...args) }),
      });
      return bound([]);
    },
  };
}

// A game with a high-score board and a per-class board, beside Junk Run's.
const arcadeGames = {
  ...LEADERBOARDS,
  "test-quest": {
    boards: { main: { order: "desc", size: 3 }, valet: { order: "desc" } },
    check: (board, { score, details }) => (Number.isInteger(score) && score >= 0 ? { score, details } : { error: "score must be a whole number" }),
  },
};
Object.assign(LEADERBOARDS, arcadeGames);

const ORIGIN = "https://arcade.allywaste.com";
const assets = { fetch: async (request) => new Response(`asset ${new URL(request.url).pathname}`) };
let ids = 0;
const call = (env, path, method = "GET", body, headers = {}) =>
  worker.fetch(
    new Request(`${ORIGIN}/api/leaderboard/${path}`, {
      method,
      headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
    { ASSETS: assets, ...env },
  );
const run = (name, score, safety = 100, infractions = 0, clientId = `client-${++ids}`) => ({ name, score, details: { safety, infractions }, clientId });
const post = (env, body, path = "junk-run/main") => call(env, path, "POST", body);

test("an empty board answers with no entries, uncached and kept out of search", async () => {
  const response = await call({ LEADERBOARD_DB: fakeD1() }, "junk-run/main");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { entries: [] });
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
});

test("a score is stored as the game rounds it and comes back ranked, with its details", async () => {
  const env = { LEADERBOARD_DB: fakeD1() };
  const response = await post(env, run("abc", 107.504, 82, 3));
  assert.equal(response.status, 201);
  const { rank, entries } = await response.json();
  assert.equal(rank, 1);
  assert.deepEqual(entries.map(({ at, ...e }) => e), [{ rank: 1, name: "ABC", score: 107.5, details: { safety: 82, infractions: 3 } }]);
  assert.match(entries[0].at, /^\d{4}-\d\d-\d\dT/);
});

test("a time board ranks lowest first; a points board highest first; ties go to the earlier score", async () => {
  const env = { LEADERBOARD_DB: fakeD1() };
  for (const [name, t] of [["AAA", 120], ["BBB", 100], ["CCC", 100], ["DDD", 140]]) await post(env, run(name, t));
  const times = await (await call(env, "junk-run/main")).json();
  assert.deepEqual(times.entries.map((e) => [e.rank, e.name]), [[1, "BBB"], [2, "CCC"], [3, "AAA"], [4, "DDD"]]);
  const ranks = [];
  for (const [name, s] of [["AAA", 50], ["BBB", 900], ["CCC", 900], ["DDD", 10]]) ranks.push((await (await post(env, { name, score: s, clientId: `quest-${name}-1` }, "test-quest/main")).json()).rank);
  assert.deepEqual(ranks, [1, 1, 2, 4]);
  const points = await (await call(env, "test-quest/main")).json();
  assert.deepEqual(points.entries.map((e) => [e.name, e.score]), [["BBB", 900], ["CCC", 900], ["AAA", 50]], "the board's own size");
  assert.deepEqual((await (await call(env, "test-quest/valet")).json()).entries, [], "boards of one game are separate");
});

test("a retried post is stored once and answers as the first did", async () => {
  const env = { LEADERBOARD_DB: fakeD1() };
  const first = await post(env, run("ABC", 100, 100, 0, "retry-me-1"));
  const again = await post(env, run("ABC", 100, 100, 0, "retry-me-1"));
  assert.deepEqual([first.status, again.status], [201, 200]);
  assert.deepEqual((await again.json()).rank, 1);
  assert.equal(env.LEADERBOARD_DB.sqlite.prepare("SELECT COUNT(*) AS n FROM scores").get().n, 1);
});

test("bad scores are refused with a reason and nothing is stored", async () => {
  const env = { LEADERBOARD_DB: fakeD1() };
  const bad = [
    run("AB", 100),
    run("A1C", 100),
    run("ASS", 100),
    run("ABC", 10),
    run("ABC", 100, 90, 0),
    { ...run("ABC", 100), clientId: undefined },
    { ...run("ABC", 100), details: { safety: 100, infractions: 0, note: "free text here" } },
    { ...run("ABC", 100), details: [1, 2] },
    { ...run("ABC", 100), score: "100" },
    "not json",
  ];
  for (const body of bad) {
    const response = await post(env, body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(typeof (await response.json()).error, "string");
  }
  assert.equal((await post(env, { name: "ABC", score: 1.5, clientId: "frac-1" }, "test-quest/main")).status, 400, "the game's own check");
  assert.equal(env.LEADERBOARD_DB.sqlite.prepare("SELECT COUNT(*) AS n FROM scores").get().n, 0);
});

test("every blocked set of initials is refused in any case", async () => {
  const env = { LEADERBOARD_DB: fakeD1() };
  for (const name of BLOCKED_INITIALS) assert.equal((await post(env, run(name.toLowerCase(), 100))).status, 400, name);
});

test("unknown games and boards are 404; other methods 405; over 1 KB 413; another site's post 403", async () => {
  const env = { LEADERBOARD_DB: fakeD1() };
  for (const path of ["nope/main", "junk-run/nope", "junk-run", "junk-run/main/extra", "__proto__/main", "junk-run/__proto__"])
    assert.equal((await call(env, path)).status, 404, path);
  assert.equal((await call(env, "junk-run/main", "DELETE")).status, 405);
  assert.equal((await post(env, { ...run("ABC", 100), pad: "x".repeat(2000) })).status, 413);
  assert.equal((await call(env, "junk-run/main", "POST", run("ABC", 100), { Origin: "https://evil.example" })).status, 403);
  assert.equal((await call(env, "junk-run/main", "POST", run("ABC", 100), { Origin: ORIGIN })).status, 201);
});

test("posts past the rate limit get 429 and are not stored", async () => {
  const env = { LEADERBOARD_DB: fakeD1(), LEADERBOARD_LIMIT: { limit: async ({ key }) => ({ success: key !== "203.0.113.9" }) } };
  assert.equal((await call(env, "junk-run/main", "POST", run("ABC", 100), { "CF-Connecting-IP": "203.0.113.9" })).status, 429);
  assert.equal((await call(env, "junk-run/main", "POST", run("ABC", 100), { "CF-Connecting-IP": "198.51.100.1" })).status, 201);
  assert.equal(env.LEADERBOARD_DB.sqlite.prepare("SELECT COUNT(*) AS n FROM scores").get().n, 1);
});

test("without the database, or with a failing one, the API answers 503 and never a stack", async (t) => {
  t.mock.method(console, "error", () => {});
  assert.equal((await call({}, "junk-run/main")).status, 503);
  const failing = { prepare: () => { throw new Error("D1_ERROR: no such table: scores"); } };
  const response = await post({ LEADERBOARD_DB: failing }, run("ABC", 100));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: "leaderboard unavailable" });
});

test("everything else still goes to the assets, kept out of search", async () => {
  const response = await worker.fetch(new Request(`${ORIGIN}/junk-run/`), { ASSETS: assets });
  assert.equal(await response.text(), "asset /junk-run/");
  assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
});

test("every game's leaderboard config is registered under its folder's name", () => {
  const games = new URL("../games/", import.meta.url);
  for (const slug of readdirSync(games))
    if (existsSync(new URL(`${slug}/leaderboard.config.js`, games))) assert.ok(Object.hasOwn(LEADERBOARDS, slug), `worker/games.js lists ${slug}`);
});
