// The personal best: the fastest finished run's time and its splits (the stopwatch at each stop, then the finish),
// kept per viewer in localStorage. A run's splits are compared with the best run's, so green means ahead of it.

const KEY = "junk-run-record";

// record: { time, splits } or null. Returns null for anything that is not a whole record.
export function parseRecord(text) {
  try {
    const r = JSON.parse(text);
    return Number.isFinite(r?.time) && Array.isArray(r.splits) && r.splits.every(Number.isFinite) ? { time: r.time, splits: r.splits } : null;
  } catch {
    return null;
  }
}

// s ahead (negative) or behind (positive) the record at split i, or null with nothing to compare.
export const splitDelta = (record, i, split) => (record && Number.isFinite(record.splits[i]) ? split - record.splits[i] : null);

export const isBest = (record, time) => !record || time < record.time;

export function loadRecord(storage = globalThis.localStorage) {
  try {
    return parseRecord(storage.getItem(KEY));
  } catch {
    return null;
  }
}

export function saveRecord(record, storage = globalThis.localStorage) {
  try {
    storage.setItem(KEY, JSON.stringify(record));
  } catch {}
}

// 83.456 → "1:23.45"; under a minute "57.80".
export function formatTime(s) {
  const cs = Math.floor(Math.max(0, s) * 100 + 1e-6);
  const m = Math.floor(cs / 6000);
  const rest = cs % 6000;
  const sec = String(Math.floor(rest / 100)).padStart(m ? 2 : 1, "0");
  return `${m ? `${m}:` : ""}${sec}.${String(rest % 100).padStart(2, "0")}`;
}

// −0.83 → "−0.83", 1.2 → "+1.20".
export const formatDelta = (d) => `${d < 0 ? "−" : "+"}${Math.abs(d).toFixed(2)}`;
