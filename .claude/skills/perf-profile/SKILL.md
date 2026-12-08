---
name: perf-profile
description: Profile Breezeway Rush against the CLAUDE.md budgets using npm run measure, then rank rendering and asset hotspots in the Three.js renderer, postprocessing passes, draw calls, triangles, textures, and glTF assets. Writes docs/perf/<date>-<scope>.md. Use before and after any rendering or asset change, or when a budget looks at risk.
argument-hint: "[full | renderer | postprocessing | scenery | assets | <file>]"
---

# Performance profile

Find what limits Breezeway Rush against its budgets, then rank fixes by expected gain. Measure first. A gut feeling about performance is not data.

## A metric with no data is NOT ASSESSED

Check inputs before writing any report.

1. List every input the report needs: the budget table, each measurement run, and the source files.
2. Mark each one `FOUND` or `ABSENT`. Never "assumed present".
3. A section whose input is absent is `NOT ASSESSED: NO DATA`. Do not estimate it. Do not borrow a number from a neighboring metric.
4. If every input is absent, the whole verdict is `NOT ASSESSED: NO DATA`. Name what was missing and the command that produces it.

`NOT ASSESSED` is a correct, useful result. The failure it prevents is a false pass, such as reporting headroom against a 16.7 ms budget with no frame data. A scan that finds nothing because nothing ran has verified nothing. Say which happened.

The same rule applies to budgets. A metric with no budget in CLAUDE.md is reported as a measured value with `no budget set`, never as OK.

## Budgets

Budgets come from the table in the repo's `CLAUDE.md`. Read it each run. Do not copy numbers into this skill or from an older report. At the time of writing the table holds four rows: first load to Play enabled in MB transferred, phone-profile frame time p95, draw calls while running, and triangles per frame. CLAUDE.md also records the baseline at the start of the polish program. Compare against it.

## Measure

Read `tools/measure.mjs` once so you know what each number means. It builds the production bundle, serves it with `vite preview`, opens Chrome with `?debug=1`, waits for Play to enable, samples the title screen, then plays a seeded 30-second run. It prints one JSON summary and saves `summary.json` plus `title.jpg`, `play.jpg`, and `end.jpg` under `tools/.cache/measure/<label>/`.

```sh
npm run measure
npm run measure -- --phone
npm run measure -- --label before-<change>
npm run measure -- --phone --label after-<change>
```

Map summary fields to budget rows:

| Budget row | Summary field | Notes |
| --- | --- | --- |
| First load transferred | `transferKB` | Sum of resource transfer sizes in a fresh context. `heaviest` lists the top eight files. |
| Frame time p95 | `play.frameMsP95` | From requestAnimationFrame deltas inside the page |
| Draw calls while running | `play.draws` | Mean of the `?debug=1` meter, which reads `renderer.info.render.calls` and includes every postprocessing pass |
| Triangles per frame | `play.triangles` | Same meter, `renderer.info.render.triangles` |

Also record `loadMs`, `title.*`, `play.endedAs`, and `consoleErrors`. A run that ended as `over` early sampled less play. Note it.

Phone frame time needs a real phone. The `--phone` profile runs on this Mac's GPU at 390x844 at 3x. It proves layout and pixel count only. Report its `frameMsP95` as "Mac GPU at phone viewport", never against the phone budget. The phone frame-time row stays `NOT ASSESSED` until someone opens the production build with `?debug=1` on a real phone and records the meter or a Safari Web Inspector timeline. Name the device.

Run each profile at least twice. Report both values. A before-and-after delta smaller than the run-to-run spread is noise, not a result.

## Analyze the code

Static reading finds candidates. Measurement confirms them. Tie each candidate to the metric it moves.

Renderer setup in `src/game/cinematic-world.js`:

- Pixel ratio. `setPixelRatio(Math.min(devicePixelRatio, 2))` sets fill cost. On a 3x phone this caps at 2x. Check what each quality preset in `setQuality` does to it.
- Shadows. `PCFSoftShadowMap`, shadow map size, and whether `shadowMap.autoUpdate` stays off between explicit updates.
- `renderer.info.autoReset` is false and the loop resets it each frame. Confirm the meter reads one frame, not an accumulation.

