import test from "node:test";
import assert from "node:assert/strict";
import { cleanInitials, fetchBoard, isAllowedInitials, qualifies, submitRun } from "../src/leaderboard.js";

const memory = (init) => {
  const m = new Map(init === undefined ? [] : [["junk-run-board", init]]);
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};
const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
const entry = (initials, time, infractions = 0) => ({ initials, time, safety: infractions ? 70 : 100, infractions, clean: infractions === 0, at: "2026-11-09T12:00:00.000Z" });
const reply = (status, body) => async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const run = (initials, time, safety = 100, infractions = 0) => ({ initials, time, safety, infractions });

test("typed initials keep only letters, uppercased, three at most", () => {
  assert.equal(cleanInitials("ab"), "AB");
  assert.equal(cleanInitials("a1b-c d"), "ABC");
  assert.equal(cleanInitials("éxyz"), "XYZ");
  assert.equal(cleanInitials(""), "");
  assert.equal(cleanInitials(undefined), "");
  assert.ok(isAllowedInitials("ABC"));
  for (const no of ["AB", "abc", "ABCD", "ASS", "KKK", 7, null]) assert.ok(!isAllowedInitials(no), String(no));
});

test("a run qualifies for a board with a free place, or by beating its slowest run", () => {
  assert.ok(qualifies([], 999));
  const full = Array.from({ length: 10 }, (_, i) => entry("ABC", 100 + i));
  assert.ok(qualifies(full, 108.99));
  assert.ok(!qualifies(full, 109), "tying the slowest is not enough: the earlier run keeps its place");
  assert.ok(!qualifies(full, 200));
  assert.ok(qualifies(full.slice(0, 9), 200));
  assert.ok(qualifies(full.slice(0, 3), 200, 5) && !qualifies(full.slice(0, 5), 200, 5));
});

test("the shared board is used when the API answers", async () => {
  const entries = [entry("ABC", 100), entry("XYZ", 120, 2)];
  const storage = memory(JSON.stringify([entry("LOC", 90)]));
  let asked;
  const fetch = async (url, init) => {
    asked = { url, init };
    return new Response(JSON.stringify({ entries }));
  };
  assert.deepEqual(await fetchBoard({ fetch, storage }), { entries, shared: true });
  assert.equal(asked.url, "/api/junk-run/leaderboard");
  assert.equal(asked.init.method, undefined);
});

test("any failure to reach the shared board falls back to the local one", async () => {
  const local = [entry("LOC", 90)];
  const failures = {
    network: async () => { throw new TypeError("Failed to fetch"); },
    "no fetch": undefined,
    "503": reply(503, { error: "leaderboard unavailable" }),
    "404": reply(404, "not found"),
    "dev server html": reply(200, "<!doctype html><html></html>"),
    "no entries": reply(200, { rows: [] }),
  };
  for (const [name, fetch] of Object.entries(failures)) {
    const result = await fetchBoard({ fetch: fetch ?? null, storage: memory(JSON.stringify(local)) });
    assert.deepEqual(result, { entries: local, shared: false }, name);
  }
  for (const stored of [undefined, "not json", "{}", JSON.stringify([{ initials: "BAD" }, entry("OK", 95)])]) {
    const { entries } = await fetchBoard({ fetch: failures.network, storage: memory(stored) });
    assert.deepEqual(entries, stored?.includes("OK") ? [entry("OK", 95)] : [], String(stored));
  }
  assert.deepEqual(await fetchBoard({ fetch: failures.network, storage: broken }), { entries: [], shared: false }, "a private window");
});

test("a submitted run posts its time, safety and tickets and returns the server's rank", async () => {
  let sent;
  const entries = [entry("ABC", 107.5, 3)];
  const fetch = async (url, init) => {
    sent = { url, init, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ rank: 1, entries }));
  };
  const storage = memory();
  assert.deepEqual(await submitRun(run("abc", 107.504, 82, 3), { fetch, storage }), { rank: 1, entries, shared: true });
  assert.equal(sent.url, "/api/junk-run/leaderboard");
  assert.equal(sent.init.method, "POST");
  assert.deepEqual(sent.body, { initials: "ABC", time: 107.5, safety: 82, infractions: 3 });
  assert.equal(storage.m.size, 0, "a run on the shared board is not also kept locally");
});

test("when the shared board is unreachable, a run goes on the local board in time order", async (t) => {
  t.mock.method(Date.prototype, "toISOString", () => "2026-11-09T13:00:00.000Z");
  const fetch = reply(503, { error: "leaderboard unavailable" });
  const storage = memory();
  const first = await submitRun(run("BBB", 120), { fetch, storage });
  assert.equal(first.rank, 1);
  assert.equal(first.shared, false);
  assert.deepEqual(first.entries, [{ initials: "BBB", time: 120, safety: 100, infractions: 0, clean: true, at: "2026-11-09T13:00:00.000Z" }]);
  assert.equal((await submitRun(run("AAA", 100, 64, 1), { fetch, storage })).rank, 1);
  const tie = await submitRun(run("ccc", 100), { fetch, storage });
  assert.equal(tie.rank, 2, "a tie goes after the earlier run");
  assert.deepEqual(tie.entries.map((e) => [e.initials, e.time, e.safety, e.clean]), [["AAA", 100, 64, false], ["CCC", 100, 100, true], ["BBB", 120, 100, true]]);
  for (let i = 0; i < 9; i++) await submitRun(run("FIL", 101 + i), { fetch, storage });
  const { entries } = await fetchBoard({ fetch, storage });
  assert.equal(entries.length, 10, "only the top ten are kept");
  assert.deepEqual(entries.map((e) => e.time), [100, 100, 101, 102, 103, 104, 105, 106, 107, 108]);
  const slow = await submitRun(run("SLO", 500), { fetch, storage });
  assert.equal(slow.rank, 11, "a run slower than the whole local board ranks just past it");
  assert.ok(!slow.entries.some((e) => e.initials === "SLO"));
  const blocked = await submitRun(run("ZZZ", 50), { fetch, storage: broken });
  assert.deepEqual([blocked.rank, blocked.shared], [1, false], "a private window still gets its rank, just not kept");
});

test("a run the rules refuse is not sent or stored; the board still comes back", async () => {
  let posts = 0;
  const entries = [entry("ABC", 100)];
  const fetch = async (url, init) => {
    if (init?.method === "POST") posts++;
    return new Response(JSON.stringify({ entries }));
  };
  for (const bad of [run("ASS", 100), run("AB", 100), run("ABC", 10), run("ABC", 100, 90, 1.5), run("ABC", 100, 100, 2), run("ABC", 100, 90, 0)]) {
    const result = await submitRun(bad, { fetch, storage: memory() });
    assert.equal(result.rank, null);
    assert.deepEqual(result.entries, entries);
    assert.equal(typeof result.error, "string");
  }
  assert.equal(posts, 0);
});
