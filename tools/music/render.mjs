// Renders the soundtrack pieces to WAV, then encodes them with ffmpeg.
//   node tools/music/render.mjs [--wav-dir DIR] [piece ...]
// Pieces: preview-a, sting-a (default: all).
import { mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { writeWav, SR } from "./dsp.mjs";
import * as A from "./candidate-a.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const PIECES = {
  "preview-a": A.preview,
  "sting-a": A.sting,
};

const args = process.argv.slice(2);
const wavFlag = args.indexOf("--wav-dir");
const wavDir = wavFlag >= 0 ? resolve(args.splice(wavFlag, 2)[1]) : join(root, "tools/.cache/music");
const names = args.length ? args : Object.keys(PIECES);
const outDir = join(root, "docs/design/audio");
mkdirSync(wavDir, { recursive: true });
mkdirSync(outDir, { recursive: true });
const ffmpeg = process.env.FFMPEG ?? "ffmpeg";

for (const name of names) {
  const started = performance.now();
  const buf = PIECES[name]();
  const wav = join(wavDir, `${name}.wav`);
  writeWav(wav, buf);
  const mp3 = join(outDir, `${name}.mp3`);
  execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-i", wav, "-codec:a", "libmp3lame", "-b:a", "192k", mp3]);
  const secs = (buf[0].length / SR).toFixed(1);
  console.log(`${name}: ${secs} s, rendered in ${((performance.now() - started) / 1000).toFixed(1)} s -> ${mp3}`);
}
