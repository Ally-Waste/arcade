// Builds the bin's logo mask, public/assets/textures/bin-logo.png, from the
// high-resolution masks tools/vest-logo.mjs rasterizes. The leaf mark goes in
// red and the wordmark in green, area-averaged down so the edges stay
// antialiased. Placement comes from BIN in src/game/waste-bin.js; colours are
// applied at runtime, so only a size or layout change needs this rerun.
// Needs ImageMagick, like tools/slim-assets.mjs.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { logoLayout, LOGO_SIZE } from "../src/game/waste-bin.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const run = (command, args) => {
  const result = spawnSync(command, args, { cwd: root, stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${command} failed (${result.status})`);
};
run(process.execPath, ["tools/vest-logo.mjs"]);
const masks = "tools/.cache/vest-logo";
const aspect = (file) => {
  const result = spawnSync("magick", ["identify", "-format", "%w %h", path.join(root, masks, file)], { encoding: "utf8" });
  const [w, h] = result.stdout.split(" ").map(Number);
  return w / h;
};
const layout = logoLayout({ mark: aspect("mark.png"), wordmark: aspect("wordmark.png") });
const channel = (part) => {
  const blank = ["-size", `${LOGO_SIZE}x${LOGO_SIZE}`, "xc:black"];
  if (!part) return ["(", ...blank, ")"];
  const { file, x, y, w, h } = part;
  return [
    "(", ...blank,
    "(", path.join(masks, file), "-alpha", "extract", "-filter", "Box", "-resize", `${w}x${h}!`, ")",
    "-geometry", `+${x}+${y}`, "-compose", "over", "-composite",
    ")",
  ];
};
const out = "public/assets/textures/bin-logo.png";
run("magick", [
  ...channel({ file: "mark.png", ...layout.mark }),
  ...channel(layout.wordmark && { file: "wordmark.png", ...layout.wordmark }),
  ...channel(null),
  "-combine",
  "-define", "png:color-type=2",
  "-depth", "8",
  "-strip",
  out,
]);
console.log(`Bin logo mask written to ${out}.`);
