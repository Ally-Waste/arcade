// Feasibility prototype: builds public/assets/models/squirrel.glb with the
// same Blender export and Meshopt step as the valet. The valet pipeline is untouched.
import { spawnSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const blender =
  process.env.ALLY_BLENDER_BIN ??
  (process.platform === "darwin" ? "/Applications/Blender.app/Contents/MacOS/Blender" : "blender");
const run = (command, args, env = {}) => {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit", env: { ...process.env, ...env } });
  if (result.status !== 0) throw new Error(`${command} failed (${result.status})`);
};
mkdirSync(path.join(root, "tools/.cache"), { recursive: true });
run(process.execPath, ["tools/vest-logo.mjs"]);
const built = "tools/.cache/squirrel-built.glb",
  out = "public/assets/models/squirrel.glb";
run(blender, ["--background", "--factory-startup", "--python", "tools/build_squirrel.py"], { ALLY_CHARACTER_OUT: path.join(root, built) });
run(process.platform === "win32" ? "npx.cmd" : "npx", [
  "--yes", "@gltf-transform/cli@4.5.1", "ally-meshopt", built, out, "--config", "tools/asset-compression.config.mjs",
]);
console.log(`squirrel ${(statSync(path.join(root, out)).size / 1024).toFixed(0)} KB`);
