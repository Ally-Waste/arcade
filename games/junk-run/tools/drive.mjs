// Plays Junk Run in headed Chrome with real key presses and measures it: the title, Enter, the countdown, then
// stop after stop on the real 60 s clock (planning a route on the district's road graph to each stop, steering
// along it with W/A/S/D, hanging back from traffic, stopping in the ring and waiting for the crew), the dump at the
// transfer station that ends the shift, a pause, the result card, Enter again to restart, and a run at the crests
// of Mason St for air.
//
//   node games/junk-run/tools/drive.mjs [--stops 99] [--clock 60] [--pace 1.25] [--renderer webgl|webgpu|webgpu-gl] [--quality high|low]
//        [--uncapped] [--url https://…/junk-run/] [--out dir] [--viewport 1920x1080] [--no-build] [--frames]
//        [--no-bench] [--throttle]
//
// --stops ends the drive early after that many pickups. Without --url it builds and serves dist/ with vite
// preview. --uncapped turns off vsync and the frame-rate limit so frame times show headroom instead of the
// display's refresh. Prints one JSON summary; screenshots go to --out.

import { spawn } from "node:child_process";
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
const renderer = flag("renderer", "webgl");
const quality = flag("quality", "");
const stopsWanted = Number(flag("stops", 99));
const clock = flag("clock");
const pace = Number(flag("pace", 1.25));
const uncapped = args.includes("--uncapped");
const [width, height] = flag("viewport", "1920x1080").split("x").map(Number);
const out = path.resolve(flag("out", "tools/.cache/junk-run-drive"));
const keepFrames = args.includes("--frames");
await mkdir(path.join(out, "frames"), { recursive: true });

let server = null;
let base = flag("url");
if (!base) {
  const vite = path.resolve("node_modules/vite/bin/vite.js");
  if (!args.includes("--no-build")) await run(process.execPath, [vite, "build", "--logLevel", "error"], ["--config", "games/junk-run/vite.config.js"]);
  const port = 4300 + Math.floor(Math.random() * 500);
  server = spawn(process.execPath, [vite, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: "ignore" });
  base = `http://127.0.0.1:${port}/junk-run/`;
  await waitFor(base);
}

const browser = await chromium.launch({
  channel: "chrome",
  headless: false,
  args: [`--window-size=${width},${height}`, ...(uncapped ? ["--disable-gpu-vsync", "--disable-frame-rate-limit"] : []), "--enable-unsafe-webgpu"],
});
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
const responses = new Map();
cdp.on("Network.responseReceived", (e) => responses.set(e.requestId, { url: e.response.url, encoding: e.response.headers["content-encoding"] ?? e.response.headers["Content-Encoding"] ?? "" }));
cdp.on("Network.loadingFinished", (e) => {
  wireBytes += e.encodedDataLength;
  const r = responses.get(e.requestId);
  if (r) r.bytes = e.encodedDataLength;
});

const url = `${base}${base.includes("?") ? "&" : "?"}measure=1&renderer=${renderer}${clock ? `&clock=${clock}` : ""}${quality ? `&quality=${quality}` : ""}`;
const t0 = Date.now();
// --throttle slows the first load to 4 Mbit/s so the shell's loading bar can be seen filling.
if (args.includes("--throttle")) await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 40, downloadThroughput: 500000, uploadThroughput: 500000 });
await page.goto(url);
await page.waitForSelector("[data-title] .lockup");
const shell = await page.evaluate(() => ({
  ms: Math.round(performance.now()),
  game: Boolean(window.__junk),
  start: !document.querySelector("[data-start]").hidden,
  percent: document.querySelector("[data-loading] span").textContent,
}));
await page.screenshot({ path: path.join(out, "00-loading.png") });
await page.waitForFunction(() => window.__junk?.ready, null, { timeout: 90000 });
const readyMs = Date.now() - t0;
await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
const firstLoad = { wireKB: Math.round(wireBytes / 1024), readyMs, shell, files: [...responses.values()].map((r) => ({ file: r.url.split("/").pop().split("?")[0], kb: Math.round((r.bytes ?? 0) / 1024), encoding: r.encoding })) };
await cdp.send("Network.setCacheDisabled", { cacheDisabled: false });

