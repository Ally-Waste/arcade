import test from "node:test";
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { TRACKS, intensity, stemGains } from "../src/game/music-tracks.js";

test("a fresh run plays only the base groove", () => {
  assert.deepEqual(stemGains(intensity(12, 1)), [1, 0, 0]);
});

test("top speed alone brings in the lead but only a third of the full layer", () => {
  const [base, lift, full] = stemGains(intensity(25, 1));
  assert.equal(base, 1);
  assert.equal(lift, 1);
  assert.ok(full > 0.3 && full < 0.4);
});

test("a ×2 multiplier at top speed completes the full layer, and a hit takes it away", () => {
  assert.equal(stemGains(intensity(25, 2))[2], 1);
  assert.ok(stemGains(intensity(25, 1))[2] < 0.5);
});

test("a high multiplier brings the lead in before top speed", () => {
  assert.equal(stemGains(intensity(12, 1))[1], 0);
  assert.equal(stemGains(intensity(12, 5))[1], 1);
});

test("every track ships in both formats within the 1.2 MB music budget", () => {
  for (const format of ["ogg", "m4a"]) {
    const bytes = Object.keys(TRACKS).reduce(
      (sum, name) => sum + statSync(new URL(`../public/assets/audio/${name}.${format}`, import.meta.url)).size,
      0,
    );
    assert.ok(bytes <= 1_200_000, `${format} music is ${bytes} bytes`);
  }
});
