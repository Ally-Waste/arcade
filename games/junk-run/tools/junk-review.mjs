// Screenshots of the junk review page (tools/junk-review.html) in headed Chrome: every item in a row from the
// chase distance, close up and far off, the seed variants, and three piles.
//
//   node games/junk-run/tools/junk-review.mjs [--out dir] [--sun back] [--only name,name]
//
// Serves the game root with the vite dev server on a free port, and stops it when done.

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
const out = path.resolve(flag("out", "tools/.cache/junk-review"));
const sun = flag("sun", "front");
const only = flag("only", "").split(",").filter(Boolean);
await mkdir(out, { recursive: true });

const VIEWS = ["items-chase", "items-far", "items-close-a", "items-close-b", "variants", "piles-chase", "piles-far", "pile-1", "pile-2", "pile-3", "hero-a", "hero-b", "hero-c"];

const port = 5300 + Math.floor(Math.random() * 500);
const vite = path.resolve("node_modules/vite/bin/vite.js");
const server = spawn(process.execPath, [vite, "--config", "games/junk-run/vite.config.js", "--port", String(port), "--strictPort"], { stdio: "ignore" });
const url = `http://127.0.0.1:${port}/junk-run/tools/junk-review.html?sun=${sun}`;
let browser;
try {
  await waitFor(url);
  browser = await chromium.launch({ channel: "chrome", headless: false, args: ["--window-size=1920,1080"] });
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForFunction(() => window.__ready, null, { timeout: 90000 }).catch((e) => {
    console.error(errors.join("\n"));
    throw e;
  });
  const stats = await page.evaluate(() => window.stats);
  await writeFile(path.join(out, `stats-${sun}.json`), JSON.stringify(stats, null, 2));
  console.log(JSON.stringify(stats, null, 2));
  for (const name of VIEWS) {
    if (only.length && !only.includes(name)) continue;
    await page.evaluate((name) => window.view(name), name);
    await page.waitForTimeout(150);
    const file = path.join(out, `${name}-${sun}.png`);
    await page.screenshot({ path: file });
    console.log(file);
  }
  if (errors.length) console.error(errors.join("\n"));
} finally {
  await browser?.close();
  server.kill();
}

async function waitFor(target) {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(target)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no server at ${target}`);
}
