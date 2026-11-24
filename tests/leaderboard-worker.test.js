import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../worker/index.js";
import { BLOCKED_INITIALS } from "../games/junk-run/src/leaderboard-rules.js";

// The slice of D1's API the worker uses, over an in-memory SQLite with the real migration applied, so the worker's
// SQL is exercised as written.
function fakeD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(readFileSync(new URL("../migrations/0001_junk_run_leaderboard.sql", import.meta.url), "utf8"));
  const db = {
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
  return db;
}

const ORIGIN = "https://arcade.allywaste.com";
const assets = { fetch: async (request) => new Response(`asset ${new URL(request.url).pathname}`) };
const call = (env, method = "GET", body, headers = {}) =>
  worker.fetch(
    new Request(`${ORIGIN}/api/junk-run/leaderboard`, {
      method,
      headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    }),
    { ASSETS: assets, ...env },
  );
const run = (initials, time, safety = 100, infractions = 0) => ({ initials, time, safety, infractions });

test("an empty board answers with no entries, uncached and kept out of search", async () => {
  const response = await call({ LEADERBOARD_DB: fakeD1() });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { entries: [] });
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
});

test("a run is stored with its time rounded to hundredths and comes back ranked", async () => {
  const env = { LEADERBOARD_DB: fakeD1() };
  const response = await call(env, "POST", run("abc", 107.504, 82, 3));
  assert.equal(response.status, 200);
  const { rank, entries } = await response.json();
  assert.equal(rank, 1);
  assert.equal(entries.length, 1);
  const [e] = entries;
  assert.deepEqual({ ...e, at: undefined }, { initials: "ABC", time: 107.5, safety: 82, infractions: 3, clean: false, at: undefined });
  assert.match(e.at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.ok(!Number.isNaN(Date.parse(e.at)));
  const clean = await (await call(env, "POST", run("XYZ", 120))).json();
  assert.equal(clean.rank, 2);
  assert.deepEqual([clean.entries[1].safety, clean.entries[1].clean], [100, true]);
});

test("the board is the ten fastest times whatever their safety, the earlier run first on a tie, and rank counts every run", async () => {
  const env = { LEADERBOARD_DB: fakeD1() };
  const times = [150, 90, 200, 120, 90, 300, 110, 95, 180, 100, 130, 140];
  for (const [i, t] of times.entries()) await call(env, "POST", run(`A${String.fromCharCode(65 + i)}A`, t, i % 2 ? 100 : 40, i % 2 ? 0 : 6));
  const { entries } = await (await call(env)).json();
  assert.equal(entries.length, 10);
  assert.deepEqual(entries.map((e) => e.time), [90, 90, 95, 100, 110, 120, 130, 140, 150, 180]);
  assert.deepEqual(entries.slice(0, 2).map((e) => e.initials), ["ABA", "AEA"], "the earlier of two equal times ranks higher");
  assert.deepEqual(entries.slice(0, 2).map((e) => e.safety), [100, 40], "safety never reorders the board");
  const tie = await (await call(env, "POST", run("TIE", 90))).json();
  assert.equal(tie.rank, 3, "a new run tying earlier ones goes after them");
  assert.equal(tie.entries[2].initials, "TIE");
  const slow = await (await call(env, "POST", run("SLO", 500))).json();
  assert.equal(slow.rank, 14, "rank counts runs past the top ten");
  assert.equal(slow.entries.length, 10);
  assert.ok(!slow.entries.some((e) => e.initials === "SLO"));
});

test("bad runs are refused with a reason and nothing is stored", async () => {
  const env = { LEADERBOARD_DB: fakeD1() };
  const bad = [
    "not json",
    "null",
    "[]",
    run("AB", 100),
    run("ABCD", 100),
    run("A1C", 100),
    run("ÄBC", 100),
    run(123, 100),
    run("ABC", 29.9),
    run("ABC", 3601),
    { ...run("ABC", 100), time: "100" },
    { ...run("ABC", 100), time: null },
    run("ABC", 100, 101),
    run("ABC", 100, -1, 3),
    run("ABC", 100, 80.5, 2),
    { initials: "ABC", time: 100, infractions: 0 },
    run("ABC", 100, 90, 1.5),
    run("ABC", 100, 90, -1),
    run("ABC", 100, 0, 1000),
    run("ABC", 100, 100, 2),
    run("ABC", 100, 95, 0),
  ];
  for (const body of bad) {
    const response = await call(env, "POST", body);
    assert.equal(response.status, 400, JSON.stringify(body));
    assert.equal(typeof (await response.json()).error, "string");
  }
  for (const ok of [run("ABC", 30), run("ABD", 3600, 0, 999)]) assert.equal((await call(env, "POST", ok)).status, 200, JSON.stringify(ok));
  assert.equal(env.LEADERBOARD_DB.sqlite.prepare("SELECT COUNT(*) AS n FROM junk_run_runs").get().n, 2);
});

test("blocked initials are refused in any case", async () => {
  const env = { LEADERBOARD_DB: fakeD1() };
  assert.ok(BLOCKED_INITIALS.size >= 20);
  for (const initials of ["ASS", "kkk", "Fuk"]) {
    const response = await call(env, "POST", run(initials, 100));
    assert.equal(response.status, 400, initials);
  }
  assert.equal((await call(env, "POST", run("ASH", 100))).status, 200);
});

test("a body over 1 KB is refused before it is read as a run", async () => {
  const env = { LEADERBOARD_DB: fakeD1() };
  const response = await call(env, "POST", { ...run("ABC", 100), pad: "x".repeat(1100) });
  assert.equal(response.status, 413);
});

test("a post from another site is refused; the site's own origin and no origin are allowed", async () => {
  const env = { LEADERBOARD_DB: fakeD1() };
  assert.equal((await call(env, "POST", run("ABC", 100), { Origin: "https://evil.example" })).status, 403);
  assert.equal((await call(env, "POST", run("ABC", 100), { Origin: "http://arcade.allywaste.com" })).status, 403);
  assert.equal((await call(env, "POST", run("ABC", 100), { Origin: ORIGIN })).status, 200);
  assert.equal((await call(env, "POST", run("ABD", 100))).status, 200);
  assert.equal((await call(env, "GET", undefined, { Origin: "https://evil.example" })).status, 200, "reading the board is open");
});

test("other methods get 405", async () => {
  for (const method of ["PUT", "DELETE", "PATCH", "OPTIONS"]) {
    const response = await call({ LEADERBOARD_DB: fakeD1() }, method);
    assert.equal(response.status, 405, method);
    assert.equal(response.headers.get("allow"), "GET, POST");
  }
});

test("without the database binding, or with a failing database, the API answers 503 and never a stack", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  for (const env of [{}, { LEADERBOARD_DB: { prepare: () => { throw new Error("D1_ERROR: no such table"); } } }]) {
    for (const method of ["GET", "POST"]) {
      const response = await call(env, method, method === "POST" ? run("ABC", 100) : undefined);
      assert.equal(response.status, 503);
      assert.deepEqual(await response.json(), { error: "leaderboard unavailable" });
      assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
    }
  }
  assert.equal(logged.mock.callCount(), 2, "a failing database is logged for the worker's logs");
});

test("everything else still goes to the assets, kept out of search", async () => {
  for (const path of ["/junk-run/", "/api/junk-run/other", "/api/junk-run/leaderboard/extra"]) {
    const response = await worker.fetch(new Request(`${ORIGIN}${path}`), { ASSETS: assets, LEADERBOARD_DB: fakeD1() });
    assert.equal(await response.text(), `asset ${path}`);
    assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
  }
});
