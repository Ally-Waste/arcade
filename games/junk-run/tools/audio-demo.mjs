// Records a minute of Junk Run as a player hears it, from the page's own master output, and checks the audio rules
// on the way: nothing before the first key, the title loop on it, the countdown, the stems on the go, the pause
// duck, a stop's sting, the tension layer on the last leg, the finish and result stings, and mute.
//
//   node games/junk-run/tools/audio-demo.mjs [--out dir] [--seconds 60] [--no-build] [--url https://…/junk-run/]
//
// The drive is the autopilot from autopilot.mjs along the guide's route, with a handbrake slide, a pause and two honks
// scripted in. To fit the end of a run into the minute, at 40 s the truck is moved to the station's door with every
// pile in the box, as if the five stops were done, and drives the last of the finale. Writes demo-run.wav and
// demo-run.mp3 to --out and prints a JSON summary with the loudness.
import { execFileSync, spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { createPilot, densify } from "./autopilot.mjs";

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

const geometry = await page.evaluate(() => {
  const c = __junk.course;
  const door = c.transfer.station.at(-6, -c.transfer.sidewalk - 7);
  return { door: { x: door.x, z: door.z } };
});
const state = () =>
  page.evaluate(() => {
    const t = __junk.truck;
    const r = __junk.run;
    return { x: t.x, z: t.z, heading: t.heading, vx: t.vx, vz: t.vz, time: r.time, phase: r.phase, stops: r.stops, target: { name: r.target.name, kind: r.target.kind, x: r.target.x, z: r.target.z, index: r.target.index } };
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
let skipped = false;
const levels = [];
let pilot = null;
let leg = null;
while (at() < seconds) {
  const t = await state();
  if (t.phase === "over") {
    await release();
    await wait(200);
    continue;
  }
  if (leg !== t.target.name) {
    leg = t.target.name;
    const route = await page.evaluate(({ i, x, z, h }) => __junk.guide.path(i, x, z, h), { i: t.target.index, x: t.x, z: t.z, h: t.heading });
    pilot = createPilot(densify(route ?? [t.x, t.z, t.target.x, t.target.z]), { pace: 1.25 });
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
  if (!skipped && at() > 40) {
    skipped = true;
    await release();
    await page.evaluate(({ door }) => {
      const r = __junk.run;
      const c = r.course;
      Object.assign(r, { box: c.jobs.map((j) => j.pile), stops: c.jobs.length, next: c.jobs.length, splits: c.jobs.map((_, i) => r.time * ((i + 1) / 6)), target: { kind: "transfer", index: c.jobs.length, ...c.transfer } });
      const t = __junk.truck;
      const x = door.x, z = door.z, heading = Math.atan2(c.transfer.x - x, c.transfer.z - z);
      Object.assign(t, { x, z, heading, y: __junk.world.heightAt(x, z), groundY: __junk.world.heightAt(x, z), vx: 0, vz: 0, vy: 0, yawRate: 0 });
    }, geometry);
    leg = null;
    continue;
  }
  const keys = pilot.keys(t, t.target, t.time);
  await hold("KeyA", keys.left);
  await hold("KeyD", keys.right);
  await hold("KeyW", keys.gas);
  await hold("KeyS", keys.brake);
  if (levels.length < at() * 2) {
    const s = await audio();
    levels.push({ t: +at().toFixed(1), leg: t.target.kind, mph: Math.round(speed * 2.237), stems: s.music.voices.map((v) => v.gain), scene: s.music.scene, rmsDb: s.rmsDb });
  }
}
await release();
const tense = levels.filter((l, i) => l.scene === "run" && l.leg === "transfer" && levels[i - 2]?.leg === "transfer");
const calm = levels.filter((l, i) => l.scene === "run" && l.leg === "pickup" && levels[i - 2]?.leg === "pickup" && l.t > 3);
check(tense.length && tense.every((l) => l.stems[3] > 0.9), "the tension stem plays on the last leg, the run to the station", tense.slice(0, 2).map((l) => l.stems));
check(calm.length && calm.every((l) => l.stems[3] < 0.05), "and stays out before it");
check(levels.some((l) => l.scene === "run" && l.stems[1] > 0.9), "the lift stem comes in while driving");
const end = await audio();
check(end.music.scene === "over" && end.music.voices.some((v) => v.name === "result"), "game over powers the stems down into the result sting", end.music.voices.map((v) => v.name));
const rec = await page.evaluate(() => __junk.audio.stopRecording());
const played = end.played;
const loads = Object.keys(played).filter((n) => n.startsWith("load-"));
check(loads.length >= 2 && played.airbrake >= 1, "pickups hiss the air brake and thunk their pieces by kind", loads);
check(["count", "go"].every((n) => played[n]) && (played["sting:checkpoint"] || played["sting:ahead"]) && played["sting:finish"], "countdown, go, a stop's sting and the finish sting all played", Object.keys(played).filter((n) => n.startsWith("sting")));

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
