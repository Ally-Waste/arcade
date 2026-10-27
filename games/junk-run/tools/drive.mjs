// Drives Junk Run in headed Chrome with real key presses and measures it. It plans a route on the district's road
// graph to each stop, steers along it with W/A/S/D, stops in the ring, waits for the load, and moves on.
//
//   node games/junk-run/tools/drive.mjs [--stops 2] [--renderer webgl|webgpu|webgpu-gl] [--uncapped]
//        [--url https://…/junk-run/] [--out dir] [--viewport 1920x1080] [--no-build] [--frames]
//
// Without --url it builds and serves dist/ with vite preview. --uncapped turns off vsync and the frame-rate limit
// so frame times show headroom instead of the display's refresh. Prints one JSON summary; screenshots go to --out.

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
const stopsWanted = Number(flag("stops", 2));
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

const url = `${base}${base.includes("?") ? "&" : "?"}measure=1&clock=600&renderer=${renderer}`;
const t0 = Date.now();
await page.goto(url);
await page.waitForFunction(() => window.__junk?.ready, null, { timeout: 90000 });
const readyMs = Date.now() - t0;
const firstLoad = { wireKB: Math.round(wireBytes / 1024), readyMs, files: [...responses.values()].map((r) => ({ file: r.url.split("/").pop().split("?")[0], kb: Math.round((r.bytes ?? 0) / 1024), encoding: r.encoding })) };
await cdp.send("Network.setCacheDisabled", { cacheDisabled: false });

const info = await page.evaluate(() => ({ renderer: __junk.renderer, city: __junk.city }));
const graph = await page.evaluate(() => {
  const d = __junk.district;
  return { nodes: Array.from(d.roads.nodes), links: d.roads.links.map((l) => ({ a: l.a, b: l.b, pts: Array.from(l.pts) })), stops: d.stops };
});
const truck = () =>
  page.evaluate(() => {
    const t = __junk.truck;
    const r = __junk.run;
    return { x: t.x, z: t.z, y: t.y, heading: t.heading, vx: t.vx, vz: t.vz, grounded: t.grounded, airTime: t.airTime, bump: t.bump, phase: r.phase, stops: r.stops, target: r.target.name, inRing: r.inRing, clock: r.clock };
  });

await page.screenshot({ path: path.join(out, "00-countdown.png") });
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
for (let s = 0; s < stopsWanted; s++) {
  let t = await truck();
  const stop = graph.stops.find((x) => x.name === t.target);
  const route = plan(graph, t, stop);
  const pilot = createPilot(route);
  const loadedBefore = t.stops;
  let stuckSince = 0;
  let lastShot = 0;
  const legStart = Date.now();
  while (Date.now() - legStart < 90000) {
    t = await truck();
    if (t.stops > loadedBefore || t.phase !== "driving") break;
    const speed = Math.hypot(t.vx, t.vz);
    minY = Math.min(minY, t.y);
    maxY = Math.max(maxY, t.y);
    maxAir = Math.max(maxAir, t.airTime);
    if (t.bump > 2) bumps++;
    const toStop = Math.hypot(stop.x - t.x, stop.z - t.z);
    const keys = pilot.keys(t, stop);
    await hold("KeyA", keys.left);
    await hold("KeyD", keys.right);
    await hold("KeyW", keys.gas);
    await hold("KeyS", keys.brake);
    if (speed < 0.8 && toStop > 9) {
      stuckSince ||= Date.now();
      if (Date.now() - stuckSince > 2500) {
        await page.keyboard.press("KeyR");
        log.push({ event: "reset", x: t.x, z: t.z });
        stuckSince = 0;
      }
    } else stuckSince = 0;
    if (Date.now() - lastShot > 1500) {
      lastShot = Date.now();
      const name = `leg${s + 1}-${String(frame++).padStart(3, "0")}.png`;
      if (keepFrames) await page.screenshot({ path: path.join(out, "frames", name) });
      shots.push({ name, x: Math.round(t.x), z: Math.round(t.z), y: Math.round(t.y * 10) / 10, mph: Math.round(speed * 2.237), air: t.grounded ? 0 : 1 });
    }
    if (!t.grounded && t.airTime > 0.25 && !log.some((l) => l.event === "air-shot")) {
      await page.screenshot({ path: path.join(out, "02-airborne.png") });
      log.push({ event: "air-shot", x: t.x, z: t.z, y: t.y, mph: Math.round(speed * 2.237) });
    }
  }
  for (const k of [...held]) await hold(k, false);
  t = await truck();
  log.push({ event: t.stops > loadedBefore ? "loaded" : "gave-up", stop: stop.name, seconds: (Date.now() - legStart) / 1000, routeNodes: route.length / 2 });
  await page.screenshot({ path: path.join(out, `01-stop-${s + 1}.png`) });
}
const measure = await page.evaluate(() => __junkMeasure.summary());

// The same ten views for every renderer: parked at each stop, facing the next one. Each view renders 30 times,
// each render waited on until the GPU is done.
const bench = [];
for (let i = 0; i < graph.stops.length; i++) {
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
  drive: { seconds: (Date.now() - driveStart) / 1000, log, maxAirSeconds: Math.round(maxAir * 100) / 100, climbMetres: Math.round((maxY - minY) * 10) / 10, wallBumps: bumps },
  measure,
  bench: { medianOfViewP50: all[Math.floor(all.length / 2)], worstViewP95: Math.max(...bench.map((b) => b.gpuMsP95)), views: bench },
  shots,
  errors,
};
await writeFile(path.join(out, `drive-${renderer}${uncapped ? "-uncapped" : ""}.json`), JSON.stringify(result, null, 2));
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
