// Plays Junk Run's road test in headed Chrome with real key presses and measures it: the title, Enter, the
// countdown, then stop after stop on the open streets (a stand-in driver following the guide's legal route with
// W/A/S/D, stopping in each ring and waiting for the crew), the dump at the transfer station, the scoresheet and the
// leaderboard (initials typed in), a pause, Enter again to restart, and instant restarts.
//
// Lap 1 is careful: under the limit, stopped for red lights, hanging back from traffic; it should rack up little.
// Lap 2 floors it and ignores the lights: it should be faster, and the damage report should show it.
//
//   node games/junk-run/tools/drive.mjs [--url http://…/junk-run/] [--no-build] [--renderer webgl|webgpu]
//        [--laps 2] [--viewport 1920x1080] [--throttle] [--no-bench] [--out dir]
//
// Without --url it builds and serves dist/ with vite preview. Writes drive-<renderer>.json and screenshots to --out.

import { spawn } from "node:child_process";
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
const renderer = flag("renderer", "webgpu");
const quality = flag("quality", "");
const laps = Number(flag("laps", 2));
const [width, height] = flag("viewport", "1920x1080").split("x").map(Number);
const out = path.resolve(flag("out", "tools/.cache/junk-run-drive"));
await mkdir(out, { recursive: true });

let server = null;
const stopServer = () => {
  if (server && server.exitCode === null) server.kill();
};
process.on("exit", stopServer);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit(1));
let base = flag("url");
if (!base) {
  const vite = path.resolve("node_modules/vite/bin/vite.js");
  if (!args.includes("--no-build")) await run(process.execPath, [vite, "build", "--logLevel", "error", "--config", "games/junk-run/vite.config.js"]);
  const port = 4300 + Math.floor(Math.random() * 500);
  server = spawn(process.execPath, [vite, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: "ignore" });
  base = `http://127.0.0.1:${port}/junk-run/`;
  await waitFor(base);
}

const browser = await chromium.launch({ channel: "chrome", headless: false, args: [`--window-size=${width},${height}`, "--enable-unsafe-webgpu"] });
try {
  await drive();
} finally {
  await browser.close();
  stopServer();
}