const info = await page.evaluate(() => ({ renderer: __junk.renderer, city: __junk.city }));
const graph = await page.evaluate(() => {
  const d = __junk.district;
  return { nodes: Array.from(d.roads.nodes), links: d.roads.links.map((l) => ({ a: l.a, b: l.b, pts: Array.from(l.pts) })), stops: [...__junk.dispatch.jobs, __junk.dispatch.transfer] };
});
const truck = () =>
  page.evaluate(() => {
    const t = __junk.truck;
    const r = __junk.run;
    return {
      x: t.x, z: t.z, y: t.y, heading: t.heading, vx: t.vx, vz: t.vz, grounded: t.grounded, airTime: t.airTime, bump: t.bump,
      phase: r.phase, stops: r.stops, target: { name: r.target.name, kind: r.target.kind, x: r.target.x, z: r.target.z },
      inRing: r.inRing, progress: r.progress, clock: r.clock, score: r.score, units: r.box.reduce((n, i) => n + i.units, 0), combo: r.combo.level, finished: r.finished, capacity: r.capacity,
      traffic: __junk.traffic.vehicles.filter((v) => v.live && Math.hypot(v.x - t.x, v.z - t.z) < 60).map((v) => ({ x: v.x + v.offX, z: v.z + v.offZ })),
    };
  });
const phase = () => page.evaluate(() => __junk.run.phase);
const shot = (name) => page.screenshot({ path: path.join(out, name) });
const checks = [];
const check = (ok, what) => {
  checks.push({ ok: Boolean(ok), what });
  if (!ok) console.error(`FAILED: ${what}`);
};

check(!shell.game && !shell.start, `the shell's title is up before the game, with Enter held back (${shell.ms} ms, ${shell.percent}%)`);
await page.waitForTimeout(1500);
check((await phase()) === "title", "opens on the title");
check(await page.evaluate(() => !document.querySelector("[data-start]").hidden), "Enter shows once everything has loaded");
await shot("00-title.png");
await page.keyboard.press("Enter");
await page.waitForTimeout(400);
check((await phase()) === "countdown", "Enter starts the countdown");
await shot("01-countdown.png");
await page.waitForFunction(() => __junk.run.phase === "driving", null, { timeout: 10000 });
await page.evaluate(() => __junkMeasure.reset());

const held = new Set();
const hold = async (key, on) => {
  if (on && !held.has(key)) await page.keyboard.down(key);
  if (!on && held.has(key)) await page.keyboard.up(key);
  if (on) held.add(key);
  else held.delete(key);
};

