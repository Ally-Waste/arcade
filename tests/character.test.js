import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { CHARACTERS, characterName } from "../src/game/character.js";

test("a stored character setting keeps a known model and falls back to the squirrel otherwise", () => {
  assert.equal(characterName("valet"), "valet");
  assert.equal(characterName("squirrel"), "squirrel");
  for (const value of [undefined, null, "", "Valet", "dragon", "toString", "__proto__", 1, {}])
    assert.equal(characterName(value), "squirrel");
});
test("every character choice loads a deployed model", () => {
  for (const { url } of Object.values(CHARACTERS))
    assert.ok(existsSync(new URL(`../public${url}`, import.meta.url)), url);
});
