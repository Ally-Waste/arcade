// Produces the runtime assets in public/assets from full-resolution sources.
// The phone sets the budget (CLAUDE.md): the whole first load stays under 3 MB.
//
// Inputs
//   tools/.cache/valet-full.glb, tools/.cache/trash-bags-full.glb
//     written by tools/build-assets.mjs (Blender + Meshopt), full textures.
//   tools/source/hdri, tools/source/textures
//     Poly Haven CC0 originals (syferfontein_6d_clear_puresky 1k,
//     concrete_pavement, oak_wood_planks, palm_bark at 1k).
//
// Needs ImageMagick (`brew install imagemagick`) for the HDRI and loose
// textures. The GLB work uses the pinned glTF Transform CLI through npx.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = (command, args) => {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${command} ${args[0]} failed (${result.status})`);
};
const gltf = (...args) =>
  run(process.platform === "win32" ? "npx.cmd" : "npx", ["--yes", "@gltf-transform/cli@4.5.1", ...args]);
const kb = (file) => `${(statSync(path.join(root, file)).size / 1024).toFixed(0)} KB`;
const need = (file) => {
  if (!existsSync(path.join(root, file))) throw new Error(`Missing ${file}. Run tools/build-assets.mjs first.`);
};

mkdirSync(path.join(root, "public/assets/models"), { recursive: true });
mkdirSync(path.join(root, "public/assets/hdri"), { recursive: true });

// Valet: the character is about 250 px tall at the gameplay camera. Diffuse
// maps at 1024 and normal maps at 512 hold every visible detail. The two
// PNG normal maps alone were 2.2 MB.
need("tools/.cache/valet-full.glb");
const valet = "public/assets/models/valet.glb";
const step = "tools/.cache/valet-step.glb";
gltf("resize", "tools/.cache/valet-full.glb", step, "--width", "1024", "--height", "1024");
gltf("resize", step, step, "--width", "512", "--height", "512", "--pattern", "*normal*");
gltf("webp", step, step, "--slots", "baseColorTexture", "--quality", "85", "--effort", "80");
gltf("webp", step, step, "--pattern", "*normal*", "--quality", "90", "--effort", "80");
// Every pass above decodes Meshopt, so compress once more at the end.
gltf("ally-meshopt", step, valet, "--config", "tools/asset-compression.config.mjs");

// Bags: three authored bags carried 114k triangles, and a dozen are on screen
// at once. A tenth of the vertices keeps the gathered-neck silhouette.
need("tools/.cache/trash-bags-full.glb");
const bagsStep = "tools/.cache/trash-bags-step.glb";
gltf("simplify", "tools/.cache/trash-bags-full.glb", bagsStep, "--ratio", "0.1", "--error", "0.004");
gltf("meshopt", bagsStep, "public/assets/models/trash-bags.glb");

// HDRI: it only feeds the prefiltered environment map, which blurs it anyway.
run("magick", [
  "tools/source/hdri/syferfontein_6d_clear_puresky_1k.hdr",
  "-resize",
  "256x128!",
  "public/assets/hdri/sky.hdr",
]);

// Tiled ground and wood surfaces: 512 lossy is indistinguishable at a 2x
// repeat on a phone and reads fine on the booth TV.
for (const set of readdirSync(path.join(root, "tools/source/textures"))) {
  mkdirSync(path.join(root, "public/assets/textures", set), { recursive: true });
  for (const file of readdirSync(path.join(root, "tools/source/textures", set))) {
    // world-kit.js tints the pavement with a flat colour and never loads its diffuse map.
    if (set === "concrete_pavement" && file === "diff.webp") continue;
    const quality = file.startsWith("nor") ? "88" : "82";
    run("magick", [
      `tools/source/textures/${set}/${file}`,
      "-resize",
      "512x512",
      "-quality",
      quality,
      "-define",
      "webp:method=6",
      `public/assets/textures/${set}/${file}`,
    ]);
  }
}

console.log(`valet ${kb(valet)}, bags ${kb("public/assets/models/trash-bags.glb")}, sky ${kb("public/assets/hdri/sky.hdr")}`);
