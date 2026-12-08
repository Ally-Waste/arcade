import { spawnSync } from "node:child_process";
import { mkdirSync, renameSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const blender =
  process.env.ALLY_BLENDER_BIN ??
  (process.platform === "darwin"
    ? "/Applications/Blender.app/Contents/MacOS/Blender"
    : "blender");
const run = (command, args) => {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit" });
  if (result.status !== 0)
    throw new Error(`${command} failed (${result.status})`);
};
mkdirSync(path.join(root, "tools/.cache"), { recursive: true });
run(process.execPath, ["tools/prepare-snow.mjs"]);
run(process.execPath, ["tools/vest-logo.mjs"]);
run(process.execPath, ["tools/bin-logo.mjs"]);
for (const [script, name] of [
  ["build_snow.py", "valet"],
  ["build_bags.py", "trash-bags"],
]) {
  run(blender, ["--background", "--python", `tools/${script}`]);
  // The Blender scripts export straight to the runtime path; the compressed
  // full-resolution copy moves to the cache and slim-assets writes the
  // runtime file back.
  const target = `public/assets/models/${name}.glb`,
    compressed = `tools/.cache/${name}-compressed.glb`;
  if (name === "valet") {
    const textured = "tools/.cache/valet-textures.glb";
    run(process.platform === "win32" ? "npx.cmd" : "npx", [
      "--yes",
      "@gltf-transform/cli@4.5.1",
      "webp",
      target,
      textured,
      "--lossless",
      "true",
      "--slots",
      "baseColorTexture",
    ]);
    renameSync(path.join(root, textured), path.join(root, target));
  }
  run(process.platform === "win32" ? "npx.cmd" : "npx", [
    "--yes",
    "@gltf-transform/cli@4.5.1",
    name === "valet" ? "ally-meshopt" : "meshopt",
    target,
    compressed,
    ...(name === "valet" ? ["--config", "tools/asset-compression.config.mjs"] : []),
  ]);
  // Full-resolution build. tools/slim-assets.mjs makes the runtime copy.
  renameSync(path.join(root, compressed), path.join(root, `tools/.cache/${name}-full.glb`));
}
run(process.execPath, ["tools/slim-assets.mjs"]);
