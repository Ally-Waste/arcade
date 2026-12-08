import test from "node:test";
import assert from "node:assert/strict";
import { formatDelta, formatTime, isBest, loadRecord, parseRecord, saveRecord, splitDelta } from "../src/records.js";

const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) };
};

test("the stopwatch reads minutes, seconds and hundredths", () => {
  assert.equal(formatTime(0), "0.00");
  assert.equal(formatTime(57.8), "57.80");
  assert.equal(formatTime(83.456), "1:23.45");
  assert.equal(formatTime(600.009), "10:00.00");
  assert.equal(formatDelta(-0.834), "−0.83");
  assert.equal(formatDelta(1.2), "+1.20");
});

test("a split is compared with the best run's split at the same stop: negative is ahead", () => {
  const record = { time: 100, splits: [15, 40, 60, 75, 90, 100] };
  assert.ok(Math.abs(splitDelta(record, 1, 39.2) - -0.8) < 1e-9);
  assert.ok(Math.abs(splitDelta(record, 5, 101.5) - 1.5) < 1e-9);
  assert.equal(splitDelta(null, 0, 12), null, "a first run has nothing to compare");
  assert.equal(splitDelta({ time: 9, splits: [] }, 2, 12), null);
});

test("a run is a new best only when it is faster, and the first finished run always is", () => {
  assert.ok(isBest(null, 140));
  assert.ok(isBest({ time: 110, splits: [] }, 109.99));
  assert.ok(!isBest({ time: 110, splits: [] }, 110));
  assert.ok(!isBest({ time: 110, splits: [] }, 120));
});

test("the personal best survives a reload, and anything else in storage is ignored", () => {
  const storage = memory();
  assert.equal(loadRecord(storage), null);
  saveRecord({ time: 101.25, splits: [14, 38, 57, 70, 85, 101.25] }, storage);
  assert.deepEqual(loadRecord(storage), { time: 101.25, splits: [14, 38, 57, 70, 85, 101.25] });
  for (const junk of ["12345", "{}", '{"time":"fast","splits":[]}', "not json", '{"time":90,"splits":[1,"x"]}']) assert.equal(parseRecord(junk), null, junk);
  const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.equal(loadRecord(broken), null);
  saveRecord({ time: 1, splits: [1] }, broken);
});
