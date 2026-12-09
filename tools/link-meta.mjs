// Writes each built page's link-preview tags (src/link-meta.js): the
// gallery's at dist/index.html and every game's at dist/<slug>/index.html.
// Runs at the end of `npm run build`, after every game's own build.

import { readFile, writeFile } from "node:fs/promises";
import { GAMES } from "../src/games.js";
import { linkCard, withLinkTags } from "../src/link-meta.js";

const pages = [["dist/index.html", linkCard()], ...GAMES.map((game) => [`dist/${game.slug}/index.html`, linkCard(game)])];
for (const [file, card] of pages) await writeFile(file, withLinkTags(await readFile(file, "utf8"), card));
console.log(`link previews: ${pages.length} pages`);
