// Development-only source preparation. The website never downloads authoring files.
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const directory = path.join(root, "tools/.cache/snow");
const archive = path.join(directory, "snow-v4.zip");
const expected =
  "98d58ef3a07083ede14140bc462cccb55d317062846aa0eb652d2e4a7ac422a6";
mkdirSync(directory, { recursive: true });
if (!existsSync(archive)) {
  console.log(
    "Downloading the official Snow v4 authoring archive (106 MB, CC BY 4.0).",
  );
  const response = await fetch(
    "https://studio.blender.org/download-source/files/ba/0f/ba0fe6d810333b1d73c1c359e4dc03cb-6.zip",
  );
  if (!response.ok) throw new Error(`Snow download failed: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== expected)
    throw new Error(
      "Snow archive changed; review the source before updating its checksum.",
    );
  writeFileSync(archive, bytes);
}
if (
  createHash("sha256").update(readFileSync(archive)).digest("hex") !== expected
)
  throw new Error("Snow source checksum does not match the reviewed release.");
if (!existsSync(path.join(directory, "Snow/snow_v4.2.blend"))) {
  const result = spawnSync("unzip", ["-q", archive, "-d", directory], {
    stdio: "inherit",
  });
  if (result.status !== 0)
    throw new Error("Could not extract Snow. Install unzip and retry.");
}
copyFileSync(
  path.join(root, "tools/snow-logo.png"),
  path.join(directory, "ally-logo.png"),
);
console.log("Snow v4 source ready. Attribution: public/SNOW-LICENSE.txt.");