Postprocessing passes, built on `EffectComposer` in the same file:

- `RenderPass`, `GTAOPass`, `UnrealBloomPass`, `BokehPass`, `OutputPass`. Each full-screen pass costs fill rate at full resolution. GTAO also renders the scene again for depth and normals, which roughly doubles scene draw calls and triangles.
- For each pass, record whether it runs at full or reduced resolution, and whether the quality presets disable it.
- Measure with a pass toggled off to price it. One pass at a time.

Draw calls:

- Count meshes added per route section and per item. `prototype.clone(true)` per bin or obstacle creates new draw calls per clone. Instancing or merging may fit.
- Check how `src/game/community-vistas.js` and `src/game/world-kit.js` batch scenery. Batched strips are cheap. Per-leaf or per-prop meshes are not.
- Count materials per GLB. Each material on a mesh is a separate draw.

Triangles:

- Foliage built from individual leaves and petals in `src/game/community-vistas.js` and `src/game/world-kit.js`.
- The character mesh from `public/assets/models/valet.glb`. Detail the gameplay camera never resolves is pure cost.
- Geometry outside the camera frustum that culling misses, such as one large merged mesh spanning the route.

Textures and GPU memory:

- GPU cost is decoded size, not file size. A 2048x2048 RGBA texture with mipmaps is about 22 MB of GPU memory regardless of a small WebP.
- Read dimensions of every texture under `public/assets/textures/` and inside each GLB.
- Record `renderer.info.memory.textures` and `renderer.info.memory.geometries` at title and after a long run. Growth means something is not disposed.

glTF and load:

- `valet.glb` dominates the first load. Its color textures are lossless WebP, per `tools/build-assets.mjs`. Lossy WebP or KTX2 at the same resolution is a candidate. Check `ART_PIPELINE.md` first for why lossless was chosen.
- The HDR in `public/assets/hdri/` is about 1 MB. Check whether it is needed before Play enables or could load after.
- Order of loads. Anything not needed for the title screen can defer past Play enabled.

CPU per frame:

- The fixed-step sim in `src/game/model.js` runs at 120 Hz. Check work per step.
- Allocations in the render loop: new vectors, arrays, or closures each frame.

## Report

Write to `docs/perf/<YYYY-MM-DD>-<scope>.md`. Create the folder if needed. Keep every `NOT ASSESSED` row in the written file. A report with its gaps edited out reads later as a complete measurement.

```markdown
# Performance profile: <scope>, <date>

Machine: <model, GPU, Chrome version>. Build: <git short SHA>.

## Budgets
| Metric | Budget (CLAUDE.md) | Desktop | Phone viewport, Mac GPU | Real phone | Status |
| --- | --- | --- | --- | --- | --- |
| First load transferred | | | | n/a | OK / OVER / NOT ASSESSED |
| Frame time p95 | | | not comparable | | OK / OVER / NOT ASSESSED |
| Draw calls while running | | | | | OK / OVER / NOT ASSESSED |
| Triangles per frame | | | | | OK / OVER / NOT ASSESSED |

## Inputs
| Input | FOUND / ABSENT |

## Hotspots
| # | Location (file:line) | Issue | Metric it moves | Evidence | Fix effort S/M/L |

## Recommendations in priority order
1. Title. Location. Expected gain with how it was estimated. Risk. Approach.

## Quick wins under an hour

## Needs runtime confirmation
```

Close the conversation with the top three hotspots, the headroom against each budget that has data, and the next action. For a metric with no data, say `not assessed` and name the command or device that would measure it.

## Rules

- Every recommendation states expected impact on a named metric. "Make it faster" is not actionable.
- A PR that touches rendering, assets, or the sim posts before and after numbers from `npm run measure`. Use matching `--label` pairs.
- Numbers describe the machine that ran them. Say which machine.
