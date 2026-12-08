// Read a saved shift back as a timeline, without a screen.
//
//   npm run replay -- traces/last.json             the moments the driver flagged, or a summary
//   npm run replay -- traces/last.json --at 42     ten seconds up to 0:42
//   npm run replay -- traces/last.json --all       the whole shift
//
// One line per half second: where the truck was, what the wheel was doing,
// what the rules made of it, and anything that happened.

import { readFileSync } from "node:fs";
import { replay } from "../src/game/trace.js";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
if (!file) throw new Error("usage: npm run replay -- traces/<name>.json [--at seconds] [--window seconds] [--all]");
const opt = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const trace = JSON.parse(readFileSync(file, "utf8"));
const span = Number(opt("window", 10));
const marks = opt("at", null) ? [Number(opt("at")) * 60] : trace.flags;
const all = args.includes("--all") || !marks.length;
const wanted = (i) => all || marks.some((m) => i <= m && i > m - span * 60);

const rows = [];
let seen = 0;
let steerMin = 0;
let steerMax = 0;
const sim = replay(trace, {
  each(sim, i) {
    const tr = sim.truck;
    steerMin = Math.min(steerMin, trace.steer[i]);
    steerMax = Math.max(steerMax, trace.steer[i]);
    if (i % 30 !== 29) return;
    const events = sim.events.slice(seen).map((e) => e.k + (e.what ? `(${e.what})` : e.name ? `(${e.name})` : "")).join(" ");
    seen = sim.events.length;
    if (wanted(i)) {
      rows.push([
        `${Math.floor(sim.t / 60)}:${(sim.t % 60).toFixed(1).padStart(4, "0")}`,
        `${sim.seg.key} ${sim.seg.name}`.slice(0, 26),
        `${tr.s.toFixed(0)}/${sim.seg.L.toFixed(0)}`,
        tr.x.toFixed(1),
        `${Math.round((Math.atan2(Math.sin(tr.h - sim.seg.heading), Math.cos(tr.h - sim.seg.heading)) * 180) / Math.PI)}°`,
        tr.speed.toFixed(1),
        `${steerMin.toFixed(2)}..${steerMax.toFixed(2)}`,
        sim.assist ? (sim.assist.path ? `turning ${sim.assist.turn < 0 ? "L" : "R"}` : `booked ${sim.assist.turn < 0 ? "L" : "R"}`) : tr.kerb ? "kerb" : (tr.slow ?? ""),
        events,
      ]);
    }
    steerMin = steerMax = trace.steer[i];
  },
});

const head = ["time", "street", "along", "x", "angle", "m/s", "wheel", "state", "events"];
const table = [head, ...rows];
const widths = head.map((_, i) => Math.max(...table.map((r) => r[i].length)));
console.log(`${file}: seed ${trace.seed}, ${(trace.steer.length / 60).toFixed(0)} s recorded, ${trace.acts.length} crew inputs, flags at ${trace.flags.map((f) => `${(f / 60).toFixed(0)}s`).join(", ") || "none"}\n`);
for (const r of table) console.log(r.map((c, i) => c.padEnd(widths[i])).join("  "));
const s = sim.stats;
console.log(`\nscore ${sim.score}, ${s.yards} yd hauled, ${s.crashes} bumps, ${s.missed} missed, ${s.offRoute} off route`);
