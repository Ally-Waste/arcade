import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import worker from "../worker/index.js";
import { GAMES, previewMedia } from "../src/games.js";
import { galleryHTML } from "../src/gallery-html.js";

const assets = { fetch: async (request) => new Response(`asset ${new URL(request.url).pathname}`) };
const visit = (path) => worker.fetch(new Request(`https://arcade.allywaste.com${path}`), { ASSETS: assets });

test("old root links with a query land on Breezeway Rush with the same query", async () => {
  for (const query of ["?input=body", "?measure=1", "?debug=1&obstacle=grill,plank"]) {
    const response = await visit(`/${query}`);
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), `https://arcade.allywaste.com/breezeway-rush/${query}`);
    assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
  }
});

test("the gallery and game pages are served as assets, kept out of search", async () => {
  for (const path of ["/", "/breezeway-rush/", "/breezeway-rush/?input=body", "/previews/breezeway-rush.webp"]) {
    const response = await visit(path);
    assert.equal(response.status, 200, path);
    assert.equal(await response.text(), `asset ${path.split("?")[0]}`);
    assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow");
  }
});

test("every game has its page, its preview media, and a card crediting its author", () => {
  const html = galleryHTML(GAMES);
  for (const { slug, author, build } of GAMES) {
    // A game with its own build keeps its page beside its Vite config.
    const page = build ? `${build.slice(0, build.lastIndexOf("/"))}/index.html` : `${slug}/index.html`;
    assert.ok(existsSync(new URL(`../${page}`, import.meta.url)), page);
    for (const file of Object.values(previewMedia(slug)))
      assert.ok(existsSync(new URL(`../public${file}`, import.meta.url)), file);
    assert.match(html, new RegExp(`href="/${slug}/"`));
    assert.ok(author, `${slug} has an author`);
    assert.ok(html.includes(`> by ${author}<`), `${slug} card credits ${author}`);
  }
  assert.ok(readFileSync(new URL("../index.html", import.meta.url), "utf8").includes("<!-- games -->"));
});

test("a card's loop answers Range, so Safari and Messages' link previews can play it", async () => {
  const path = "/previews/grand-trash-auto.h264.mp4";
  const response = await worker.fetch(new Request(`https://arcade.allywaste.com${path}`, { headers: { Range: "bytes=0-4" } }), { ASSETS: assets });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-range"), `bytes 0-4/${`asset ${path}`.length}`);
  assert.equal(response.headers.get("accept-ranges"), "bytes");
  assert.equal(await response.text(), "asset");
  const whole = await visit(path);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get("accept-ranges"), "bytes");
});
