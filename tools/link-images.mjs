// Makes the link-preview images (src/link-meta.js) from the gallery's
// posters, at 1200 x 630: public/og.jpg, every game's card under the arcade's
// name, and public/og/<slug>.jpg, one game's poster. Run it again after a
// card's poster changes (tools/capture-preview.mjs).
//
//   node tools/link-images.mjs
//
// Drawn in headless Chrome, as the posters are.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { GAMES, previewMedia } from "../src/games.js";
import { linkImage } from "../src/link-meta.js";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright-core");

const dataUrl = async (file, type) => `data:${type};base64,${(await readFile(file)).toString("base64")}`;
const poster = (slug) => dataUrl(path.join("public", previewMedia(slug).poster), "image/webp");
const logo = await dataUrl("public/ally-logo.svg", "image/svg+xml");
const pixel = await dataUrl("public/geist-pixel-square.woff2", "font/woff2");
const escape = (text) => text.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);

// The site header's mark: the Ally leaf and wordmark, a rule, ARCADE.
const brand = (h) => `<span class="brand" style="--h:${h}px"><span class="leaf"></span><span class="word"></span><span class="arcade">ARCADE</span></span>`;
const page = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: "Geist Pixel"; src: url(${pixel}) format("woff2"); }
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; background: #262626; }
  .brand { display: inline-flex; align-items: center; height: var(--h); gap: calc(var(--h) * 59 / 178); }
  .leaf, .word { display: block; height: 100%; -webkit-mask: url("${logo}") no-repeat; -webkit-mask-size: auto 100%; }
  .leaf { width: calc(var(--h) * 176 / 178); -webkit-mask-position: left center; background: #7eb141; }
  .word { width: calc(var(--h) * 720 / 178); -webkit-mask-position: right center; background: #fff; }
  .arcade { font: calc(var(--h) * 0.84) / var(--h) "Geist Pixel", monospace; color: #daecc8; padding-left: calc(var(--h) * 0.6); border-left: 1px solid rgba(255,255,255,.2); text-shadow: 0 0 calc(var(--h) * 0.6) rgba(126,177,65,.55); }
</style></head><body>${body}</body></html>`;

// The gallery: every card, three to a row, under the arcade's mark.
async function gallery() {
  const cols = 3;
  const rows = Math.ceil(GAMES.length / cols);
  const cards = (await Promise.all(GAMES.map(async (g) => `<figure><img src="${await poster(g.slug)}" alt=""><figcaption>${escape(g.title)}</figcaption></figure>`))).join("");
  return page(`<style>
    body { background: radial-gradient(ellipse 80% 60% at 50% 0%, rgba(126,177,65,.22), transparent 70%), linear-gradient(#262626, #202020); padding: 34px 40px 40px; display: flex; flex-direction: column; gap: 26px; }
    header { display: flex; align-items: center; justify-content: center; }
    .grid { flex: 1; display: grid; grid-template-columns: repeat(${cols}, 1fr); grid-template-rows: repeat(${rows}, 1fr); gap: 16px; min-height: 0; }
    figure { margin: 0; position: relative; border-radius: 12px; overflow: hidden; box-shadow: 0 0 0 1px rgba(255,255,255,.12), 0 18px 40px rgba(0,0,0,.45); }
    figure img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    figure::after { content: ""; position: absolute; inset: 0; background: linear-gradient(to top, rgba(34,46,24,.92), rgba(34,46,24,.4) 30%, transparent 55%); }
    figcaption { position: absolute; left: 14px; bottom: 10px; z-index: 1; font: 600 19px/1.2 system-ui, sans-serif; color: #fff; letter-spacing: -0.01em; }
  </style><header>${brand(34)}</header><div class="grid">${cards}</div>`);
}

// One game: its poster across the whole image, the arcade's mark in a corner.
async function game(slug) {
  return page(`<style>
    img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    .chip { position: absolute; left: 28px; bottom: 26px; padding: 12px 16px; border-radius: 10px; background: rgba(38,38,38,.82); box-shadow: 0 0 0 1px rgba(255,255,255,.14), 0 10px 30px rgba(0,0,0,.4); }
  </style><img src="${await poster(slug)}" alt=""><span class="chip">${brand(22)}</span>`);
}

const browser = await chromium.launch({ channel: "chrome", headless: true });
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await mkdir("public/og", { recursive: true });
for (const [file, html] of [[linkImage(), await gallery()], ...(await Promise.all(GAMES.map(async (g) => [linkImage(g.slug), await game(g.slug)])))]) {
  await tab.setContent(html, { waitUntil: "load" });
  await tab.evaluate(() => document.fonts.ready);
  await writeFile(path.join("public", file), await tab.screenshot({ type: "jpeg", quality: 86 }));
  console.log(`public${file}`);
}
await browser.close();
