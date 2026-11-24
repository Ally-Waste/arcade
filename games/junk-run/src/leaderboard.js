// The leaderboard as the game sees it: the shared board from the worker when it answers, otherwise a board kept in this
// browser's localStorage (the Vite dev server has no worker, and a booth can lose its network). Either way the caller
// gets the same shape, with shared saying which board it is.
import { BOARD_SIZE, checkRun, isAllowedInitials } from "./leaderboard-rules.js";

export { isAllowedInitials };

const API = "/api/junk-run/leaderboard";
const KEY = "junk-run-board";
// A hung request should not hold the results screen; past this the local board is shown instead.
const TIMEOUT = 5000;

// Typed text → what the initials entry shows: uppercase letters only, at most three.
export const cleanInitials = (text) => String(text ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3);

// Whether a run of this time would make a board of this size: a free place, or faster than its slowest run.
export const qualifies = (entries, time, size = BOARD_SIZE) =>
  entries.length < size || time < Math.max(...entries.map((e) => e.time));

const isEntry = (e) => typeof e?.initials === "string" && Number.isFinite(e.time) && Number.isInteger(e.safety) && Number.isInteger(e.infractions);

const signal = () => globalThis.AbortSignal?.timeout?.(TIMEOUT);

async function request(fetch, init) {
  const response = await fetch(API, { ...init, signal: signal() });
  if (!response.ok) throw new Error(`leaderboard ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data?.entries)) throw new Error("leaderboard: no entries");
  return { ...data, entries: data.entries.filter(isEntry) };
}

function loadLocal(storage) {
  try {
    const entries = JSON.parse(storage.getItem(KEY));
    return Array.isArray(entries) ? entries.filter(isEntry) : [];
  } catch {
    return [];
  }
}

function saveLocal(storage, entries) {
  try {
    storage.setItem(KEY, JSON.stringify(entries));
  } catch {}
}

export async function fetchBoard({ fetch = globalThis.fetch, storage = globalThis.localStorage } = {}) {
  try {
    const { entries } = await request(fetch, { headers: { Accept: "application/json" } });
    return { entries, shared: true };
  } catch {
    return { entries: loadLocal(storage), shared: false };
  }
}

// run: { initials, time, safety, infractions }. Returns { rank, entries, shared }. A run the rules refuse is not
// stored anywhere; the board comes back with rank null and the reason in error.
export async function submitRun(run, { fetch = globalThis.fetch, storage = globalThis.localStorage } = {}) {
  const { run: checked, error } = checkRun(run);
  if (error) return { ...(await fetchBoard({ fetch, storage })), rank: null, error };
  try {
    const { rank, entries } = await request(fetch, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(checked),
    });
    return { rank, entries, shared: true };
  } catch {
    return { ...insertLocal(storage, checked), shared: false };
  }
}

// Only the top runs are kept locally, so a run slower than all of them ranks just past the board.
function insertLocal(storage, run) {
  const board = loadLocal(storage).sort((a, b) => a.time - b.time);
  const rank = board.filter((e) => e.time <= run.time).length + 1;
  board.splice(rank - 1, 0, { ...run, clean: run.infractions === 0, at: new Date().toISOString() });
  const entries = board.slice(0, BOARD_SIZE);
  saveLocal(storage, entries);
  return { rank, entries };
}
