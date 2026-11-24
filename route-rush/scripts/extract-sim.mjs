// Writes route-rush/sim.js: the deterministic simulation from the game page's
// <script id="sim">, as a module worker/route-rush.js replays runs with.
// The page stays the one source of the rules. Run by the Vite build and by
// `npm test`; the output is git-ignored.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function extractSim() {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  const sim = html.match(/<script id="sim">([\s\S]*?)<\/script>/);
  if (!sim) throw new Error('route-rush/index.html has no <script id="sim"> block');
  writeFileSync(new URL("../sim.js", import.meta.url), `// Generated from route-rush/index.html. Do not edit.\n${sim[1]}\nexport { RR, CFG };\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) extractSim();
