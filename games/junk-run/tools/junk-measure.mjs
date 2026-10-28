// Junk model numbers in plain node: per kind, the build time (median and 90th percentile over 256 seeds after a
// warm-up), triangles, and the largest bounding box any of those seeds builds (what JUNK_SIZES must hold). Then piles of bulky kinds laid
// in game-sized footprints: how many overfill the footprint, how many have pieces that interpenetrate, build time.
//
//   node games/junk-run/tools/junk-measure.mjs [--file path/to/junk-models.js] [--piles 60]

import path from "node:path";
import { pathToFileURL } from "node:url";
import { interpenetrations } from "./junk-overlap.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? fallback : args[i + 1];
};
const file = path.resolve(flag("file", "games/junk-run/src/junk-models.js"));
const { JUNK_KINDS, JUNK_SIZES, createJunkItem, layJunkPile } = await import(pathToFileURL(file).href);

const rows = [];
for (const kind of Object.keys(JUNK_KINDS)) {
  createJunkItem(kind, 1000);
  const times = [];
  const max = [0, 0, 0];
  let tris = 0;
  for (let seed = 1; seed <= 256; seed++) {
    const t0 = performance.now();
    const item = createJunkItem(kind, seed);
    times.push(performance.now() - t0);
    item.userData.size.forEach((v, i) => (max[i] = Math.max(max[i], v)));
    tris = Math.max(tris, item.geometry.attributes.position.count / 3);
  }
  times.sort((a, b) => a - b);
  const listed = JUNK_SIZES[kind] ?? [];
  const ok = max.every((v, i) => v <= (listed[i] ?? 0) + 1e-3);
  rows.push({ kind, ms: +times[128].toFixed(2), p90: +times[230].toFixed(2), tris, max: max.map((v) => Math.ceil(v * 100) / 100), listed, ok });
}
console.table(rows.map((r) => ({ ...r, max: r.max.join(" "), listed: r.listed.join(" ") })));
console.log("JUNK_SIZES = {\n" + rows.map((r) => `  ${r.kind}: [${r.max.join(", ")}],`).join("\n") + "\n}");

const MIXES = [
  ["couch", "mattress", "dresser", "desk", "tv", "boxspring", "armchair", "washer", "dryer"],
  ["couch", "mattress", "boxspring", "tv", "armchair", "desk", "dresser", "tv"],
  ["fridge", "dresser", "mattress", "boxspring", "recliner", "tv", "bookshelf", "desk"],
  ["washer", "dryer", "armchair", "mattress", "tv", "desk", "dresser", "recliner"],
  ["desk", "bookshelf", "recliner", "tv", "mattress", "armchair", "boxspring", "dresser"],
  ["couch", "dresser", "mattress", "boxspring", "tv", "desk", "armchair", "bookshelf"],
].map((m) => m.filter((k) => k in JUNK_KINDS));
const FOOTPRINTS = [{ width: 6, depth: 1.6 }, { width: 6, depth: 2.2 }, { width: 6, depth: 3 }];
const piles = Number(flag("piles", 40));

const summary = [];
const perMix = {};
for (const fp of FOOTPRINTS) {
  let over = 0, hits = 0, missing = 0, ms = 0, n = 0, worst = 0, wide = 0, deep = 0;
  const examples = [];
  for (const kinds of MIXES) {
    for (let seed = 1; seed <= piles / MIXES.length; seed++) {
      const t0 = performance.now();
      const laid = layJunkPile(kinds, seed, fp);
      const dt = performance.now() - t0;
      ms += dt;
      worst = Math.max(worst, dt);
      n++;
      const f = laid.footprint;
      wide = Math.max(wide, f.width - fp.width);
      deep = Math.max(deep, f.depth - fp.depth);
      perMix[`${fp.width}x${fp.depth} ${kinds.length}: ${kinds.join(",")}`] = Math.max(perMix[`${fp.width}x${fp.depth} ${kinds.length}: ${kinds.join(",")}`] ?? 0, +(f.width - fp.width).toFixed(2), +(f.depth - fp.depth).toFixed(2));
      if (f.width > fp.width + 1e-3 || f.depth > fp.depth + 1e-3) {
        over++;
        if (examples.length < 4) examples.push(`over ${f.width.toFixed(2)}x${f.depth.toFixed(2)} seed ${seed} ${kinds.join(",")}`);
      }
      if (laid.pieces.length !== kinds.length) missing++;
      const bad = interpenetrations(laid.pieces);
      if (bad.length) {
        hits++;
        if (examples.length < 8) examples.push(`hit seed ${seed} ${kinds.join(",")}: ${bad.join("; ")}`);
      }
    }
  }
  summary.push({ footprint: `${fp.width}x${fp.depth}`, piles: n, overfilled: over, mostWider: +Math.max(0, wide).toFixed(2), mostDeeper: +Math.max(0, deep).toFixed(2), interpenetrating: hits, missing, meanMs: +(ms / n).toFixed(1), worstMs: +worst.toFixed(1) });
  for (const e of examples) console.log(`  ${fp.width}x${fp.depth} ${e}`);
}
console.table(summary);
if (args.includes("--per-mix")) console.table(perMix);
