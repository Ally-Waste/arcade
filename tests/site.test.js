import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import worker from "../worker/index.js";
import { GAMES, gameHref, previewMedia } from "../src/games.js";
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

test("every game has its page or its own site, its preview media, and a card crediting its author", () => {
  const html = galleryHTML(GAMES);
  for (const game of GAMES) {
    const { slug, href, author } = game;
    if (href) assert.match(href, /^https:\/\//, `${slug} links to its own site`);
    else assert.ok(existsSync(new URL(`../${slug}/index.html`, import.meta.url)), `${slug}/index.html`);
    for (const file of Object.values(previewMedia(slug)))
      assert.ok(existsSync(new URL(`../public${file}`, import.meta.url)), file);
    assert.ok(html.includes(`href="${gameHref(game)}"`), `${slug} card links to ${gameHref(game)}`);
    assert.ok(author, `${slug} has an author`);
    assert.ok(html.includes(`> by ${author}<`), `${slug} card credits ${author}`);
  }
  assert.ok(readFileSync(new URL("../index.html", import.meta.url), "utf8").includes("<!-- games -->"));
});
