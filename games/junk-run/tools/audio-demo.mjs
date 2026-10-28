// Records a minute of Junk Run as a player hears it, from the page's own master output, and checks the audio rules
// on the way: nothing before the first key, the title loop on it, the countdown, the stems on the go, the pause
// duck, the tension layer and the clock ticks, the result sting, and mute.
//
//   node games/junk-run/tools/audio-demo.mjs [--out dir] [--seconds 60] [--no-build] [--url https://…/junk-run/]
//
// The drive is the autopilot from autopilot.mjs, with a handbrake slide, a pause and two honks scripted in. To fit
// the end of a shift into the minute, the clock is cut to 11 s at 44 s into the recording, and again if a stop buys time back. Writes demo-run.wav and
// demo-run.mp3 to --out and prints a JSON summary with the loudness.
import { execFileSync, spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { createPilot, plan } from "./autopilot.mjs";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const out = path.resolve(flag("out", "tools/.cache/junk-run-audio"));
const seconds = Number(flag("seconds", 63));
await mkdir(out, { recursive: true });

let server = null;
let base = flag("url");
if (!base) {
  const vite = path.resolve("node_modules/vite/bin/vite.js");
  if (!args.includes("--no-build")) execFileSync(process.execPath, [vite, "build", "--logLevel", "error", "--config", "games/junk-run/vite.config.js"], { stdio: "inherit" });
  const port = 4400 + Math.floor(Math.random() * 200);
  server = spawn(process.execPath, [vite, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: "ignore" });
  base = `http://127.0.0.1:${port}/junk-run/`;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
}

const browser = await chromium.launch({ channel: "chrome", headless: false, args: ["--window-size=1280,800"] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on("console", (m) => (m.type() === "error" || m.type() === "warning") && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
const checks = [];
const check = (ok, what, detail) => {
  checks.push({ ok: Boolean(ok), what, ...(detail === undefined ? {} : { detail }) });
  console.log(`${ok ? "PASS" : "FAIL"} ${what}${detail === undefined ? "" : `  ${JSON.stringify(detail)}`}`);
};
const audio = () => page.evaluate(() => __junk.audio.snapshot());
const wait = (ms) => page.waitForTimeout(ms);

await page.goto(base);
await page.waitForFunction(() => window.__junk?.ready, null, { timeout: 90000 });
await page.evaluate(() => localStorage.removeItem("junk-run-muted"));
await wait(1500);
const audioRequests = [];
page.on("request", (r) => /\.(ogg|m4a)$/.test(new URL(r.url()).pathname) && audioRequests.push(r.url()));
await wait(500);
const before = await audio();
check(before.state === "none" && audioRequests.length === 0, "no audio context and no music fetched before the first key", before.state);

// The first key: a honk on the title.
await page.keyboard.down("KeyH");
await wait(350);
await page.keyboard.up("KeyH");
await page.waitForFunction(() => __junk.audio.snapshot().music?.scene === "title", null, { timeout: 20000 });
const unlocked = await audio();
check(unlocked.state === "running" && unlocked.unlockedBy === "key KeyH", "the first key starts the context and the title loop", unlocked.unlockedBy);
await page.waitForFunction(() => __junk.audio.snapshot().music.loaded.length >= 9, null, { timeout: 30000 });
await page.evaluate(() => __junk.audio.record());
const t0 = Date.now();
const at = () => (Date.now() - t0) / 1000;
await wait(5000);
await page.keyboard.down("KeyH");
await wait(180);
await page.keyboard.up("KeyH");
await wait(120);
await page.keyboard.down("KeyH");
await wait(420);
await page.keyboard.up("KeyH");
await wait(1500);
await page.keyboard.press("Enter");
await wait(1000);
check((await audio()).music.scene === "countdown", "Enter closes the title down behind the countdown");
await page.waitForFunction(() => __junk.run.phase === "driving", null, { timeout: 10000 });
await wait(300);
const go = await audio();
check(go.music.scene === "run" && go.music.voices.length === 4 && go.music.voices[0].name === "base", "the four stems start on the go", go.music.voices.map((v) => v.name));

const graph = await page.evaluate(() => {
  const d = __junk.district;
  return { nodes: Array.from(d.roads.nodes), links: d.roads.links.map((l) => ({ a: l.a, b: l.b, pts: Array.from(l.pts) })) };
});
const state = () =>
  page.evaluate(() => {
    const t = __junk.truck;
    const r = __junk.run;
    return { x: t.x, z: t.z, heading: t.heading, vx: t.vx, vz: t.vz, phase: r.phase, clock: r.clock, stops: r.stops, target: { name: r.target.name, x: r.target.x, z: r.target.z } };
  });
const held = new Set();
const hold = async (key, on) => {
  if (on && !held.has(key)) await page.keyboard.down(key);
  if (!on && held.has(key)) await page.keyboard.up(key);
  if (on) held.add(key);
  else held.delete(key);
};
const release = async () => {
  for (const k of [...held]) await hold(k, false);
};

let slid = false;
let paused = false;
let honked = false;
let cut = false;
const levels = [];
let pilot = null;
let leg = null;
let stuck = 0;
while (at() < seconds) {
  const t = await state();
  if (t.phase === "over") {
    await release();
    await wait(200);
    continue;
  }
  if (leg !== t.target.name) {
    leg = t.target.name;
    pilot = createPilot(plan(graph, t, t.target), 1.25);
  }
  const speed = Math.hypot(t.vx, t.vz);
  const toStop = Math.hypot(t.target.x - t.x, t.target.z - t.z);
  if (!slid && at() > 18 && speed > 15 && toStop > 90) {
    slid = true;
    await release();
    await page.keyboard.down("Space");
    await page.keyboard.down("KeyD");
    await wait(500);
    await page.keyboard.up("KeyD");
    await wait(900);
    await page.keyboard.up("Space");
    continue;
  }
  if (!honked && at() > 24 && speed > 10) {
    honked = true;
    await page.keyboard.down("KeyH");
    await wait(500);
    await page.keyboard.up("KeyH");
  }
  if (!paused && at() > 30 && speed > 8) {
    paused = true;
    await release();
    await page.keyboard.press("Escape");
    await wait(700);
    const p = await audio();
    check(p.music.bus < 0.15 && p.music.cutoff < 2000, "Esc ducks the music behind a low-pass", { bus: p.music.bus, cutoff: Math.round(p.music.cutoff) });
    await wait(1000);
    await page.keyboard.press("Escape");
    continue;
  }
  // A stop reached after the cut buys time back; cut again so the shift still ends inside the recording.
  if ((!cut && at() > 44) || (cut && t.clock > 12 && at() < seconds - 9)) {
    cut = true;
    await page.evaluate(() => (__junk.run.clock = 11));
  }
  const keys = pilot.keys(t, t.target);
  await hold("KeyA", keys.left);
  await hold("KeyD", keys.right);
  await hold("KeyW", keys.gas);
  await hold("KeyS", keys.brake);
  if (speed < 2 && toStop > 9) {
    stuck ||= Date.now();
    if (Date.now() - stuck > 2500) {
      await page.keyboard.press("KeyR");
      stuck = 0;
    }
  } else stuck = 0;
  if (levels.length < at() * 2) {
    const s = await audio();
    levels.push({ t: +at().toFixed(1), clock: +t.clock.toFixed(1), mph: Math.round(speed * 2.237), stems: s.music.voices.map((v) => v.gain), scene: s.music.scene, rmsDb: s.rmsDb });
  }
}
await release();
const tense = levels.filter((l) => l.scene === "run" && l.clock < 8 && l.clock > 1);
const calm = levels.filter((l) => l.scene === "run" && l.clock > 12);
check(tense.length && tense.every((l) => l.stems[3] > 0.9), "the tension stem plays under 8 s left", tense.slice(0, 2).map((l) => l.stems));
check(calm.length && calm.every((l) => l.stems[3] < 0.05), "and stays out above 12 s left");
check(levels.some((l) => l.scene === "run" && l.stems[1] > 0.9), "the lift stem comes in while driving");
const end = await audio();
check(end.music.scene === "over" && end.music.voices.some((v) => v.name === "result"), "game over powers the stems down into the result sting", end.music.voices.map((v) => v.name));
const rec = await page.evaluate(() => __junk.audio.stopRecording());
const played = end.played;
const loads = Object.keys(played).filter((n) => n.startsWith("load-"));
check(loads.length >= 2 && played.airbrake >= 1, "pickups hiss the air brake and thunk their pieces by kind", loads);
check(["count", "go", "tick", "tick-urgent", "reverse"].every((n) => played[n]), "countdown, go, clock ticks and the reverse beeper all played");

// Mute: M silences the master and the choice survives a reload.
await page.keyboard.press("KeyM");
await wait(300);
check(await page.evaluate(() => __junk.audio.muted && localStorage.getItem("junk-run-muted") === "1"), "M mutes and remembers it");
await page.reload();
await page.waitForFunction(() => window.__junk?.ready, null, { timeout: 90000 });
check(await page.evaluate(() => __junk.audio.muted), "the mute is still on after a reload");
await page.keyboard.press("KeyM");
await page.evaluate(() => localStorage.removeItem("junk-run-muted"));

const pcm = Buffer.from(rec.pcm, "base64");
const header = Buffer.alloc(44);
header.write("RIFF", 0);
header.writeUInt32LE(36 + pcm.length, 4);
header.write("WAVEfmt ", 8);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(2, 22);
header.writeUInt32LE(rec.sampleRate, 24);
header.writeUInt32LE(rec.sampleRate * 4, 28);
header.writeUInt16LE(4, 32);
header.writeUInt16LE(16, 34);
header.write("data", 36);
header.writeUInt32LE(pcm.length, 40);
const wav = path.join(out, "demo-run.wav");
await writeFile(wav, Buffer.concat([header, pcm]));
execFileSync("ffmpeg", ["-y", "-v", "error", "-i", wav, "-codec:a", "libmp3lame", "-b:a", "192k", path.join(out, "demo-run.mp3")]);
const summary = execFileSync("sh", ["-c", `ffmpeg -hide_banner -nostats -i "${wav}" -af ebur128=peak=true -f null - 2>&1 | sed -n '/Summary/,$p'`], { encoding: "utf8" });
const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1]);
const truePeak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1]);
check(rec.peak < 1, "the master output never clips", +rec.peak.toFixed(3));
const result = { played, seconds: rec.frames / rec.sampleRate, sampleRate: rec.sampleRate, samplePeak: rec.peak, lufs, truePeak, checks, levels, errors, files: [wav, path.join(out, "demo-run.mp3")] };
await writeFile(path.join(out, "demo-run.json"), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ...result, levels: levels.length }, null, 2));
await browser.close();
server?.kill();
