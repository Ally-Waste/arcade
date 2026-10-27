import test from "node:test";
import assert from "node:assert/strict";
import { resolveSettings } from "../src/game/settings.js";

const phone = { muted: false, quality: "low", motion: true, character: "squirrel" };
const desktop = { ...phone, quality: "high" };
const reducedMotion = { ...phone, motion: false };

test("a phone with an old record saved while the default was cinematic starts on the phone tier", () => {
  const { values, chosen } = resolveSettings({ muted: false, quality: "high", motion: true }, phone);
  assert.equal(values.quality, "low");
  assert.equal(chosen.quality, undefined);
});
test("a phone whose player chose cinematic keeps it", () => {
  const { values, chosen } = resolveSettings({ chosen: { quality: "high" } }, phone);
  assert.equal(values.quality, "high");
  assert.equal(chosen.quality, "high");
});
test("unchosen settings follow the device", () => {
  assert.deepEqual(resolveSettings({ chosen: { muted: true } }, desktop).values, { ...desktop, muted: true });
  assert.deepEqual(resolveSettings({ chosen: {} }, reducedMotion).values, reducedMotion);
  assert.deepEqual(resolveSettings({ muted: false, quality: "high", motion: true }, reducedMotion).values, reducedMotion);
});
test("unknown or malformed saved values fall back to the device defaults", () => {
  for (const saved of [undefined, null, "high", 3, [], {}, { chosen: null }, { chosen: [] }])
    assert.deepEqual(resolveSettings(saved, phone), { values: phone, chosen: {} }, JSON.stringify(saved));
  const { values, chosen } = resolveSettings(
    { chosen: { quality: "ultra", motion: "yes", muted: 1, character: "dragon", extra: true } },
    phone,
  );
  assert.deepEqual(values, phone);
  assert.deepEqual(chosen, {});
});
test("an old record keeps the choices no build ever saved on its own", () => {
  const { values } = resolveSettings({ muted: true, quality: "auto", motion: false, character: "valet" }, desktop);
  assert.deepEqual(values, { muted: true, quality: "auto", motion: false, character: "valet" });
  assert.equal(resolveSettings({ quality: "low" }, desktop).values.quality, "high");
});
test("the character setting keeps a known model and falls back to the squirrel", () => {
  assert.equal(resolveSettings({ chosen: { character: "valet" } }, phone).values.character, "valet");
  assert.equal(resolveSettings({ character: "valet" }, phone).values.character, "valet");
  for (const character of ["dragon", "toString", "__proto__", "Valet", 1])
    assert.equal(resolveSettings({ chosen: { character } }, phone).values.character, "squirrel");
});