async function drive() {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));

  // First-load bytes from the network itself, so cached or compressed responses count as they really travel.
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  let wireBytes = 0;
  cdp.on("Network.loadingFinished", (e) => (wireBytes += e.encodedDataLength));

  const url = `${base}${base.includes("?") ? "&" : "?"}measure=1&renderer=${renderer}${quality ? `&quality=${quality}` : ""}`;
  const t0 = Date.now();
  if (args.includes("--throttle")) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 40, downloadThroughput: 500000, uploadThroughput: 500000 });
  // When the title came up and when the game did, timed in the page, so a fast load cannot race the check.
  await page.addInitScript(() => {
    const seen = (window.__seen = {});
    new MutationObserver(() => {
      if (!seen.title && document.querySelector("[data-title] .lockup")) seen.title = performance.now();
      const start = document.querySelector("[data-start]");
      if (!seen.start && start && !start.hidden) seen.start = performance.now();
    }).observe(document, { childList: true, subtree: true, attributes: true });
    let junk;
    Object.defineProperty(window, "__junk", {
      configurable: true,
      get: () => junk,
      set: (v) => {
        junk = v;
        seen.game ??= performance.now();
      },
    });
  });
  await page.goto(url);
  await page.waitForFunction(() => window.__junk?.ready, null, { timeout: 120000 });
  const readyMs = Date.now() - t0;
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: false });
  const firstLoad = { wireKB: Math.round(wireBytes / 1024), readyMs };

  const geometry = await page.evaluate(() => {
    const c = __junk.course;
    return { stops: [...c.jobs, c.transfer].map((j) => ({ name: j.name, x: j.x, z: j.z })) };
  });
  // The truck, the run, and what a careful driver would look at: the stop line ahead if its light says stop, and
  // the vehicles near the truck with their velocities.
  const state = () =>
    page.evaluate(() => {
      const t = __junk.truck;
      const r = __junk.run;
      const tr = __junk.traffic;
      let hold = Infinity;
      const on = __junk.roads.along(t.x, t.z, t.heading, 0.6);
      if (on?.e.signal) {
        const toLine = on.e.len - on.e.setback - on.s - 3.7;
        const light = __junk.signalAt(on.e, tr.time);
        const v = Math.hypot(t.vx, t.vz);
        if (toLine > -0.5 && (light === "red" || (light === "amber" && toLine > (v * v) / 12))) hold = toLine;
      }
      return {
        x: t.x, z: t.z, y: t.y, heading: t.heading, vx: t.vx, vz: t.vz, grounded: t.grounded, airTime: t.airTime,
        phase: r.phase, stops: r.stops, next: r.next, time: r.time, splits: [...r.splits], finished: r.finished,
        safety: r.safety, tickets: r.infractions.map((f) => f.kind),
        target: { name: r.target.name, kind: r.target.kind, x: r.target.x, z: r.target.z, index: r.target.index }, inRing: r.inRing, progress: r.progress,
        hold,
        traffic: tr.vehicles
          .filter((v) => v.live && Math.abs(v.x - t.x) < 60 && Math.abs(v.z - t.z) < 60)
          .map((v) => ({ x: v.x + v.offX, z: v.z + v.offZ, vx: Math.sin(v.heading) * v.v, vz: Math.cos(v.heading) * v.v })),
      };
    });
  const pathTo = (t) => page.evaluate(({ i, x, z, h }) => __junk.guide.path(i, x, z, h), { i: t.target.index, x: t.x, z: t.z, h: t.heading });
  const phase = () => page.evaluate(() => __junk.run.phase);
  const shot = (name) => page.screenshot({ path: path.join(out, name) });
  const checks = [];
  const check = (ok, what) => {
    checks.push({ ok: Boolean(ok), what });
    if (!ok) console.error(`FAILED: ${what}`);
  };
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

  await page.waitForFunction(() => !document.querySelector("[data-start]").hidden, null, { timeout: 30000 });
  const shell = await page.evaluate(() => window.__seen);
  check(shell.title < shell.game && shell.start >= shell.game, `the title is up before the game (${Math.round(shell.title)} ms, game ${Math.round(shell.game)} ms), and Enter waits for it`);
  check((await phase()) === "title", "opens on the title");
  await page.waitForTimeout(1200);
  await shot("00-title.png");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => __junk.run.phase === "countdown" && __junk.run.countdown < 1.4, null, { timeout: 10000 });
  await shot("01-countdown.png");
  check((await phase()) === "countdown", "Enter starts the countdown");
  await page.waitForFunction(() => __junk.run.phase === "driving", null, { timeout: 10000 });
  await page.evaluate(() => __junkMeasure.reset());

  const log = [];
  const shots = new Set();
  const once = async (name, ok) => {
    if (!ok || shots.has(name)) return;
    shots.add(name);
    await shot(name);
  };
  const trace = []; // every second: where the truck was and what the pilot pressed
  let maxAir = 0;
  const driveStart = Date.now();
  const runs = [];

  // One whole road test from GO to the result card and the leaderboard. Lap 1 is careful; lap 2 floors it.
  async function lap(n) {
    const careful = n === 1;
    let traced = -1;
    let paused = false;
    for (let leg = 0; leg < 6; leg++) {
      let t = await state();
      if (t.phase !== "driving") break;
      const stop = t.target;
      const transfer = stop.kind === "transfer";
      let pilot = createPilot(densify((await pathTo(t)) ?? [t.x, t.z, stop.x, stop.z]), { pace: careful ? 1 : 1.4, cap: careful ? 13 : Infinity });
      const before = t.next;
      const legStart = Date.now();
      let slowSince = null;
      while (Date.now() - legStart < 150000) {
        t = await state();
        if (t.phase !== "driving" || t.next !== before) break;
        maxAir = Math.max(maxAir, t.airTime);
        const keys = pilot.keys(t, stop, t.time, careful ? { hold: t.hold, traffic: t.traffic } : {});
        // Stuck off its route a while (shoved by traffic): plan again from here.
        const speed = Math.hypot(t.vx, t.vz);
        slowSince = speed < 0.5 && !keys.waiting ? (slowSince ?? t.time) : null;
        if (slowSince !== null && t.time - slowSince > 8) {
          slowSince = null;
          pilot = createPilot(densify((await pathTo(t)) ?? [t.x, t.z, stop.x, stop.z]), { pace: careful ? 1 : 1.4, cap: careful ? 13 : Infinity });
        }
        if (t.time - traced >= 1) {
          traced = t.time;
          trace.push([n, Math.round(t.time), Math.round(t.x), Math.round(t.z), Math.round(speed), Object.keys(keys).filter((k) => keys[k]).join("+")]);
        }
        await hold("KeyA", keys.left);
        await hold("KeyD", keys.right);
        await hold("KeyW", keys.gas);
        await hold("KeyS", keys.brake);
        if (careful) {
          await once("02-down-california.png", leg === 0 && speed > 9);
          await once("03-held-at-red.png", t.hold < 3 && speed < 0.5);
          await once("05-market-st.png", leg === 3 && speed > 9);
        } else {
          await once("13-reckless.png", t.tickets.length > 0);
        }
        if (careful && !paused && leg === 2 && speed > 8) {
          paused = true;
          await release();
          await page.keyboard.press("Escape");
          await page.waitForTimeout(300);
          const a = await state();
          await page.waitForTimeout(1200);
          const b = await state();
          check(a.phase === "paused" && b.time === a.time && b.x === a.x, "Esc pauses: the stopwatch and the truck hold still");
          await shot("08-paused.png");
          await page.keyboard.press("Escape");
          await page.waitForTimeout(200);
          check((await phase()) === "driving", "Esc again resumes");
        }
      }
      await release();
      const after = await state();
      if (after.next === before && !after.finished) {
        log.push({ lap: n, event: "gave-up", stop: stop.name, at: [Math.round(after.x), Math.round(after.z)] });
        break;
      }
      await page.waitForTimeout(250);
      if (!transfer) await once(`09-split-lap${n}-${leg + 1}.png`, leg === 0 || leg === 3);
      log.push({ lap: n, event: transfer ? "dumped" : "loaded", stop: stop.name, split: after.splits.at(-1), safety: after.safety });
      if (transfer)
        for (const [ms, name] of [[300, "a"], [1500, "b"]]) {
          await page.waitForTimeout(ms);
          await shot(`10-finale-lap${n}-${name}.png`);
        }
    }
    await release();
    const end = await state();
    runs.push({ time: end.time, safety: end.safety, tickets: end.tickets, splits: end.splits });
    check(end.finished && end.splits.length === 6 && end.stops === 5, `lap ${n}: a whole run, five stops and the dump (${end.splits.length} splits)`);
    if (!end.finished) return end;
    await page.waitForFunction(() => !document.querySelector("[data-card]").hidden, null, { timeout: 10000 });
    await page.waitForFunction(() => !document.querySelector("[data-board] .board-wait"), null, { timeout: 10000 });
    await page.waitForTimeout(700);
    const card = await page.evaluate(() => ({ text: document.querySelector("[data-card]").innerText, record: JSON.parse(localStorage.getItem("junk-run-record")), initials: Boolean(document.querySelector("[data-card] .initials")) }));
    check(/\d+\.\d\d/.test(card.text) && /TOP SPEED/i.test(card.text) && /NOT ALLY\s*APPROVED/i.test(card.text), `lap ${n}: the damage report shows the time, the top speed and the stamp`);
    if (n === 1) check(card.record?.time === end.time, "a first finished run is the personal best, saved");
    await shot(`11-result-lap${n}.png`);
    if (card.initials) {
      await page.keyboard.type(n === 1 ? "SAF" : "ZIP");
      await page.waitForTimeout(200);
      await shot(`11-initials-lap${n}.png`);
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => document.querySelector("[data-card] .leaders li.mine"), null, { timeout: 10000 });
      await page.waitForTimeout(400);
      const row = await page.evaluate(() => document.querySelector("[data-card] .leaders li.mine").innerText);
      check(row.includes(n === 1 ? "SAF" : "ZIP"), `lap ${n}: the run takes its place on the leaderboard (${row.replace(/\s+/g, " ")})`);
      await shot(`11-board-lap${n}.png`);
    }
    return end;
  }

  await lap(1);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  const again = await state();
  check(again.phase === "countdown" && again.time === 0 && again.stops === 0, "Enter after the card starts a fresh run");
  if (laps > 1) {
    await page.waitForFunction(() => __junk.run.phase === "driving", null, { timeout: 10000 });
    await lap(2);
    await page.keyboard.press("Enter");
  }

  // Instant restarts: Backspace mid-run, then R held.
  await page.waitForFunction(() => __junk.run.phase === "driving", null, { timeout: 10000 });
  await hold("KeyW", true);
  await page.waitForTimeout(1500);
  await release();
  await page.keyboard.press("Backspace");
  await page.waitForTimeout(150);
  let s = await state();
  check(s.phase === "countdown" && s.time === 0, "Backspace restarts at once");
  await page.waitForFunction(() => __junk.run.phase === "driving", null, { timeout: 10000 });
  await page.waitForTimeout(800);
  await page.keyboard.down("KeyR");
  await page.waitForTimeout(150);
  s = await state();
  check(s.phase === "driving", "a tap of R does not restart");
  await page.waitForTimeout(450);
  await page.keyboard.up("KeyR");
  s = await state();
  check(s.phase === "countdown", "R held restarts");
  await page.waitForTimeout(1200);
  await shot("12-restart.png");

  const measure = await page.evaluate(() => __junkMeasure.summary());
  const bench = [];
  for (let i = 0; i < (args.includes("--no-bench") ? 0 : geometry.stops.length); i++) {
    const here = geometry.stops[i];
    const next = geometry.stops[(i + 1) % geometry.stops.length];
    await page.evaluate(({ x, z, heading }) => {
      const t = __junk.truck;
      Object.assign(t, { x, z, heading, y: __junk.world.heightAt(x, z), groundY: __junk.world.heightAt(x, z), vx: 0, vz: 0, vy: 0, yawRate: 0 });
    }, { x: here.x, z: here.z, heading: Math.atan2(next.x - here.x, next.z - here.z) });
    await page.waitForTimeout(1200);
    const b = await page.evaluate(() => __junkMeasure.bench(30));
    const m = await page.evaluate(() => __junkMeasure.summary(30));
    bench.push({ view: here.name, gpuMsP50: b.p50, gpuMsP95: b.p95, draws: m.draws, triangles: m.triangles });
  }
  const result = {
    url,
    firstLoad,
    runs,
    seconds: (Date.now() - driveStart) / 1000,
    checks,
    log,
    trace,
    maxAirSeconds: Math.round(maxAir * 100) / 100,
    measure,
    bench,
    errors,
  };
  await writeFile(path.join(out, `drive-${renderer}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}

function run(cmd, a) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, a, { stdio: "inherit" });
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}
async function waitFor(u) {
  for (let i = 0; i < 200; i++) {
    try {
      if ((await fetch(u)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`${u} never answered`);
}
