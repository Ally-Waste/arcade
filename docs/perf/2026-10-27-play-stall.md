# Play press stall

2026-10-27. Mac, Chrome 156, production build, headed Chrome through Playwright (headless Chrome on macOS does not use the real GPU). A fresh browser per run.

## Symptom

Pressing Play froze one frame for 108 to 166 ms on both tiers. It happened with or without a wave in progress. Every other frame across the press, the countdown and the start of the run stayed at the display's refresh interval.

## Attribution

A Chrome trace of the press (`devtools.timeline`, `v8`, `disabled-by-default-v8.cpu_profiler`) on an unminified build showed two separate costs.

**1. `new AudioContext()` in the click handler, 134 ms.** The click task took 137.9 ms. `beginRun` was 136.4 ms of it, and 134.4 ms of that was self time in `GameAudio.unlock`, the line that constructs the context. Everything else in `beginRun` (world and model reset, HUD, countdown DOM, the first tone) took about 2 ms. Style and layout inside the task took 1.0 ms. No shader compile, render-target allocation, font load or GC ran in it.

A probe page separated the cause. The first AudioContext a Chrome process creates blocks the main thread for 110 to 126 ms while the output device is queried. That cost does not depend on a user gesture: a context built from a timer with no activation also took 113 to 119 ms, and it started `suspended`. A second context in the same browser takes about 1 ms. A `navigator.mediaDevices.enumerateDevices()` call at load costs 0.2 to 1.6 ms of main thread and drops the later in-click construction to 0.9 to 1.7 ms. That holds after the title screen sits idle for 3, 8, 20, 60, 150 and 600 s.

**2. A shadow depth program linked on the second countdown frame, 25 ms.** With the audio stall gone, the high tier still showed a 25 to 35 ms frame 26 to 57 ms after the press. The trace put it in `WebGLShadowMap.render`, then `setProgram`, `onFirstUse` and `getUniforms`, which blocked 24.6 ms on `getProgramInfoLog` and `getShaderInfoLog` while the driver linked a new program. Diffing `renderer.info.programs` across the press found exactly one new program on each tier. It is a `MeshDepthMaterial` variant with `mapUv` false, drawn for the baked backdrop (clouds, hills and terrain). Three's shadow pass draws every caster through one shared depth material and copies each caster's `map` onto it. Its `needsProgramChange` check does not track `map`, so the variant a caster gets depends on what was drawn before it. Hiding the title props at Play changes that sequence. `compileAsync` in `warmUp()` never runs the shadow pass, so it could not cover this. Toggling bokeh off does not trigger it. Hiding the props does.

## Fix

- `GameAudio`'s constructor calls `navigator.mediaDevices?.enumerateDevices?.()`. The output-device query then runs off the main thread during load, and the context `unlock()` creates on Play costs about 1 ms. Nothing else in audio.js changes, and the context is still created and resumed inside the Play gesture.
- `warmUp()` renders two frames with the title props hidden, then restores them and renders the title frame in the same task, so the prop-less frame is never shown. This links the depth variant during loading, before Play is enabled. It costs 45 ms on the high tier and 3 ms on the low tier, inside the loading phase.

## Before and after

Five alternating before/after runs per tier, each in a fresh browser. "Press" is the worst frame in the 300 ms after the press. "Across" also covers the 1.95 s countdown and the first 2.5 s of the run. Histogram bins are ≤16.7, 16.7 to 33, 33 to 50, 50 to 100, 100 to 200 and over 200 ms, summed over the five runs.

| Tier | Side | Press, ms | Across, worst ms | Across histogram | Title screen worst / p95, ms | Programs linked after Play |
| --- | --- | --- | --- | --- | --- | --- |
| high, 1440×900@2x | before | 133, 142, 142, 146, 159 | 133 to 159 | 2125 / 131 / 0 / 0 / 5 / 0 | 17.5 to 26 / 16.7 to 25.2 | 1 |
| high, 1440×900@2x | after | 17.0, 24.9, 16.7, 25.1, 16.8 | 17.6 to 33.4 | 1788 / 256 / 1 / 0 / 0 / 0 | 17.6 to 17.7 / 16.7 to 17.3 | 0 |
| low, 390×844@3x | before | 118, 110, 117, 126, 108 | 108 to 126 | 2674 / 2 / 0 / 0 / 5 / 0 | 10.4 / 9.9 to 10.1 | 1 |
| low, 390×844@3x | after | 10.2, 10.4, 10.2, 10.1, 9.9 | 10.4 | 2676 / 0 / 0 / 0 / 0 / 0 | 10.4 / 9.9 to 10.2 | 0 |

The one 33.4 ms high-tier frame after the fix landed 1.8 s into the run, not at the press. Another process was loading the machine during that run (79 frames in the 16.7 to 33 ms bin against 12 to 33 in the others). Two of the five high-tier presses still take 25 ms, three vsyncs at 120 Hz. The trace leaves that time inside `BeginMainFrame` without a named child, and the tracer itself inflates frames to about 25 ms, so it is not attributed.

The machine was shared with unrelated processes (Spotlight indexing, a video encode, `mediaanalysisd`). In a separate set taken under that load, title-screen p95 was 25 to 50 ms on both sides. The press went from 141 to 265 ms before to 33 to 42 ms after, which matched the title screen's own frames in the same runs.

Regressions checked:

- First magnet pickup, worst frame in the 1.5 s after it, two runs each: before 42 and 27 ms, after 42 and 19 ms. No new stall. The 42 ms frames fell on both sides under the same background load.
- `npm run measure`: desktop p50 8.3 ms before (a first before run at p50 24.8 ms ran under the background load and was repeated) and 8.3 to 8.4 ms after. p95 was 9.5 and 15.2 ms before against 10.4 and 16.9 ms after, a range set by background load. Draws were 246 against 246 to 247, triangles 3.11 to 3.12 M on both sides, and transfer 1293 KB on both. Phone p95 was 10.0 ms before and 10.1 ms after, with 136 against 137 draws, 1.59 M triangles and 1293 KB on both. No console errors on either side.

## Rerun

```
npx vite build && npx vite preview --port 4173
node tools/play-stall.mjs --url http://127.0.0.1:4173/ --runs 5
node tools/play-stall.mjs --url http://127.0.0.1:4173/ --phone --runs 5
```

`programsLinkedAfterPress` above 0 means a shader that first appears at Play is missing from `warmUp()`.

## Not covered

- Phone frame times need a real phone. The `--phone` profile runs on this Mac's GPU. The AudioContext cost and the `enumerateDevices` effect are Chrome on macOS measurements. Safari and iOS were not measured.
- Changing the quality tier in settings switches the shadow map type and recompiles programs. That stall is separate and was not measured.
- Later in a run, the shared depth material can still need a new variant if the caster sequence changes, for example a new item type in front of the backdrop. Across the first 2.5 s of the run, no program was linked after Play.
