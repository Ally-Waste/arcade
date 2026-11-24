import { BODY_CONFIG } from "../src/game/body-input.js";
import { run, hop, duck, step, wobble, walkInPlace, TAKEOFF, STEP_END } from "../tests/body-motion.js";

const fps = Number(process.argv[2] ?? 30);
const NOISE_METRES = [0.004, 0.008, 0.012, 0.02];
const ms = (s) => (s === undefined ? "  miss" : `${(s * 1000).toFixed(0).padStart(6)}`);
const first = (events, type) => events.find((e) => e.type === type)?.at;

function score(config) {
  const o = { fps, ...config };
  const falses = NOISE_METRES.reduce(
    (n, noise) =>
      n +
      [1, 2, 3, 4].reduce((m, seed) => m + run(wobble, 10, { ...o, noise, seed }).length, 0) +
      run(walkInPlace, 10, { ...o, noise }).length,
    0,
  );
  return {
    jump: first(run(hop, 2, o), "jump") - TAKEOFF,
    lane: first(run(step, 2, o), "left") - STEP_END,
    duck: first(run((t) => duck(t), 2, o), "slide") - 0.65,
    wrongCount:
      Math.abs(run(hop, 2.5, o).length - 1) + Math.abs(run((t) => duck(t, 0.22), 2.5, o).length - 1),
    falses,
  };
}

const rows = [];
const add = (label, config) => rows.push({ label, ...score(config) });
add("raw", { smoothing: false });
add("default", {});
for (const minCutoff of [1, 2, 4])
  for (const beta of [0.5, 1, 3, 8])
    for (const dCutoff of [1, 3])
      for (const velocityWindowMs of [33, 66, 100])
        add(`mc ${minCutoff} b ${beta} dc ${dCutoff} vw ${velocityWindowMs}`, {
          minCutoff, beta, dCutoff, velocityWindowMs,
        });

console.log(`${fps} fps. Times are ms relative to takeoff / step end / duck reaching depth; negative is earlier.`);
console.log(`default: ${JSON.stringify(Object.fromEntries(["minCutoff", "beta", "dCutoff", "velocityWindowMs"].map((k) => [k, BODY_CONFIG[k]])))}`);
console.log("setting".padEnd(30), "  jump", "  lane", "  duck", " wrong", " false");
rows
  .sort((a, b) => a.falses + a.wrongCount - (b.falses + b.wrongCount) || (a.jump || 1e9) - (b.jump || 1e9))
  .forEach((r) =>
    console.log(r.label.padEnd(30), ms(r.jump), ms(r.lane), ms(r.duck), String(r.wrongCount).padStart(6), String(r.falses).padStart(6)),
  );
