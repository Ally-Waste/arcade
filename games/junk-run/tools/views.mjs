// Screenshots of fixed views of the district in headed Chrome: the spike's views along the first stops, and one
// view of each landmark. The truck is parked at each pose and the camera given time to settle.
//
//   node games/junk-run/tools/views.mjs [--out dir] [--url http://…/junk-run/] [--no-build] [--only name,name]
//        [--viewport 1920x1080]
//
// Without --url it builds and serves dist/ with vite preview. Prints the measure summary for each view.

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
const out = path.resolve(flag("out", "tools/.cache/junk-run-views"));
const only = flag("only", "").split(",").filter(Boolean);
const [width, height] = flag("viewport", "1920x1080").split("x").map(Number);
await mkdir(out, { recursive: true });

// [name, truck x, z, looking toward x, z]. Positions are on street centrelines in the district frame.
const VIEWS = [
  ["01-start-market-montgomery", "start"],
  ["02-market-st-stop", -150, 150, -400, 400],
  ["03-climbing-powell", -548, 60, -600, -300],
  ["04-california-powell-west", -600, -372, -1000, -350],
  ["05-down-powell-to-market", -610, -300, -520, 300],
  ["06-geary-powell", -560, 151, -480, 83],
  ["07-mission-3rd", 3.6, 274.5, 445, -112],
  ["08-transamerica", -10, -420, -64, -719],
  ["09-salesforce-tower", 160, 230, 445, -112],
  ["10-ferry-building", 480, -460, 740, -753],
  ["11-grace-cathedral", -800, -355, -1000, -350],
  ["12-bay-bridge", 780, -600, 1500, 0],
  ["13-coit-tower", -819, -644, -331, -1519],
  ["14-twin-peaks-down-market", -260, 260, -2700, 2500],
  ["15-union-square", -556, 160, -470, 80],
  ["16-nob-hill-to-fidi", -1221, -378, 200, -300],
  ["17-west-edge", -1300, -147, -2400, -150],
  ["18-soma-alley", 200, 420, 400, 220],
  ["19-junk-at-first-stop", -160, 158, -186, 186],
  ["20-transfer-station", "station"],
  ...[1, 2, 3, 4, 5].map((n) => [`2${n}-pile-${n}`, "pile", n - 1]),
];

let server = null;
let base = flag("url");
if (!base) {
  const vite = path.resolve("node_modules/vite/bin/vite.js");
  if (!args.includes("--no-build")) await run(process.execPath, [vite, "build", "--logLevel", "error", "--config", "games/junk-run/vite.config.js"]);
  const port = 4300 + Math.floor(Math.random() * 500);
  server = spawn(process.execPath, [vite, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: "ignore" });
  base = `http://127.0.0.1:${port}/junk-run/`;
  await waitFor(base);
}

const browser = await chromium.launch({ channel: "chrome", headless: false, args: [`--window-size=${width},${height}`] });
const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${base}${base.includes("?") ? "&" : "?"}measure=1`);
await page.waitForFunction(() => window.__junk?.ready, null, { timeout: 90000 }).catch((e) => {
  console.error(errors.join("\n"));
  throw e;
});
await page.waitForFunction(() => __junk.run.phase !== "title" || document.querySelector("[data-start]")?.hidden === false, null, { timeout: 90000 });
if (await page.evaluate(() => __junk.run.phase === "title")) await page.keyboard.press("Enter");
await page.waitForFunction(() => __junk.run.phase === "driving", null, { timeout: 15000 }).catch((e) => {
  console.error(errors.join("\n"));
  throw e;
});
const city = await page.evaluate(() => __junk.city);

const results = [];
for (const [name, ...pose] of VIEWS) {
  if (only.length && !only.some((o) => name.includes(o))) continue;
  await page.evaluate((pose) => {
    const t = __junk.truck;
    const d = __junk.district;
    // "start", "station", ["pile", i] (18 m back from stop i, facing along the street), or [x, z, toward x, z].
    const named = {
      start: () => {
        const s = __junk.course.start;
        return [s.x, s.z, s.x + Math.sin(s.heading), s.z + Math.cos(s.heading)];
      },
      station: () => {
        const s = __junk.course.transfer;
        const front = s.station.at(-6, -14);
        return [front.x, front.z, s.x, s.z];
      },
      pile: (i) => {
        const j = __junk.course.jobs[i];
        // Make it the assigned stop, so its pile is out on the curb.
        Object.assign(__junk.run, { next: i, target: { kind: "pickup", index: i, ...j } });
        return [j.x - Math.sin(j.heading) * 18, j.z - Math.cos(j.heading) * 18, j.x, j.z];
      },
    };
    const [x, z, tx, tz] = named[pose[0]] ? named[pose[0]](pose[1]) : pose;
    const y = __junk.world.heightAt(x, z);
    Object.assign(t, { x, z, y, groundY: y, heading: Math.atan2(tx - x, tz - z), vx: 0, vz: 0, vy: 0, yawRate: 0 });
  }, pose);
  await page.waitForTimeout(1600);
  await page.evaluate(() => __junkMeasure.reset());
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(out, `${name}.png`) });
  const s = await page.evaluate(() => __junkMeasure.summary(60));
  results.push({ name, draws: s.draws, triangles: s.triangles, gpuMB: s.gpuMB, frameMsP95: s.frameMsP95 });
}
await writeFile(path.join(out, "views.json"), JSON.stringify({ city, results, errors }, null, 2));
console.log(JSON.stringify({ city, results, errors }, null, 2));
await browser.close();
server?.kill();

function run(cmd, a) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, a, { stdio: "inherit" });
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
