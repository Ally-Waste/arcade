// Rasterizes the vest logo parts from public/ally-logo.svg for the character
// builds. The first path of the lockup is the leaf mark; the rest spell the
// wordmark. Each part is written trimmed, white, with coverage in alpha, far
// above texture resolution so tools/vest_logo.py can area-average it into
// antialiased texels. Needs ImageMagick, like tools/slim-assets.mjs.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "tools/.cache/vest-logo");
const svg = readFileSync(path.join(root, "public/ally-logo.svg"), "utf8");
const viewBox = svg.match(/viewBox="([^"]+)"/)[1];
const [mark, ...wordmark] = svg.match(/<path\b[^>]*\/>/g);
mkdirSync(out, { recursive: true });
for (const [name, paths] of [["mark", [mark]], ["wordmark", wordmark]]) {
  const source = path.join(out, `${name}.svg`);
  writeFileSync(source, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${paths.join("")}</svg>`);
  const result = spawnSync(
    "magick",
    ["-background", "none", "-density", "800", source, "-trim", "+repage", path.join(out, `${name}.png`)],
    { stdio: "inherit" },
  );
  if (result.status !== 0) throw new Error(`magick failed rasterizing the ${name} (${result.status})`);
}
console.log("Vest logo masks ready in tools/.cache/vest-logo.");
