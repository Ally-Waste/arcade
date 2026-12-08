// The driving lab: stand-in drivers with human habits drive many seeded
// shifts on the real rules, and the table says how the steering served them.
//
//   npm run lab                       every habit, 30 shifts each
//   npm run lab -- --shifts 100       more shifts
//   npm run lab -- --only late,early  some habits
//   npm run lab -- --no-assist        free steering, no assisted turns
//   npm run lab -- --label before     keep the numbers as lab/before.json
//   npm run lab -- --against before   show the change since then

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Sim } from "../src/game/sim.js";
import { STEP } from "../src/game/trace.js";
import { HABITS, makeDriver } from "./lab/drivers.js";

const args = process.argv.slice(2);
const opt = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const shifts = Number(opt("shifts", 30));
const only = opt("only", null)?.split(",");
const assist = !args.includes("--no-assist");

export function drive(habit, seed, { assist = true, seconds = 180 } = {}) {
  const sim = new Sim({ seed, assist });
  const driver = makeDriver(habit, seed);
  const m = { turns: 0, made: 0, straights: 0, straightOk: 0, wrong: 0, spun: 0, kerb: 0, stuck: 0, assists: 0 };
  let on = sim.seg;
  let intent = null; // what the GPS wanted at the last moment on this street
  let assisting = false;
  for (let i = 0; i < seconds / STEP && !sim.done; i++) {
    const steer = driver(sim, STEP);
    // What the driver means to do at the junction ahead, as of now.
    const turn = driver.intent(sim);
    const o = sim.opts[turn + 1];
    if (sim.seg.L - sim.truck.s < 60 && o) intent = { key: o.key, turn };
    sim.step(STEP, steer);
    const tr = sim.truck;
    if (tr.kerb) m.kerb += STEP;
    if (tr.speed < 1.5 && !tr.slow) m.stuck += STEP;
    if (!!sim.assist?.path && !assisting) m.assists++;
    assisting = !!sim.assist?.path;
    if (sim.seg !== on) {
      if (sim.seg.key === on.key) m.spun++; // turned round on the same street
      else if (intent) {
        const ok = sim.seg.key === intent.key;
        if (intent.turn) (m.turns++, ok && m.made++);
        else (m.straights++, ok && m.straightOk++);
        if (!ok) m.wrong++;
      }
      on = sim.seg;
      intent = null;
    }
  }
  const s = sim.stats;
  return { ...m, crashes: s.crashes, yards: s.yards, missed: s.missed, score: sim.score };
}

function run() {
  const rows = {};
  for (const name of Object.keys(HABITS)) {
    if (only && !only.includes(name)) continue;
    const sum = {};
    for (let seed = 1; seed <= shifts; seed++) for (const [k, v] of Object.entries(drive(name, seed, { assist }))) sum[k] = (sum[k] ?? 0) + v;
    rows[name] = {
      "turns made %": (100 * sum.made) / Math.max(1, sum.turns),
      "straight ok %": (100 * sum.straightOk) / Math.max(1, sum.straights),
      "wrong streets": sum.wrong / shifts,
      "spun round": sum.spun / shifts,
      "kerb s": sum.kerb / shifts,
      "stuck s": sum.stuck / shifts,
      crashes: sum.crashes / shifts,
      "yards": sum.yards / shifts,
      score: sum.score / shifts,
    };
  }
  return rows;
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const rows = run();
  const before = opt("against", null) && JSON.parse(readFileSync(`lab/${opt("against")}.json`, "utf8")).rows;
  const cols = Object.keys(Object.values(rows)[0]);
  const fmt = (v, was) => {
    const text = v >= 100 ? v.toFixed(0) : v.toFixed(1);
    if (was === undefined || Math.abs(v - was) < 0.05) return text;
    return `${text} (${v > was ? "+" : ""}${(v - was).toFixed(1)})`;
  };
  const table = [["driver", ...cols], ...Object.entries(rows).map(([name, row]) => [name, ...cols.map((c) => fmt(row[c], before?.[name]?.[c]))])];
  const widths = table[0].map((_, i) => Math.max(...table.map((r) => r[i].length)));
  console.log(`${shifts} shifts per driver, assisted turns ${assist ? "on" : "off"}${before ? `, change since "${opt("against")}" in brackets` : ""}\n`);
  for (const r of table) console.log(r.map((c, i) => (i ? c.padStart(widths[i]) : c.padEnd(widths[i]))).join("  "));
  if (opt("label", null)) {
    mkdirSync("lab", { recursive: true });
    writeFileSync(`lab/${opt("label")}.json`, JSON.stringify({ shifts, assist, rows }, null, 1));
    console.log(`\nsaved lab/${opt("label")}.json`);
  }
}
