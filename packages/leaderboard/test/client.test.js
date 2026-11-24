import test from "node:test";
import assert from "node:assert/strict";
import { cleanInitials, createLeaderboard, isAllowedName } from "../client.js";
import { checkDetails, sortKey } from "../rules.js";

const memory = () => {
  const m = new Map();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};
const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
const reply = (status, body) => async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const down = async () => { throw new TypeError("Failed to fetch"); };
const times = { boards: { main: { order: "asc", size: 3 } }, check: (b, { score, details }) => (score >= 1 ? { score, details } : { error: "too fast" }) };
const points = { boards: { main: { order: "desc", size: 3 } }, check: (b, { score, details }) => ({ score, details }) };
const board = (config, options) => createLeaderboard({ game: "demo", config, ...options }).board("main");

test("names are three letters, cleaned as typed and never one of the blocked ones", () => {
  assert.equal(cleanInitials("a1b-c d"), "ABC");
  assert.equal(cleanInitials(undefined), "");
  assert.ok(isAllowedName("ABC"));
  for (const no of ["AB", "abc", "ABCD", "ASS", "KKK", 7, null]) assert.ok(!isAllowedName(no), String(no));
});

test("details are a small flat object of numbers, booleans and slugs; nothing that could be free text", () => {
  assert.deepEqual(checkDetails(undefined), { details: {} });
  assert.deepEqual(checkDetails({ kills: 3, hard: true, cls: "valet" }).details, { kills: 3, hard: true, cls: "valet" });
  for (const bad of [[1], "x", { note: "Hello there" }, { n: Infinity }, { "bad key": 1 }, { o: { nested: 1 } }, Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`k${i}`, i]))])
    assert.ok(checkDetails(bad).error, JSON.stringify(bad));
});

test("a board sorts either way, and qualifying means a free place or beating its last", () => {
  assert.ok(sortKey("asc", 10) < sortKey("asc", 20) && sortKey("desc", 20) < sortKey("desc", 10));
  const t = board(times, { fetch: null, storage: null });
  const full = [{ score: 10 }, { score: 20 }, { score: 30 }];
  assert.ok(t.qualifies([], 999) && t.qualifies(full, 29) && !t.qualifies(full, 30));
  const p = board(points, { fetch: null, storage: null });
  assert.ok(p.qualifies(full, 11) && !p.qualifies(full, 10));
  assert.throws(() => createLeaderboard({ game: "demo", config: times }).board("nope"));
});

test("the shared board is used when the API answers, at /api/leaderboard/<game>/<board>", async () => {
  let asked;
  const entries = [{ rank: 1, name: "ABC", score: 12, details: {}, at: "x" }];
  const fetch = async (url, init) => ((asked = { url, init }), new Response(JSON.stringify({ entries })));
  assert.deepEqual(await board(times, { fetch, storage: memory() }).fetch(), { entries, shared: true });
  assert.equal(asked.url, "/api/leaderboard/demo/main");
});

test("any failure to reach the shared board falls back to the local one", async () => {
  for (const fetch of [down, null, reply(503, {}), reply(404, "nf"), reply(200, "<!doctype html>"), reply(200, { rows: [] })])
    assert.deepEqual(await board(times, { fetch, storage: memory() }).fetch(), { entries: [], shared: false });
  assert.deepEqual(await board(times, { fetch: down, storage: broken }).fetch(), { entries: [], shared: false }, "a private window");
});

test("offline, scores rank locally in the board's order; the first time the shared board answers they go up, once", async () => {
  const storage = memory();
  const p = board(points, { fetch: down, storage });
  assert.equal((await p.submit({ name: "AAA", score: 50 })).rank, 1);
  assert.equal((await p.submit({ name: "BBB", score: 90 })).rank, 1);
  const tie = await p.submit({ name: "ccc", score: 90 });
  assert.deepEqual([tie.rank, tie.shared], [2, false], "a tie goes after the earlier score");
  assert.deepEqual(tie.entries.map((e) => [e.rank, e.name, e.score]), [[1, "BBB", 90], [2, "CCC", 90], [3, "AAA", 50]]);
  const low = await p.submit({ name: "DDD", score: 1 });
  assert.equal(low.rank, 4, "below a full local board it ranks just past it");
  const posts = [];
  const online = async (url, init) => {
    if (init?.method === "POST") posts.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ rank: 1, entries: [] }), { status: init?.method === "POST" ? 201 : 200 });
  };
  await board(points, { fetch: online, storage }).fetch();
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(posts.map((b) => b.name).sort(), ["AAA", "BBB", "CCC", "DDD"]);
  assert.equal(new Set(posts.map((b) => b.clientId)).size, 4, "each with the id it was first tried with");
  await board(points, { fetch: online, storage }).fetch();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(posts.length, 4, "never twice");
});

test("a score the rules refuse is neither sent nor kept; one the server refuses is not kept either", async () => {
  let posts = 0;
  const entries = [];
  const fetch = async (url, init) => (init?.method === "POST" ? (posts++, new Response(JSON.stringify({ error: "nope" }), { status: 400 })) : new Response(JSON.stringify({ entries })));
  const storage = memory();
  for (const bad of [{ name: "ASS", score: 5 }, { name: "AB", score: 5 }, { name: "ABC", score: 0.5 }, { name: "ABC", score: 5, details: { note: "Free text" } }]) {
    const r = await board(times, { fetch, storage }).submit(bad);
    assert.deepEqual([r.rank, typeof r.error], [null, "string"], JSON.stringify(bad));
  }
  assert.equal(posts, 0);
  const refused = await board(times, { fetch, storage }).submit({ name: "ABC", score: 5 });
  assert.deepEqual([refused.rank, refused.error, posts, storage.m.size], [null, "nope", 1, 0]);
});
