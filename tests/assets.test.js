import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
function document(name) {
  const b = readFileSync(
    new URL(`../public/assets/models/${name}.glb`, import.meta.url),
  );
  assert.equal(b.readUInt32LE(0), 0x46546c67);
  assert.equal(b.readUInt32LE(8), b.length);
  return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
}
test("deployed squirrel retains skin, both locomotion gaits, gameplay and title clips, look-at eye joints and blinking morph targets", () => {
  const d = document("squirrel");
  assert.ok(d.skins.length > 0);
  assert.deepEqual(d.animations.map((a) => a.name).sort(), [
    "Idle",
    "Jog",
    "Jump",
    "Run",
    "Slide",
    "Wave",
  ]);
  for (const clip of d.animations) {
    assert.ok(clip.channels.length > 10);
    assert.ok(clip.samplers.every((s) => d.accessors[s.input].max[0] > 0));
  }
  assert.ok(d.meshes.some((m) => m.extras?.targetNames?.includes("Blink")));
  assert.ok(d.extensionsRequired.includes("EXT_meshopt_compression"));
  const joints = new Set(d.skins.flatMap((skin) => skin.joints));
  for (const name of ["spine", "forearm_R", "hand_R", "foot_L", "foot_R", "eye_L", "eye_R"])
    assert.ok(
      d.nodes.some((node, index) => node.name === name && joints.has(index)),
    );
});
test("Snow adaptation retains attribution, safety vest, embedded textures and game attachment joints", () => {
  const d = document("valet");
  assert.match(d.asset.copyright, /Snow Rig.*Blender Foundation/);
  assert.ok(d.nodes.some((node) => node.name === "Ally_safety_vest"));
  assert.ok(d.images.length > 0);
  assert.ok(d.images.every((image) => image.bufferView !== undefined));
  const joints = new Set(d.skins.flatMap((skin) => skin.joints));
  for (const name of ["hand_R", "foot_L", "foot_R"])
    assert.ok(
      d.nodes.some((node, index) => node.name === name && joints.has(index)),
    );
});
test("bag asset provides three distinct roots, packed materials, and compression", () => {
  const d = document("trash-bags");
  for (const name of ["Bag_Tall", "Bag_Full", "Bag_Leaning"])
    assert.ok(d.nodes.some((n) => n.name === name));
  assert.ok(d.images.every((image) => image.bufferView !== undefined));
  assert.ok(d.materials.some((m) => m.normalTexture));
  assert.ok(d.extensionsRequired.includes("EXT_meshopt_compression"));
});
for (const name of ["squirrel", "valet"])
  test(`deformed ${name} clears the floor/barrier and pushes backward during run contact`, () => {
    execFileSync(
      process.execPath,
      [
        fileURLToPath(new URL("../tools/audit-character.mjs", import.meta.url)),
        fileURLToPath(new URL(`../public/assets/models/${name}.glb`, import.meta.url)),
      ],
      { stdio: "pipe" },
    );
  });
