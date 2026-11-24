import test from "node:test";
import assert from "node:assert/strict";
import config from "../leaderboard.config.js";
import { fetchBoard, qualifies, submitRun } from "../src/leaderboard.js";

const memory = () => {
  const m = new Map();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};
const down = async () => { throw new TypeError("Failed to fetch"); };

test("Junk Run's board is the ten fastest times; a run checks its time, safety and infractions", () => {
  assert.deepEqual(config.boards, { main: { order: "asc", size: 10 } });
  assert.deepEqual(config.check("main", { score: 107.504, details: { safety: 82, infractions: 3 } }), { score: 107.5, details: { safety: 82, infractions: 3 } });
  for (const [score, details] of [[10, { safety: 100, infractions: 0 }], [100, { safety: 90, infractions: 0 }], [100, { safety: 100, infractions: 2 }], [100, { safety: 90, infractions: 1.5 }], [100, {}]])
    assert.ok(config.check("main", { score, details }).error, JSON.stringify([score, details]));
});

test("a run goes to /api/leaderboard/junk-run/main as a score with its details, and comes back as runs", async () => {
  let sent;
  const fetch = async (url, init) => {
    if (init?.method === "POST") sent = { url, body: JSON.parse(init.body) };
    return new Response(JSON.stringify({ rank: 1, entries: [{ rank: 1, name: "ABC", score: 107.5, details: { safety: 82, infractions: 3 }, at: "t" }] }), { status: 201 });
  };
  const r = await submitRun({ initials: "abc", time: 107.504, safety: 82, infractions: 3 }, { fetch, storage: memory() });
  assert.equal(sent.url, "/api/leaderboard/junk-run/main");
  assert.deepEqual({ ...sent.body, clientId: undefined }, { name: "ABC", score: 107.5, details: { safety: 82, infractions: 3 }, clientId: undefined });
  assert.deepEqual([r.rank, r.shared], [1, true]);
  assert.deepEqual(r.entries, [{ initials: "ABC", time: 107.5, safety: 82, infractions: 3, clean: false, at: "t" }]);
});

test("offline, runs are kept and ranked on this browser's board, fastest first", async () => {
  const storage = memory();
  await submitRun({ initials: "BBB", time: 120, safety: 100, infractions: 0 }, { fetch: down, storage });
  const r = await submitRun({ initials: "AAA", time: 100, safety: 64, infractions: 4 }, { fetch: down, storage });
  assert.deepEqual([r.rank, r.shared], [1, false]);
  const { entries } = await fetchBoard({ fetch: down, storage });
  assert.deepEqual(entries.map((e) => [e.initials, e.time, e.clean]), [["AAA", 100, false], ["BBB", 120, true]]);
  assert.ok(qualifies(entries, 500) && !qualifies(Array.from({ length: 10 }, (_, i) => ({ time: 100 + i })), 109));
});
