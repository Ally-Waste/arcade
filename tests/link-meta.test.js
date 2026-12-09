import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { GAMES } from "../src/games.js";
import { linkCard, linkImage, withLinkTags } from "../src/link-meta.js";

test("the gallery and every game have a link-preview image", () => {
  for (const file of [linkImage(), ...GAMES.map((g) => linkImage(g.slug))])
    assert.ok(existsSync(new URL(`../public${file}`, import.meta.url)), file);
});

test("a game's page gets its own card, in place of any it had", () => {
  const game = { slug: "grand-trash-auto", title: "Grand Trash Auto", author: "Mani Kandan" };
  const page = `<head>\n  <title>x</title>\n  <meta property="og:image" content="https://arcade.allywaste.com/og.jpg" />\n  <meta name="twitter:card" content="summary" />\n</head><body></body>`;
  const html = withLinkTags(page, linkCard(game));
  assert.equal(html.match(/og:image"/g).length, 1);
  assert.equal(html.match(/twitter:card"/g).length, 1);
  assert.match(html, /<meta property="og:image" content="https:\/\/arcade\.allywaste\.com\/og\/grand-trash-auto\.jpg" \/>/);
  assert.match(html, /<meta property="og:url" content="https:\/\/arcade\.allywaste\.com\/grand-trash-auto\/" \/>/);
  assert.match(html, /<meta property="og:title" content="Grand Trash Auto" \/>/);
  assert.match(html, /Grand Trash Auto by Mani Kandan\./);
  assert.match(html, /<meta property="og:video" content="https:\/\/arcade\.allywaste\.com\/previews\/grand-trash-auto\.h264\.mp4" \/>/);
  assert.match(html, /<meta property="og:video:type" content="video\/mp4" \/>/);
  assert.ok(html.indexOf("og:title") < html.indexOf("</head>"));
});

test("the gallery's card is the arcade's, and text is escaped", () => {
  const gallery = withLinkTags("<head></head>", linkCard());
  assert.match(gallery, /og:url" content="https:\/\/arcade\.allywaste\.com\/"/);
  assert.doesNotMatch(gallery, /og:video/);
  const html = withLinkTags("<head></head>", linkCard({ slug: "s", title: `A "B" & C`, author: "D" }));
  assert.match(html, /og:title" content="A &quot;B&quot; &amp; C"/);
});
