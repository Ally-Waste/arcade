// Verifies the music on the production build in real browsers.
//   npm run music && node tools/music/verify-music.mjs
// Chrome: nothing loads before the first gesture, title then stems on a
// barline at countdown, stems follow intensity, pause ducks, game over powers
// down and the sting ends in silence, mute, character swap and a suspended
// context. Chrome and WebKit: every loop seam renders click-free through an
// OfflineAudioContext, and the stems stay aligned with their source WAVs.
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { BAR, PAD, TRACKS, STEMS, intensity, stemGains } from "../../src/game/music-tracks.js";

const require = createRequire(import.meta.url);
const { chromium, webkit } = require("playwright-core");
const wavDir = path.resolve("tools/.cache/music");
const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail === undefined ? "" : `  ${JSON.stringify(detail)}`}`);
};

const vite = path.resolve("node_modules/vite/bin/vite.js");
await new Promise((resolve, reject) =>
  spawn(process.execPath, [vite, "build", "--logLevel", "error"], { stdio: "inherit" }).on("exit", (c) => (c ? reject(new Error("build failed")) : resolve())),
);
const port = 4800 + Math.floor(Math.random() * 400);
const url = `http://127.0.0.1:${port}/breezeway-rush/`;
const server = spawn(process.execPath, [vite, "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: "ignore" });
for (let i = 0; i < 100; i++) {
  try {
    if ((await fetch(url)).ok) break;
  } catch {}
  await new Promise((r) => setTimeout(r, 200));
}

// Serves the renderer's WAVs to the page so decoded files can be compared
// with their sources.
async function serveSources(page) {
  await page.route("**/__source/*.wav", async (route) => {
    const name = path.basename(new URL(route.request().url()).pathname);
    route.fulfill({ body: await readFile(path.join(wavDir, name)), contentType: "audio/wav" });
  });
}

// Runs in the page: decodes every file in `formats`, renders each loop seam
// through an OfflineAudioContext, and finds each file's lag against its WAV.
async function seamReport(page, formats) {
  return page.evaluate(
    async ({ formats, tracks, stems, PAD }) => {
      const RATE = 48000;
      const decoder = new OfflineAudioContext(2, RATE, RATE);
      const get = async (p) => decoder.decodeAudioData(await (await fetch(p)).arrayBuffer());
      const out = [];
      for (const format of formats)
        for (const [name, { bars }] of Object.entries(tracks)) {
          if (!bars) continue;
          let buffer;
          try {
            buffer = await get(`/assets/audio/${name}.${format}`);
          } catch (e) {
            out.push({ name, format, error: String(e) });
            continue;
          }
          const L = Math.round(bars * (240 / 124) * RATE) / RATE;
          const span = 0.1;
          const ctx = new OfflineAudioContext(2, Math.round(span * RATE), RATE);
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.loop = true;
          src.loopStart = PAD;
          src.loopEnd = PAD + L;
          src.connect(ctx.destination);
          src.start(0, PAD + L - span / 2);
          const played = await ctx.startRendering();
          // A click is high-frequency energy. Compare the second difference
          // over 2 ms around the seam with the same 2 ms of the unbroken file
          // (its own periodic continuation), and with every 2 ms of the file.
          const from = Math.round((PAD + L - span / 2) * RATE);
          const seamAt = Math.round((span / 2) * RATE);
          const hf = (ch, at) => {
            let e = 0;
            for (let i = at - 48; i < at + 48; i++) {
              const d = ch[i + 1] - 2 * ch[i] + ch[i - 1];
              e += d * d;
            }
            return e;
          };
          let seamHF = 0;
          let unbrokenHF = 0;
          let noise = 0;
          let signal = 0;
          const windows = [];
          for (let c = 0; c < 2; c++) {
            const y = played.getChannelData(c);
            const x = buffer.getChannelData(c);
            seamHF += hf(y, seamAt);
            unbrokenHF += hf(x, from + seamAt);
            for (let i = 0; i < y.length; i++) {
              noise += (y[i] - x[from + i]) ** 2;
              signal += x[from + i] ** 2;
            }
            for (let k = 0, at = 100; at < x.length - 100; k++, at += 960) windows[k] = (windows[k] ?? 0) + hf(x, at);
          }
          windows.sort((a, b) => a - b);
          const p99 = windows[Math.floor(windows.length * 0.99)];
          const db = (v) => +(10 * Math.log10(v)).toFixed(1);
          const entry = {
            name,
            format,
            decodedSeconds: +buffer.duration.toFixed(4),
            seamVsUnbrokenDb: db(seamHF / unbrokenHF),
            seamVsFileP99Db: db(seamHF / p99),
            continuitySnrDb: db(signal / noise),
          };
          if (stems.includes(name) || name === "title") {
            const ref = await get(`/__source/${name}.wav`);
            const a = ref.getChannelData(0);
            const b = buffer.getChannelData(0);
            const start = Math.round((PAD + 1.0) * RATE);
            const win = Math.round(0.25 * RATE);
            const corr = (lag) => {
              let s = 0;
              let ea = 0;
              let eb = 0;
              for (let i = 0; i < win; i++) {
                const va = a[start + i];
                const vb = b[start + i + lag] ?? 0;
                s += va * vb;
                ea += va * va;
                eb += vb * vb;
              }
              return s / Math.sqrt(ea * eb || 1);
            };
            let best = { lag: 0, r: -2 };
            for (let lag = -8000; lag <= 8000; lag += 8) {
              const r = corr(lag);
              if (r > best.r) best = { lag, r };
            }
            for (let lag = best.lag - 8; lag <= best.lag + 8; lag++) {
              const r = corr(lag);
              if (r > best.r) best = { lag, r };
            }
            entry.lagSamples = best.lag;
            entry.lagCorrelation = +best.r.toFixed(4);
          }
          out.push(entry);
        }
      // Drift: three stems looping together for three cycles, compared with
      // their first cycle.
      for (const format of formats) {
        let buffers;
        try {
          buffers = await Promise.all(stems.map((s) => get(`/assets/audio/${s}.${format}`)));
        } catch {
          continue;
        }
        const L = Math.round(tracks.base.bars * (240 / 124) * RATE) / RATE;
        const ctx = new OfflineAudioContext(2, Math.round((3 * L + 0.6) * RATE), RATE);
        for (const buffer of buffers) {
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.loop = true;
          src.loopStart = PAD;
          src.loopEnd = PAD + L;
          src.connect(ctx.destination);
          src.start(0, PAD);
        }
        const mix = await ctx.startRendering();
        let drift = 0;
        let level = 0;
        for (let c = 0; c < 2; c++) {
          const y = mix.getChannelData(c);
          const t0 = Math.round(0.3 * RATE);
          const shift = Math.round(2 * L * RATE);
          for (let i = 0; i < Math.round(0.3 * RATE); i++) {
            drift = Math.max(drift, Math.abs(y[t0 + i + shift] - y[t0 + i]));
            level = Math.max(level, Math.abs(y[t0 + i]));
          }
        }
        out.push({ name: "stems x3 cycles", format, driftAfterTwoLoops: +drift.toFixed(6), level: +level.toFixed(3) });
      }
      return out;
    },
    { formats, tracks: TRACKS, stems: STEMS, PAD },
  );
}

function judgeSeams(engine, report) {
  for (const r of report) {
    if (r.error) {
      check(`${engine} decodes ${r.name}.${r.format}`, false, r.error);
      continue;
    }
    if (r.name === "stems x3 cycles") {
      check(`${engine} ${r.format} stems repeat exactly after two loops`, r.driftAfterTwoLoops < 1e-4, r);
      continue;
    }
    // Click-free: the seam's high-frequency energy is within 3 dB of the
    // unbroken file's, or 20 dB under the file's loud transients.
    check(`${engine} ${r.name}.${r.format} seam is click-free`, r.seamVsUnbrokenDb < 3 || r.seamVsFileP99Db < -20, r);
  }
  for (const format of new Set(report.filter((r) => r.lagSamples !== undefined).map((r) => r.format))) {
    const lags = report.filter((r) => r.format === format && r.lagSamples !== undefined && STEMS.includes(r.name));
    check(
      `${engine} ${format} stems share one lag against their sources`,
      lags.length === 3 && new Set(lags.map((r) => r.lagSamples)).size === 1 && lags.every((r) => r.lagCorrelation > 0.9),
      lags.map((r) => ({ name: r.name, lag: r.lagSamples, r: r.lagCorrelation })),
    );
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Chrome: the game itself ---
const chrome = await chromium.launch({ channel: "chrome", headless: true });
const page = await (await chrome.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
const audioRequests = [];
page.on("request", (r) => r.url().includes("/assets/audio/") && audioRequests.push({ url: r.url().replace(url, "/"), at: Date.now() }));
await serveSources(page);
await page.goto(`${url}?debug`, { waitUntil: "load" });
await page.waitForFunction(() => !document.querySelector("#play-button")?.disabled, null, { timeout: 120000 });
await sleep(1500);
check("no music requested and no audio context before any gesture", audioRequests.length === 0 && (await page.evaluate(() => window.__audio.context === null)), {
  requests: audioRequests.length,
});

const snap = () => page.evaluate(() => window.__audio.music?.snapshot() ?? null);
const rmsOver = async (ms) => {
  const values = [];
  for (let t = 0; t < ms; t += 100) {
    values.push((await snap()).rmsDb);
    await sleep(100);
  }
  return 10 * Math.log10(values.reduce((s, v) => s + 10 ** (v / 10), 0) / values.length);
};

await page.click("#game-stage", { position: { x: 20, y: 20 } });
await page.waitForFunction(() => window.__audio.music?.snapshot().scene === "title", null, { timeout: 20000 });
const title = await snap();
const titleRms = await rmsOver(1500);
const formats = [...new Set(audioRequests.map((r) => r.url.split(".").pop()))];
check("first click loads one format and starts the title loop", title.scene === "title" && titleRms > -45 && formats.length === 1, {
  formats,
  titleRmsDb: +titleRms.toFixed(1),
  requests: audioRequests.map((r) => r.url),
});

await page.evaluate(() => {
  window.__model.lives = 99;
});
await page.click("#play-button");
const atClick = await snap();
await page.waitForFunction(() => window.__audio.music.snapshot().scene === "run", null, { timeout: 5000 });
const run = await snap();
const barsFromTitle = (run.clock - title.clock) / BAR;
check("countdown switches to the stems on a title barline", Math.abs(barsFromTitle - Math.round(barsFromTitle)) < 1e-6 && run.clock >= atClick.now && run.clock - atClick.now <= BAR + 0.06, {
  barsFromTitle: +barsFromTitle.toFixed(6),
  waitSeconds: +(run.clock - atClick.now).toFixed(3),
});
await sleep(2500);
// Invincible, so a crash cannot reset the combo mid-check. Pickups still
// raise the multiplier, so each sample is compared with the gains the live
// speed and multiplier ask for, taken once the gains have settled.
await page.evaluate(() => Object.assign(window.__model, { lives: 99, invincible: 1e9, combo: 0 }));
async function gainsAt(setup) {
  for (let attempt = 0; attempt < 6; attempt++) {
    await page.evaluate(setup);
    const before = await page.evaluate(() => window.__model.multiplier);
    await sleep(1200);
    const { speed, multiplier } = await page.evaluate(() => ({ speed: window.__model.speed, multiplier: window.__model.multiplier }));
    if (multiplier !== before) continue;
    const gains = (await snap()).voices.map((v) => +v.gain.toFixed(2));
    const want = stemGains(intensity(speed, multiplier)).map((g) => +g.toFixed(2));
    return { speed: +speed.toFixed(1), multiplier, gains, want };
  }
  return null;
}
const low = await gainsAt(() => Object.assign(window.__model, { distance: 0, combo: 0 }));
const baseRms = await rmsOver(1500);
const mid = await gainsAt(() => Object.assign(window.__model, { distance: 600, combo: 0 }));
const high = await gainsAt(() => Object.assign(window.__model, { combo: 32 }));
const fullRms = await rmsOver(1500);
const running = await snap();
const close = (r) => r && r.gains.every((g, k) => Math.abs(g - r.want[k]) < 0.05);
check("stems cross-fade with speed and multiplier", close(low) && close(mid) && close(high) && low.gains[2] < 0.03 && mid.gains[2] > 0.2 && mid.gains[2] < 0.6 && high.gains[2] > 0.97, {
  low,
  mid,
  high,
  baseRmsDb: +baseRms.toFixed(1),
  fullRmsDb: +fullRms.toFixed(1),
});

await page.evaluate(() => window.__model.command("pause"));
await sleep(600);
const pausedRms = await rmsOver(1500);
const paused = await snap();
const duckDb = 20 * Math.log10(paused.bus / running.bus);
check("pause ducks the music by about 10 dB behind a low-pass", duckDb < -9.5 && duckDb > -11.5 && fullRms - pausedRms >= 7 && paused.cutoff < 1000 && paused.scene === "run", {
  busDuckDb: +duckDb.toFixed(1),
  measuredDropDb: +(fullRms - pausedRms).toFixed(1),
  cutoff: Math.round(paused.cutoff),
});
await page.evaluate(() => window.__model.command("pause"));
await sleep(800);
const resumedRms = await rmsOver(1000);
check("resume restores the level", Math.abs(resumedRms - fullRms) < 3, { resumedRmsDb: +resumedRms.toFixed(1) });

await page.evaluate(() => {
  window.__model.lives = 1;
  window.__model.invincible = 0;
});
await page.waitForFunction(() => window.__model.state === "over", null, { timeout: 60000 });
await sleep(1400);
const over = await snap();
const stemsStopped = over.voices.filter((v) => v.name !== "sting").every((v) => v.rate < 0.01 && v.gain < 0.01);
check("game over powers the stems down and plays the sting", over.scene === "over" && stemsStopped && over.voices.some((v) => v.name === "sting") && over.voices.length === 4, over.voices);
await sleep(10000);
const afterRms = await rmsOver(1000);
check("the result card is silent once the sting ends", afterRms < -80, { rmsDb: +afterRms.toFixed(1) });

await page.click("#again-button");
await page.waitForFunction(() => window.__audio.music.snapshot().scene === "run", null, { timeout: 5000 });
await sleep(1500);
check("play again restarts the stems", (await rmsOver(1000)) > -50);

// Play again during the power-down: the dying run must fade out, not play on
// under the new one.
await page.evaluate(() => Object.assign(window.__model, { lives: 1, invincible: 0 }));
await page.waitForFunction(() => window.__model.state === "over", null, { timeout: 60000 });
await sleep(300);
await page.click("#again-button");
await sleep(1500);
const quick = await snap();
check("play again during the power-down leaves only the new stems", quick.scene === "run" && quick.voices.length === 3 && quick.voices.every((v) => v.rate === 1), quick.voices);
await page.evaluate(() => Object.assign(window.__model, { lives: 99, invincible: 1e9 }));
await page.waitForFunction(() => window.__model.state === "running", null, { timeout: 5000 });
await page.evaluate(() => window.__model.command("pause"));
await page.click("#pause-home");
await sleep(800);
const home = await snap();
check("menu returns to the title loop", home.scene === "title" && home.voices.length === 1 && (await rmsOver(1000)) > -45);

await page.click("#sound-button");
await sleep(600);
const mutedRms = await rmsOver(800);
await page.click("#sound-button");
await sleep(800);
const unmutedRms = await rmsOver(800);
check("the sound button mutes and restores the music", mutedRms < -80 && unmutedRms > -45, { mutedRmsDb: +mutedRms.toFixed(1), unmutedRmsDb: +unmutedRms.toFixed(1) });

const before = (await snap()).clock;
await page.evaluate(() => document.querySelector("[data-dialog='settings']")?.click());
await page.waitForSelector("#character-setting");
const current = await page.$eval("#character-setting", (el) => el.value);
await page.selectOption("#character-setting", current === "squirrel" ? "valet" : "squirrel");
await sleep(2500);
await page.keyboard.press("Escape");
const swapped = await snap();
check("a character swap leaves the music playing", swapped.scene === "title" && swapped.clock === before && (await rmsOver(800)) > -45);

await page.evaluate(() => window.__audio.context.suspend());
await sleep(300);
const suspended = await page.evaluate(() => window.__audio.context.state);
await page.click("#game-stage", { position: { x: 20, y: 20 } });
await sleep(500);
check("a tap resumes a suspended context", suspended === "suspended" && (await page.evaluate(() => window.__audio.context.state)) === "running");

judgeSeams("chrome", await seamReport(page, ["ogg", "m4a"]));
check("no console errors in Chrome", errors.length === 0, errors);

// A touch tap on a phone-sized page is the gesture that starts audio.
const phone = await (await chrome.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
const phoneErrors = [];
phone.on("pageerror", (e) => phoneErrors.push(String(e)));
await phone.goto(`${url}?debug`, { waitUntil: "load" });
await phone.waitForFunction(() => !document.querySelector("#play-button")?.disabled, null, { timeout: 120000 });
await phone.tap("#game-stage", { position: { x: 20, y: 20 } });
await phone.waitForFunction(() => window.__audio.music?.snapshot().scene === "title", null, { timeout: 20000 }).catch(() => {});
const tapped = await phone.evaluate(() => ({ state: window.__audio.context?.state, by: window.__audio.unlockedBy, scene: window.__audio.music?.snapshot().scene }));
check("a touch tap starts audio on a phone viewport", tapped.state === "running" && tapped.scene === "title" && phoneErrors.length === 0, { ...tapped, errors: phoneErrors });
await chrome.close();

// --- WebKit: what Safari decodes ---
const wk = await webkit.launch({ headless: true });
const wkPage = await (await wk.newContext()).newPage();
await serveSources(wkPage);
const wkErrors = [];
wkPage.on("pageerror", (e) => wkErrors.push(String(e)));
await wkPage.goto(`${url}?debug`, { waitUntil: "load" });
await wkPage.waitForFunction(() => !document.querySelector("#play-button")?.disabled, null, { timeout: 120000 });
await wkPage.click("#game-stage", { position: { x: 20, y: 20 } });
await wkPage.waitForFunction(() => window.__audio.music?.snapshot().scene === "title", null, { timeout: 30000 }).catch(() => {});
const wkAudio = await wkPage.evaluate(() => ({ state: window.__audio.context?.state, scene: window.__audio.music?.snapshot().scene, loaded: window.__audio.music?.snapshot().loaded }));
check("WebKit: a click starts the context and the title loop with no page errors", wkAudio.state === "running" && wkAudio.scene === "title" && wkErrors.length === 0, { ...wkAudio, errors: wkErrors });
const opus = await wkPage.evaluate(() => new Audio().canPlayType('audio/ogg; codecs="opus"'));
console.log(`WebKit canPlayType opus: "${opus}", so music.js tries ${opus === "probably" ? "ogg" : "m4a"} first`);
judgeSeams("webkit", await seamReport(wkPage, opus === "probably" ? ["ogg", "m4a"] : ["m4a"]));
await wk.close();
server.kill();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