const log = [];
const shots = [];
let frame = 0;
let maxAir = 0;
let bumps = 0;
let minY = Infinity;
let maxY = -Infinity;
const driveStart = Date.now();
let loaded = 0;
let dumps = 0;
let paused = false;
let slid = false;
let midLoadShot = false;
for (let leg = 0; leg < 60; leg++) {
  let t = await truck();
  if (t.phase !== "driving" || loaded >= stopsWanted) break;
  const stop = t.target;
  const route = plan(graph, t, stop);
  const pilot = createPilot(route, pace);
  const before = { stops: t.stops, units: t.units, clock: t.clock };
  let stuckSince = 0;
  let lastShot = 0;
  const legStart = Date.now();
  let done = false;
  while (Date.now() - legStart < 90000) {
    t = await truck();
    if (t.phase !== "driving" || t.target.name !== stop.name) {
      done = t.target.name !== stop.name || t.stops > before.stops || t.finished;
      break;
    }
    const speed = Math.hypot(t.vx, t.vz);
    minY = Math.min(minY, t.y);
    maxY = Math.max(maxY, t.y);
    maxAir = Math.max(maxAir, t.airTime);
    if (t.bump > 2) bumps++;
    const toStop = Math.hypot(stop.x - t.x, stop.z - t.z);
    const keys = pilot.keys(t, stop, t.traffic);
    await hold("KeyA", keys.left);
    await hold("KeyD", keys.right);
    await hold("KeyW", keys.gas);
    await hold("KeyS", keys.brake);
    // Pinned for 2.5 s, or held up behind traffic for 20 s: press R, as a player would.
    if (speed < 2.5 && toStop > 9) {
      stuckSince ||= Date.now();
      if (Date.now() - stuckSince > (keys.waiting ? 20000 : 2500)) {
        await page.keyboard.press("KeyR");
        log.push({ event: "reset", x: Math.round(t.x), z: Math.round(t.z) });
        stuckSince = 0;
      }
    } else stuckSince = 0;
    if (loaded === 0 && toStop < 30 && !log.some((l) => l.event === "arrival-shot")) {
      log.push({ event: "arrival-shot" });
      await shot("03-arriving.png");
    }
    if (!midLoadShot && t.progress > 0.45 && stop.kind === "pickup") {
      midLoadShot = true;
      await shot("03-loading.png");
    }
    // On the long straight down Market: a handbrake slide, steered into and held past a second.
    if (!slid && loaded === 1 && toStop > 130 && speed > 18) {
      slid = true;
      const before = await truck();
      for (const k of [...held]) await hold(k, false);
      await page.keyboard.down("Space");
      await page.keyboard.down("KeyD");
      await page.waitForTimeout(500);
      await page.keyboard.up("KeyD");
      await page.waitForTimeout(1000);
      await page.keyboard.up("Space");
      const after = await truck();
      check(after.combo > before.combo, `a held handbrake slide raises the multiplier (×${before.combo} → ×${after.combo})`);
      await shot("02-slide.png");
      continue;
    }
    if (!paused && loaded === 1 && slid && toStop < 150 && speed > 8) {
      paused = true;
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);
      const a = await truck();
      await page.waitForTimeout(1500);
      const b = await truck();
      check(a.phase === "paused" && b.clock === a.clock && b.x === a.x, "Esc pauses: the clock and the truck hold still");
      await shot("04-paused.png");
      await page.keyboard.press("Escape");
      await page.waitForTimeout(200);
      check((await phase()) === "driving", "Esc again resumes");
    }
    if (Date.now() - lastShot > 1500) {
      lastShot = Date.now();
      const name = `leg${leg + 1}-${String(frame++).padStart(3, "0")}.png`;
      if (keepFrames) await shot(path.join("frames", name));
      shots.push({ name, x: Math.round(t.x), z: Math.round(t.z), y: Math.round(t.y * 10) / 10, mph: Math.round(speed * 2.237), air: t.grounded ? 0 : 1 });
    }
    if (!t.grounded && t.airTime > 0.25 && !log.some((l) => l.event === "air-shot")) {
      await shot("02-airborne.png");
      log.push({ event: "air-shot", x: Math.round(t.x), z: Math.round(t.z), mph: Math.round(speed * 2.237) });
    }
  }
  for (const k of [...held]) await hold(k, false);
  const after = await truck();
  const seconds = (Date.now() - legStart) / 1000;
  if (!done) {
    log.push({ event: after.phase === "over" ? "clock-ran-out" : "gave-up", stop: stop.name, seconds });
    break;
  }
  if (stop.kind === "transfer") {
    dumps++;
    check(before.units === before.capacity && after.finished && after.phase === "over", `the dump at the station, with a full box (${before.units} of ${before.capacity}), finishes the shift`);
    for (const [ms, name] of [[250, "a"], [700, "b"], [1400, "c"]]) {
      await page.waitForTimeout(ms);
      await shot(`05-dump-${name}.png`);
    }
  } else {
    loaded++;
    if (loaded <= 4 || loaded % 3 === 0) await shot(`06-stop-${String(loaded).padStart(2, "0")}.png`);
  }
  log.push({ event: stop.kind === "transfer" ? "dumped" : "loaded", stop: stop.name, seconds, clock: Math.round(after.clock), score: after.score, units: after.units, next: after.target.kind });
}
for (const k of [...held]) await hold(k, false);
const shift = await truck();
let card = null;
if (loaded < stopsWanted) {
  await page.waitForFunction(() => __junk.run.phase === "over", null, { timeout: 1000 * (Number(clock ?? 60) + 300) });
  await page.waitForFunction(() => !document.querySelector("[data-card]").hidden, null, { timeout: 10000 });
  card = await page.evaluate(() => ({ text: document.querySelector("[data-card]").innerText, hidden: document.querySelector("[data-card]").hidden, score: __junk.run.score, stops: __junk.run.stops, best: __junk.run.combo.best, lb: __junk.run.hauled }));
  check(!card.hidden && card.text.includes(card.score.toLocaleString("en-US")), "the result card shows the score");
  await shot("07-result.png");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(500);
  const again = await truck();
  check(again.phase === "countdown" && again.score === 0 && again.stops === 0 && again.clock === 60, "Enter restarts a fresh shift");
  await shot("08-restart.png");

  // Up Mason St from Geary at full throttle, over the crossings toward Sutter: air worth a trick.
  await page.waitForFunction(() => __junk.run.phase === "driving", null, { timeout: 10000 });
  await page.evaluate(() => {
    const d = __junk.district;
    const node = (a, b) => {
      const seen = new Map();
      for (const l of d.roads.links)
        for (const n of [l.a, l.b]) {
          const m = (seen.get(n) ?? 0) | (d.names[l.name] === a ? 1 : 0) | (d.names[l.name] === b ? 2 : 0);
          seen.set(n, m);
          if (m === 3) return { x: d.roads.nodes[2 * n], z: d.roads.nodes[2 * n + 1] };
        }
    };
    const from = node("MASON ST", "GEARY ST"), to = node("MASON ST", "SUTTER ST");
    const t = __junk.truck;
    // A rolling start at 36 mph, as a driver coming up from O'Farrell would have.
    const heading = Math.atan2(to.x - from.x, to.z - from.z);
    Object.assign(t, { x: from.x, z: from.z, heading, vx: Math.sin(heading) * 16, vz: Math.cos(heading) * 16, vy: 0, yawRate: 0 });
    t.y = t.groundY = __junk.world.heightAt(t.x, t.z);
  });
  const crest = { air: 0, combo: 1, shot: false };
  await page.keyboard.down("KeyW");
  for (let i = 0; i < 90; i++) {
    const t = await truck();
    crest.air = Math.max(crest.air, t.airTime);
    crest.combo = Math.max(crest.combo, t.combo);
    if (!crest.shot && !t.grounded && t.airTime > 0.15) {
      crest.shot = true;
      await shot("09-crest-air.png");
    }
    await page.waitForTimeout(100);
  }
  await page.keyboard.up("KeyW");
  maxAir = Math.max(maxAir, crest.air);
  check(crest.air >= 0.3 && crest.combo > 1, `cresting Mason St at full throttle gets air worth a trick (${crest.air.toFixed(2)} s, ×${crest.combo})`);
}
const measure = await page.evaluate(() => __junkMeasure.summary());

