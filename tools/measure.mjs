// Measures the production build the way a player meets it: cold load, title,
// then the game's own ?measure=1 autoplay (30 s on the route autopilot). Prints one JSON summary and saves screenshots.
//
//   npm run measure                      desktop 1440x900 @2x
//   npm run measure -- --phone           390x844 @3x with touch
//   npm run measure -- --url http://127.0.0.1:5173/   measure a running server
//   npm run measure -- --label after-shadows
//
// Frame times, draw calls and triangles come from src/game/measure.js inside
// the page, so they include every postprocessing pass. Numbers describe this
// machine and this Chrome only.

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
const label = flag("label", phone ? "phone" : "desktop");
const [width, height] = (flag("viewport", phone ? "390x844" : "1440x900"))
  .split("x")
  .map(Number);
const dpr = Number(flag("dpr", phone ? 3 : 2));
const outDir = path.resolve("tools/.cache/measure", label);
await mkdir(outDir, { recursive: true });

// Spawn vite itself rather than an npx wrapper, so killing it at the end
// kills the server and never leaves a stale preview answering the next run.
const vite = path.resolve("node_modules/vite/bin/vite.js");
let server = null;
let url = flag("url");
if (!url) {
  const port = 4300 + Math.floor(Math.random() * 500);
  url = `http://127.0.0.1:${port}/`;
  if (await reachable(url)) throw new Error(`${url} is already serving something`);
  await run(process.execPath, [vite, "build", "--logLevel", "error"]);
  server = spawn(process.execPath, [vite, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], {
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

const measureUrl = url + (url.includes("?") ? "&" : "?") + "measure=1";
const t0 = performance.now();
await page.goto(measureUrl, { waitUntil: "load" });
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
await page.waitForTimeout(4000);
await page.screenshot({ path: path.join(outDir, "play.jpg"), quality: 80 });
await page.waitForFunction(() => window.__measurement, null, { timeout: 90 * 1000 });
const measured = await page.evaluate(() => window.__measurement);
await page.screenshot({ path: path.join(outDir, "card.jpg"), quality: 80 });
await browser.close();
server?.kill();

// transferKB is first load to Play enabled, the budgeted number. The page's
// own count at the end of the run includes what loads after Play, such as
// music, and is kept as runTransferKB.
const summary = {
  label,
  viewport: `${width}x${height}@${dpr}x`,
  url,
  loadMs,
  ...measured,
  transferKB: resources.reduce((s, r) => s + r.kb, 0),
  runTransferKB: measured.transferKB,
  heaviest: resources.slice(0, 8),
  consoleErrors,
};
await writeFile(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
console.log(`\nScreenshots and summary: ${outDir}`);

function run(cmd, cmdArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, cmdArgs, { stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}
async function reachable(target) {
  try {
    return (await fetch(target)).ok;
  } catch {
    return false;
  }
}
async function waitFor(target) {
  for (let i = 0; i < 100; i++) {
    if (await reachable(target)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`Server at ${target} did not start`);
}
