// Presses Play on a fresh browser and reports the frames around the press:
// the worst frame in the 300 ms after it, the title screen's worst frame in
// the 3 s before it, and how many WebGL programs were linked from the press
// to 2.5 s into the run. Anything linked there is a shader warmUp() missed.
//
//   npx vite build && npx vite preview --port 4173
//   node tools/play-stall.mjs --url http://127.0.0.1:4173/breezeway-rush/           desktop, high tier
//   node tools/play-stall.mjs --url http://127.0.0.1:4173/breezeway-rush/ --phone   390x844 @3x, low tier
//   node tools/play-stall.mjs --url ... --runs 5

import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const url = flag("url");
if (!url) throw new Error("--url is required");
const phone = args.includes("--phone");
const runs = Number(flag("runs", 1));

const results = [];
for (let run = 0; run < runs; run++) {
  // A fresh browser each run, so the audio service and GPU caches start cold
  // the way a first visit does.
  const browser = await chromium.launch({ channel: "chrome", headless: false });
  const context = await browser.newContext(
    phone
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }
      : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 },
  );
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__frames = [];
    const tick = (now) => {
      window.__frames.push(now);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    addEventListener("pointerdown", () => (window.__pressAt ??= performance.now()), true);
  });
  await page.goto(url + (url.includes("?") ? "&" : "?") + "debug=1", { waitUntil: "load" });
  await page.waitForFunction(
    () => window.__world && !document.querySelector("#play-button").disabled,
    null,
    { timeout: 120000 },
  );
  await page.waitForTimeout(3500);
  await page.evaluate(() => {
    window.__programs = window.__world.renderer.info.programs.length;
    const watch = () => {
      if (window.__model.state === "running") window.__runningAt ??= performance.now();
      requestAnimationFrame(watch);
    };
    requestAnimationFrame(watch);
  });
  await (phone ? page.tap("#play-button") : page.click("#play-button"));
  await page.waitForFunction(
    () => window.__runningAt && performance.now() - window.__runningAt > 2500,
    null,
    { timeout: 20000 },
  );
  const result = await page.evaluate(() => {
    const f = window.__frames,
      press = window.__pressAt;
    const gaps = f.slice(1).map((t, i) => ({ t, ms: t - f[i] }));
    const worst = (from, to) =>
      Math.max(...gaps.filter((g) => g.t > from && g.t <= to).map((g) => g.ms));
    return {
      quality: window.__world.quality,
      pressWorstMs: +worst(press, press + 300).toFixed(1),
      titleWorstMs: +worst(press - 3000, press).toFixed(1),
      programsLinkedAfterPress: window.__world.renderer.info.programs.length - window.__programs,
    };
  });
  results.push(result);
  console.log(JSON.stringify({ run, ...result }));
  await browser.close();
}
const press = results.map((r) => r.pressWorstMs).sort((a, b) => a - b);
console.log(
  JSON.stringify({
    runs,
    pressWorstMs: { median: press[Math.floor(press.length / 2)], max: press.at(-1) },
    programsLinkedAfterPress: Math.max(...results.map((r) => r.programsLinkedAfterPress)),
  }),
);
