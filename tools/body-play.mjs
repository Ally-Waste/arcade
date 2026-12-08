import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const clip = path.resolve(args.find((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--")) ?? "");
const outDir = path.resolve(flag("out", "tools/.cache/body-play"));
await mkdir(outDir, { recursive: true });

const vite = path.resolve("node_modules/vite/bin/vite.js");
let server = null;
let url = flag("url");
if (!url) {
  const port = 4300 + Math.floor(Math.random() * 500);
  url = `http://127.0.0.1:${port}/`;
  await run(process.execPath, [vite, "build", "--logLevel", "error"]);
  server = spawn(process.execPath, [vite, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: "ignore" });
  await waitFor(url);
}

const browser = await chromium.launch({
  channel: "chrome",
  headless: false,
  args: [
    "--window-size=1920,1080",
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-video-capture=${clip}`,
    "--autoplay-policy=no-user-gesture-required",
  ],
});
// The game's page in the arcade.
const game = new URL("breezeway-rush/", url).href;
const summary = { url: game, clip, body: {}, normal: {}, button: {} };
try {
  summary.body = await playBody();
  summary.normal = await playNormal();
  summary.button = await playFromButton();
} finally {
  await browser.close();
  server?.kill();
}
await writeFile(path.join(outDir, "summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));

async function newPage() {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  const requests = [],
    errors = [];
  page.on("request", (r) => {
    const { protocol, pathname } = new URL(r.url());
    if (protocol.startsWith("http")) requests.push(pathname);
  });
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.addInitScript(() => {
    window.__cameraCalls = 0;
    const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = (...a) => {
      window.__cameraCalls++;
      return getUserMedia(...a);
    };
  });
  return { page, requests, errors };
}

function bodyFiles(requests) {
  return requests.filter((p) => /body|vision_wasm|\.task$/.test(p));
}

async function playBody() {
  const { page, requests, errors } = await newPage();
  await page.goto(`${game}?input=body&debug=1`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__model && !document.querySelector("#play-button").disabled, null, { timeout: 120000 });
  const t0 = Date.now();
  const timeline = [];
  const shots = {};
  const shot = async (name) => {
    if (shots[name]) return;
    shots[name] = path.join(outDir, `${name}.png`);
    await page.screenshot({ path: shots[name] });
  };
  const read = () =>
    page.evaluate(() => {
      const m = window.__model;
      return {
        state: m.state,
        lane: m.lane,
        y: Math.round(m.y * 100) / 100,
        slide: m.slide > 0,
        cue: document.querySelector(".body-cue:not([hidden]) span")?.textContent ?? null,
        meter: document.querySelector("#performance-meter")?.textContent ?? "",
      };
    });
  const seen = { lanes: new Set(), jump: false, slide: false, starts: 0, pauses: 0, resumes: 0, overs: 0, restarts: 0 };
  let last = {},
    forced = false,
    fps = [];
  while (Date.now() - t0 < 150000) {
    const s = await read();
    const at = (Date.now() - t0) / 1000;
    if (s.state !== last.state || s.lane !== last.lane || s.cue !== last.cue)
      timeline.push({ at, state: s.state, lane: s.lane, cue: s.cue });
    if (s.state === "running") {
      seen.lanes.add(s.lane);
      if (s.y > 0.05) seen.jump = true;
      if (s.slide) seen.slide = true;
      const f = Number(s.meter.match(/^(\d+) fps/)?.[1]);
      if (f) fps.push(f);
    }
    if (last.state === "countdown" && s.state === "running") seen[seen.overs ? "restarts" : "starts"]++;
    if (last.state === "running" && s.state === "paused") seen.pauses++;
    if (last.state === "paused" && s.state === "running") seen.resumes++;
    if (last.state === "running" && s.state === "over") seen.overs++;
    if (s.state === "ready" && s.cue === "Stand in frame") await shot("title-stand");
    if (s.state === "ready" && s.cue === "Raise both hands") await shot("title-hands");
    if (s.state === "running" && last.lane !== undefined && s.lane !== last.lane) await shot("running-lane");
    if (s.state === "running" && s.y > 0.5) await shot("running-jump");
    if (s.state === "paused" && s.cue) await shot("paused-away");
    if (s.state === "over" && s.cue === "Raise both hands") await shot("over-hands");
    if (seen.restarts) {
      await shot("restarted");
      break;
    }
    if (s.state === "running" && seen.resumes && !forced) {
      forced = true;
      await endRunWithCart(page);
    }
    last = s;
    await page.waitForTimeout(50);
  }
  fps.sort((a, b) => a - b);
  return {
    seconds: (Date.now() - t0) / 1000,
    ...seen,
    lanes: [...seen.lanes].sort(),
    cameraCalls: await page.evaluate(() => window.__cameraCalls),
    fpsWhileRunning: fps.length ? { min: fps[0], median: fps[fps.length >> 1], max: fps.at(-1) } : null,
    bodyRequests: bodyFiles(requests),
    timeline,
    shots,
    errors,
  };
}

function endRunWithCart(page) {
  return page.evaluate(() => {
    const m = window.__model;
    m.lives = 1;
    m.invincible = 0;
    m.items.push({ id: "force-over", type: "cart", lane: m.lane, z: 1.5, done: false });
  });
}

async function playNormal() {
  const { page, requests, errors } = await newPage();
  await page.goto(game, { waitUntil: "load" });
  await page.waitForFunction(() => !document.querySelector("#play-button").disabled, null, { timeout: 120000 });
  await page.waitForTimeout(500);
  const offered = await page.evaluate(() => !document.querySelector("#body-button").hidden);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(5000);
  return {
    cameraCalls: await page.evaluate(() => window.__cameraCalls),
    bodyRequests: bodyFiles(requests),
    bodyCam: await page.evaluate(() => Boolean(document.querySelector(".body-cam"))),
    offered,
    errors,
  };
}

// Without the parameter: the title offers body mode; choosing it starts the camera and the cues, and Stop camera
// turns it off and puts the keyboard hint back.
async function playFromButton() {
  const { page, requests, errors } = await newPage();
  await page.goto(`${game}?debug=1`, { waitUntil: "load" });
  await page.waitForFunction(() => !document.querySelector("#play-button").disabled && !document.querySelector("#body-button").hidden, null, { timeout: 120000 });
  await page.click("#body-button");
  await page.waitForSelector(".body-cam", { timeout: 5000 });
  const loading = await page.evaluate(() => ({ cue: document.querySelector(".body-cue span")?.textContent, note: document.querySelector(".body-private")?.textContent }));
  await page.waitForSelector(".body-cam.live", { timeout: 120000 });
  await page.waitForFunction(() => document.querySelector(".body-cue:not([hidden]) span")?.textContent === "Raise both hands", null, { timeout: 60000 });
  await page.screenshot({ path: path.join(outDir, "button-hands.png") });
  const hint = await page.evaluate(() => ({ body: !document.querySelector("#body-hint").hidden, keys: !document.querySelector("#keys-hint").hidden, button: !document.querySelector("#body-button").hidden }));
  await page.click(".body-stop");
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ cam: Boolean(document.querySelector(".body-cam")), keys: !document.querySelector("#keys-hint").hidden, button: !document.querySelector("#body-button").hidden }));
  return { loading, hint, after, cameraCalls: await page.evaluate(() => window.__cameraCalls), bodyRequests: bodyFiles(requests).length, errors };
}

function run(cmd, argv) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, argv, { stdio: "inherit" });
    child.on("exit", (code) => (code ? reject(new Error(`${cmd} exited ${code}`)) : resolve()));
  });
}
async function waitFor(target) {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(target)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${target} never answered`);
}