// The same ten views for every renderer: parked at each stop, facing the next one. Each view renders 30 times,
// each render waited on until the GPU is done.
const bench = [];
for (let i = 0; i < (args.includes("--no-bench") ? 0 : graph.stops.length); i++) {
  const here = graph.stops[i];
  const next = graph.stops[(i + 1) % graph.stops.length];
  const heading = Math.atan2(next.x - here.x, next.z - here.z);
  await page.evaluate(({ x, z, heading }) => {
    const t = __junk.truck;
    Object.assign(t, { x, z, heading, y: __junk.world.heightAt(x, z), groundY: __junk.world.heightAt(x, z), vx: 0, vz: 0, vy: 0, yawRate: 0 });
  }, { x: here.x, z: here.z, heading });
  await page.waitForTimeout(1200);
  const name = `view-${String(i).padStart(2, "0")}-${here.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.png`;
  await page.screenshot({ path: path.join(out, name) });
  const b = await page.evaluate(() => __junkMeasure.bench(30));
  const s = await page.evaluate(() => __junkMeasure.summary(30));
  bench.push({ view: here.name, gpuMsP50: b.p50, gpuMsP95: b.p95, draws: s.draws, triangles: s.triangles });
}
const all = bench.map((b) => b.gpuMsP50).sort((a, b) => a - b);
const result = {
  url,
  uncapped,
  ...info,
  firstLoad,
  shift: { pace, loaded, dumps, seconds: (Date.now() - driveStart) / 1000, score: shift.score, card },
  checks,
  drive: { seconds: (Date.now() - driveStart) / 1000, log, maxAirSeconds: Math.round(maxAir * 100) / 100, climbMetres: Math.round((maxY - minY) * 10) / 10, wallBumps: bumps },
  measure,
  bench: bench.length ? { medianOfViewP50: all[Math.floor(all.length / 2)], worstViewP95: Math.max(...bench.map((b) => b.gpuMsP95)), views: bench } : null,
  shots,
  errors,
};
await writeFile(path.join(out, `drive-${renderer}${quality ? `-${quality}` : ""}${uncapped ? "-uncapped" : ""}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify({ ...result, shots: shots.length }, null, 2));
await browser.close();
server?.kill();

function run(cmd, a, extra = []) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, [...a, ...extra], { stdio: "inherit" });
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}
async function waitFor(u) {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(u)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`${u} never answered`);
}
