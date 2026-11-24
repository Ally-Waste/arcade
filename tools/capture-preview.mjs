// Records a game playing itself and writes its gallery card media:
// public/previews/<slug>.{av1.mp4,h264.mp4,webp}. The game's largest canvas
// is recorded in a headed Chrome through MediaRecorder, then ffmpeg crops it
// to the card's 16:10, cross-fades the tail into the head so the loop has no
// cut, and encodes AV1 for browsers that decode it and H.264 for the rest.
// The poster is the loop's first frame, so the video takes over from it
// without a jump.
//
//   node tools/capture-preview.mjs breezeway-rush
//   node tools/capture-preview.mjs junk-run --start "#start" --query autoplay=1
//   node tools/capture-preview.mjs breezeway-rush --url http://127.0.0.1:5391/
//
// Flags: --start <selector> clicked once enabled (default #play-button),
// --query (default autopilot=1), --warmup seconds of play before recording
// (default 5), --seconds of loop (default 5), --fade (default 0.6),
// --size (default 960x600), --crf-av1 (default 46), --crf-h264 (default 30).
// Needs ffmpeg with libsvtav1 and libx264 (FFMPEG overrides the binary).

import { spawn } from "node:child_process";
import { mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { serveBuild } from "./serve-build.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const args = process.argv.slice(2);
const slug = args[0];
if (!slug || slug.startsWith("--")) throw new Error("usage: node tools/capture-preview.mjs <slug> [flags]");
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const start = flag("start", "#play-button");
const query = flag("query", "autopilot=1");
const warmup = Number(flag("warmup", 5));
const seconds = Number(flag("seconds", 5));
const fade = Number(flag("fade", 0.6));
const [width, height] = flag("size", "960x600").split("x").map(Number);
const ffmpeg = process.env.FFMPEG || "ffmpeg";

const cache = path.resolve("tools/.cache/preview", slug);
const out = path.resolve("public/previews");
await rm(cache, { recursive: true, force: true });
await mkdir(cache, { recursive: true });
await mkdir(out, { recursive: true });

const server = flag("url") ? null : await serveBuild();
const base = flag("url") ?? server.url;
const browser = await chromium.launch({
  channel: "chrome",
  headless: false,
  args: ["--window-size=1440,900", "--mute-audio", "--autoplay-policy=no-user-gesture-required"],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true });
const page = await context.newPage();
page.on("pageerror", (e) => console.error("page error:", e.message));

await page.goto(`${base}${slug}/?${query}`, { waitUntil: "load" });
await page.waitForFunction((s) => document.querySelector(s) && !document.querySelector(s).disabled, start, {
  timeout: 120000,
});
await page.waitForTimeout(1500);
await page.click(start);
await page.waitForTimeout(warmup * 1000);

const recorded = page.waitForEvent("download", { timeout: (seconds + fade + 30) * 1000 });
await page.evaluate((ms) => {
  const canvas = [...document.querySelectorAll("canvas")].sort((a, b) => b.width * b.height - a.width * a.height)[0];
  const recorder = new MediaRecorder(canvas.captureStream(60), {
    mimeType: "video/webm;codecs=vp9",
    videoBitsPerSecond: 40e6,
  });
  const chunks = [];
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.onstop = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(chunks, { type: "video/webm" }));
    a.download = "raw.webm";
    a.click();
  };
  recorder.start();
  setTimeout(() => recorder.stop(), ms);
}, (seconds + fade + 0.5) * 1000);
const raw = path.join(cache, "raw.webm");
await (await recorded).saveAs(raw);

// Output frame t < seconds - fade is source t + fade. Over the last `fade`
// seconds the source dissolves into its own first `fade` seconds, which end
// exactly where the output began.
const frame = `fps=30,crop='min(iw,ih*${width}/${height})':'min(ih,iw*${height}/${width})',scale=${width}:${height}:flags=lanczos,setsar=1`;
const loop = `[0:v]${frame},split[a][b];[a]trim=start=${fade}:duration=${seconds},setpts=PTS-STARTPTS[body];[b]trim=duration=${fade},setpts=PTS-STARTPTS[head];[body][head]xfade=transition=fade:duration=${fade}:offset=${seconds - fade},format=yuv420p`;
const encode = (file, codec) => ffmpegRun(["-i", raw, "-filter_complex", loop, "-an", ...codec, path.join(out, file)]);
const mp4 = ["-movflags", "+faststart", "-g", "150"];
await encode(`${slug}.av1.mp4`, ["-c:v", "libsvtav1", "-crf", flag("crf-av1", "46"), "-preset", "4", ...mp4]);
await encode(`${slug}.h264.mp4`, ["-c:v", "libx264", "-crf", flag("crf-h264", "30"), "-preset", "veryslow", "-profile:v", "high", "-level:v", "4.0", ...mp4]);
const still = path.join(cache, "poster.png");
await ffmpegRun(["-i", path.join(out, `${slug}.h264.mp4`), "-frames:v", "1", still]);

// ffmpeg here may lack a WebP encoder; Chrome has one.
const png = (await readFile(still)).toString("base64");
const webp = await page.evaluate(async (data) => {
  const img = new Image();
  img.src = `data:image/png;base64,${data}`;
  await img.decode();
  const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
  c.getContext("2d").drawImage(img, 0, 0);
  const blob = await new Promise((r) => c.toBlob(r, "image/webp", 0.82));
  const reader = new FileReader();
  const loaded = new Promise((r) => (reader.onload = r));
  reader.readAsDataURL(blob);
  await loaded;
  return reader.result.split(",")[1];
}, png);
await writeFile(path.join(out, `${slug}.webp`), Buffer.from(webp, "base64"));
await browser.close();
server?.close();

for (const ext of ["webp", "av1.mp4", "h264.mp4"]) {
  const file = path.join(out, `${slug}.${ext}`);
  console.log(`${path.relative(process.cwd(), file)}  ${Math.round((await stat(file)).size / 1024)} KB`);
}

function ffmpegRun(ffArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(ffmpeg, ["-y", "-hide_banner", "-loglevel", "error", ...ffArgs], {
      stdio: "inherit",
      env: { ...process.env, SVT_LOG: "1" },
    });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}
