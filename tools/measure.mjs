// Measures the production build the way a player meets it: cold load, title,
// then a seeded 30-second run. Prints one JSON summary and saves screenshots.
//
//   npm run measure                      desktop 1440x900 @2x
//   npm run measure -- --phone           390x844 @3x with touch
//   npm run measure -- --url http://127.0.0.1:5173/   measure a running server
//   npm run measure -- --seconds 60 --label after-shadows
//
// Frame times come from requestAnimationFrame inside the page. Draw calls and
// triangles come from the game's own ?debug=1 meter, so they include every
// postprocessing pass. Numbers describe this machine and this Chrome only.

import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const phone = args.includes("--phone");
const seconds = Number(flag("seconds", 30));
const label = flag("label", phone ? "phone" : "desktop");
const [width, height] = (flag("viewport", phone ? "390x844" : "1440x900"))
  .split("x")
  .map(Number);
const dpr = Number(flag("dpr", phone ? 3 : 2));
const outDir = path.resolve("tools/.cache/measure", label);
await mkdir(outDir, { recursive: true });

let server = null;
let url = flag("url");
if (!url) {
  const port = 4173;
  url = `http://127.0.0.1:${port}/`;
  await run("npx", ["vite", "build", "--logLevel", "error"]);
  server = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
    stdio: "ignore",
  });
  await waitFor(url);
}

const browser = await chromium.launch({
  channel: "chrome",
  headless: false,
  args: [`--window-size=${width},${height}`],
});
const context = await browser.newContext({
  viewport: { width, height },
  deviceScaleFactor: dpr,
  isMobile: phone,
  hasTouch: phone,
});
const page = await context.newPage();
const consoleErrors = [];
page.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") consoleErrors.push(m.text());
});
page.on("pageerror", (e) => consoleErrors.push(String(e)));

const debugUrl = url + (url.includes("?") ? "&" : "?") + "debug=1";
const t0 = performance.now();
await page.goto(debugUrl, { waitUntil: "load" });
await page.waitForFunction(
  () => {
    const b = document.querySelector("#play-button");
    return b && !b.disabled;
  },
  null,
  { timeout: 120000 },
);
const loadMs = Math.round(performance.now() - t0);
const resources = await page.evaluate(() =>
  performance
    .getEntriesByType("resource")
    .map((r) => ({
      kb: Math.round((r.transferSize || r.encodedBodySize || 0) / 1024),
      name: r.name.replace(location.origin, ""),
    }))
    .sort((a, b) => b.kb - a.kb),
);
const transferKB = resources.reduce((s, r) => s + r.kb, 0);

await page.waitForTimeout(1500);
await page.screenshot({ path: path.join(outDir, "title.jpg"), quality: 80 });
const title = await sample(3);

await page.keyboard.press("Enter");
await page.waitForTimeout(2300);
const frames = startFrameSampler();
const meters = [];
const keys = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];
const random = seeded(7);
const deadline = Date.now() + seconds * 1000;
let tick = 0;
while (Date.now() < deadline) {
  await page.keyboard.press(keys[Math.floor(random() * keys.length)]);
  await page.waitForTimeout(600);
  if (tick === 5) await page.screenshot({ path: path.join(outDir, "play.jpg"), quality: 80 });
  if (tick % 2 === 0) meters.push(await meter());
  if ((await state()) !== "running") break;
  tick++;
}
const frameTimes = await frames;
await page.screenshot({ path: path.join(outDir, "end.jpg"), quality: 80 });
const finalState = await state();
await browser.close();
server?.kill();

const summary = {
  label,
  viewport: `${width}x${height}@${dpr}x`,
  url,
  loadMs,
  transferKB,
  heaviest: resources.slice(0, 8),
  title,
  play: {
    seconds: Math.round(frameTimes.length ? frameTimes.reduce((a, b) => a + b, 0) / 1000 : 0),
    fps: Math.round(1000 / mean(frameTimes)),
    frameMsP50: round(percentile(frameTimes, 50)),
    frameMsP95: round(percentile(frameTimes, 95)),
    draws: Math.round(mean(meters.map((m) => m.draws))),
    triangles: Math.round(mean(meters.map((m) => m.triangles))),
    endedAs: finalState,
  },
  consoleErrors,
};
await writeFile(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
console.log(`\nScreenshots and summary: ${outDir}`);

async function meter() {
  const text = (await page.evaluate(() => document.querySelector("#performance-meter")?.textContent)) ?? "";
  const num = (re) => Number((text.match(re)?.[1] ?? "0").replace(/,/g, ""));
  return { fps: num(/(\d+) fps/), draws: num(/(\d+) draws/), triangles: num(/([\d,]+) triangles/) };
}
async function sample(count) {
  const rows = [];
  for (let i = 0; i < count; i++) {
    await page.waitForTimeout(1000);
    rows.push(await meter());
  }
  return {
    fps: Math.round(mean(rows.map((r) => r.fps))),
    draws: Math.round(mean(rows.map((r) => r.draws))),
    triangles: Math.round(mean(rows.map((r) => r.triangles))),
  };
}
function startFrameSampler() {
  return page.evaluate(
    (ms) =>
      new Promise((resolve) => {
        const deltas = [];
        let last = performance.now();
        const stop = performance.now() + ms;
        const step = (now) => {
          deltas.push(now - last);
          last = now;
          if (now < stop) requestAnimationFrame(step);
          else resolve(deltas.slice(1));
        };
        requestAnimationFrame(step);
      }),
    seconds * 1000,
  );
}
function state() {
  return page.evaluate(() => document.querySelector("#performance-meter")?.textContent.match(/· (ready|running|paused|over|countdown)/)?.[1] ?? "unknown");
}
function seeded(seed) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function mean(xs) {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
}
function percentile(xs, p) {
  if (!xs.length) return 0;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}
function round(x) {
  return Math.round(x * 10) / 10;
}
function run(cmd, cmdArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, cmdArgs, { stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}
async function waitFor(target) {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(target);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server at ${target} did not start`);
}
