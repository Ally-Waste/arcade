# Junk Run spike

A box truck driving real San Francisco streets in the browser: one district cut from open data, a stylised city,
arcade handling with air off the hills, and the concept's minimal loop (60 s clock, one assigned stop, ring, arrow,
beacon, 8-unit box, transfer station). It answers whether the map data, the renderer and the handling hold up before
the real build starts. Written 2026-10-27.

Run it: `npm run dev:junk-run`, then open `/junk-run/`. Add `?measure=1` for the stats panel and
`?renderer=webgpu` or `?renderer=webgpu-gl` to switch renderer. Keys: W/↑ gas, S/↓ brake then reverse, A/D or ←/→
steer, Space handbrake, R back onto the nearest street, Enter to go again.

The game is its own Vite root (`games/junk-run/vite.config.js`, base `/junk-run/`). `npm run build` runs the Breezeway
Rush build and then this one into `dist/junk-run/`, which the existing Worker serves at `/junk-run/`. Breezeway Rush's
output is unchanged: the SHA-256 of all 41 files in `dist/` outside `junk-run/` match a build of `origin/main`
(`582ff4e`).

## What came from slop-sanfrancisco and what was rebuilt

Source: [unable12/slop-sanfrancisco](https://github.com/unable12/slop-sanfrancisco) at `bdd5d37` (shallow clone,
114 MB; nothing installed, built or fetched).

Reused, as data:

- `js/sf-geodata.js` (1.8 MB). The street centreline graph (`GEO.roadGraph`: 2,135 nodes, 3,357 links with
  curb-to-curb widths, one-way direction, freeway, tunnel and alley flags), the curb outlines (`GEO.blocks`) and park
  outlines. The file is a script that assigns a JSON literal; the extractor slices the literal out and `JSON.parse`s
  it, so none of the source's code runs.
- `data/terrain-core.bin` (12 MB). A 2 m height grid from the USGS 1 m DEM, `minH + q × scale` in metres NAVD88.
- `data/buildings-core.bin` (3.8 MB). 15,735 DataSF footprints with lidar base and roof heights, neighbourhood
  palette and building type.
- The world frame: metres, x east, z south, origin at the Market St and Montgomery St centreline node.

Reused, as code (MIT, credited in `games/junk-run/NOTICE.md`): the SFB1 container layout, the field layouts of the two
`.bin` files and of road graph links, and bilinear height sampling. About 60 lines across `tools/district-lib.mjs` and
`src/ground.js`.

Not used: the source's renderer (WebGPU-only TSL node materials, ordered IIFEs on `window.NYC`, a 133 KB
`buildings.js`), the 24 MB 1 m ground-class mask, the regional tiles, traffic, pedestrians and controllers. The
formats were documented (`docs/formats.md`) and decoded without surprises, so no fallback extractor from raw
OSM or DataSF was needed.

Rebuilt for Junk Run:

| Piece | File |
| --- | --- |
| District extractor (node, deterministic: two runs give the same SHA-1) | `tools/extract-district.mjs`, `tools/district-lib.mjs` |
| Compact district format and decoder | `src/district-format.js` |
| City renderer on stock three.js materials | `src/city.js` |
| Truck physics, wall collision | `src/truck.js`, `src/collision.js` |
| Shift loop | `src/run.js` |
| Truck model, chase camera, markers, HUD, stats panel | `src/truck-model.js`, `src/chase-camera.js`, `src/markers.js`, `src/hud.js`, `src/measure.js` |
| Scripted drive and measurement in Chrome | `tools/drive.mjs`, `tools/autopilot.mjs` |

## The district

Downtown and SoMa either side of Market St, up to the top of Nob Hill: x −1,400 to 800 m, z −1,000 to 1,000 m in the
source frame, which is 37.7977 N 122.4180 W to 37.7797 N 122.3930 W. 2.2 × 2.0 km, 4.4 km². Ground runs from −1.1 m
(the Embarcadero waterline) to 115.1 m (Nob Hill). Source: `extract-district.mjs` output, kept as
`extract-report.json` in the run's scratch folder.

| Content | Count |
| --- | --- |
| Buildings (kept by centroid) | 4,309, with 54,221 footprint vertices |
| Drivable street links (no freeways, ramps, tunnels, pedestrian or private ways) | 1,073 on 740 nodes |
| Curb outlines and park outlines | 413 and 24 |
| Terrain | 551 × 501 samples at 4 m, each the mean of 16 taps over its cell, stored in 2 cm steps |
| Stops | 9 pickups and the transfer station, all real intersections except the first, which is 800 ft down Market |

`src/data/district.bin.gz` is 361,650 bytes (353 KB); 842 KB raw. Terrain is 169 KB of it and footprints 131 KB
(each section gzipped alone). Terrain is stored as residuals from a planar predictor and rings as steps from the
previous vertex, which took the file from 619 KB to 353 KB. It is committed.

### Checked against the data

The concept named some streets from memory. Steepest block per street, rise over centreline length between
intersections on the source's 2 m DEM (`checks` in the extractor output):

| Street | Steepest block | Grade |
| --- | --- | --- |
| Jones St | Pine to California, 107 m | 19.3% |
| Mason St | Ewer Pl to Malvina Pl, 24 m | 20.5% |
| Taylor St | from Broadway, 69 m, at the district's north edge | 18.7% |
| Powell St | Bush to Fella Pl, 74 m | 14.7% |
| California St | Grant Ave to Sabin Pl, 70 m | 16.4% |

Block averages hide the steep middle of a block, because SF streets flatten at each crossing. Along Powell from
California to Geary the 4 m grid shows 16.7–17.5% between flat crossings. So "20% on some blocks" holds for Mason
and nearly for Jones, not for Powell.

Minna St, Natoma St, Jessie St (with Jessie East and Jessie West) and Stevenson St are all drivable links in the
district: 8, 7, 12 and 8 links, 5.3–6.5 m curb to curb. A 2.45 m truck fits with about 1.5 m either side.

## Renderer: WebGL or WebGPU

Pick: **WebGLRenderer**, with the scene kept on stock materials so `?renderer=webgpu` stays a one-line switch.

Method: `node games/junk-run/tools/drive.mjs --renderer <r> --stops 3`, two runs per renderer, production build on
`vite preview`, headed Chrome 156 at 1920×1080, DPR 1, on an M4 Max MacBook Pro with a 120 Hz display. Each run drives
the same three stops with real key presses (Market St, up Powell to California, down Powell to Geary), then parks at
all ten stops and renders each view 30 times, waiting for the GPU after each render (`readPixels` on WebGL,
`queue.onSubmittedWorkDone()` on WebGPU, `__junkMeasure.bench`). Raw results: `drive-<r>.json` in each run folder.

| | WebGLRenderer | WebGPURenderer, WebGPU | WebGPURenderer, WebGL2 fallback |
| --- | --- | --- | --- |
| First load over the wire | 539 KB | 642 KB | 642, 673 KB |
| GPU-waited render, median of the ten views' p50 | 1.4, 1.5 ms | 1.5, 1.2 ms | 2.2, 2.2 ms |
| GPU-waited render, worst view's p95 | 3.5, 3.7 ms | 2.8, 3.4 ms | 4.5, 4.9 ms |
| CPU per frame, p50 / p95 | 0.3 / 0.4 ms | 0.4 / 0.5 ms | 0.5 / 0.6 ms |
| Frame interval while driving, p50 / p95 / p99 | 8.3 / 9.3 / 9.4 ms | 8.3 / 9.3 / 9.4 ms | 8.3 / 9.2–9.3 / 9.3–9.4 ms |
| Draws / triangles per frame, each renderer's own count | 46 / 0.35 M | 64 / 0.40 M | 64 / 0.40 M |

Reading it:

- While driving, every renderer sits on the display's 8.3 ms refresh, so the frame interval cannot rank them. That is
  why the GPU-waited bench exists. An uncapped run (`--uncapped`, vsync off) was tried first and dropped: Chrome
  then fires frames 0.2 ms apart and stalls every few dozen, which measures its scheduler, not the scene.
- On this GPU, WebGL and WebGPU are the same within the run-to-run spread (1.2–1.5 ms). The per-view numbers are
  bimodal (about 1.1 or 2.2 ms per view), so the spread is most likely GPU clock states, not the renderer. The
  machine's load average was 5.7–12.8 during the runs because other work shared it.
- The limiter inside that 1.4 ms was not isolated (no per-pass GPU timers). It is not the CPU: 0.3 ms of a frame.
- WebGPURenderer costs 103 KB more to download (its own build of three) and its WebGL2 fallback is the slowest path
  measured, about 50% more GPU time than WebGLRenderer.
- The two renderers count draws and triangles differently (WebGPU reports more for the same scene), so those rows
  compare within a column, not across.

WebGPU buys nothing measurable for this scene, costs download size, and its fallback (what an older laptop or a
WebGPU-less browser would get) is the slowest option. WebGL2 has also shipped in desktop Safari and Firefox for
years (known, not measured here).

## Performance

The deployed preview, `https://junk-run-ally-arcade.ally-waste.workers.dev/junk-run/?measure=1`, driven by
`drive.mjs --url … --stops 2` on the same machine (Chrome 156, 1920×1080, 120 Hz), WebGL, 2026-10-27:

| Metric | Value | Source |
| --- | --- | --- |
| First load over the wire | 515 KB (JS zstd, district 354 KB already gzip) | CDP `Network.loadingFinished`, cache off |
| Bytes the page fetched, including font and logo | 545 KB | `performance` resource entries, `?measure=1` panel |
| Frame interval p50 / p95 / p99 | 8.3 / 9.2 / 9.3 ms (120 fps, vsync) | `__junkMeasure`, 9,857 frames over the drive |
| CPU per frame p50 / p95 | 0.3 / 0.4 ms | same |
| GPU-waited render, median view / worst view p95 | 1.2 / 3.6 ms | `__junkMeasure.bench`, 10 views × 30 |
| Draws per frame, mean / max | 46 / 50 | `renderer.info` |
| Triangles per frame, mean / max | 0.35 M / 0.44 M | same |
| City build in the browser | 143–187 ms (local runs) | `__junk.city.buildMs` |

The city is 97 tiles (16 of terrain, 81 of buildings, kerbs and paint) at one draw each; tiles more than 720 m away
hide and fog covers the edge. The shadow map is 2048² over 160 m around the truck. Only this one Mac was measured.
No 2022 laptop, no Safari, no Firefox.

Screenshots and a 1.5 s frame sequence of the scripted drive are in the run's scratch folder (see the PR).

## How the handling works

`stepTruck` in `src/truck.js` is a pure step over a plain state object at 120 Hz. Tuning lives in `TUNING`.

- **Drive.** Velocity is split along and across the truck. Throttle adds up to 8 m/s², fading to nothing at 33 m/s
  (74 mph), so 0–30 mph takes about 2 s and 0–60 about 7. Brake is 26 m/s², then holding it reverses. Rolling loss,
  v² drag and the grade along the truck (9.8 × slope) act every step, so it slows uphill and runs away downhill.
- **Turn and drift.** Steering sets a target yaw rate, 1.55 rad/s at low speed falling to 0.85 at top speed, reached
  at a rate of 9/s. The velocity stays in the world while the truck turns under it, then grip pulls the sideways slip
  back into line at 9/s and returns 55% of it as forward speed. Space drops grip to 1.4/s and raises the yaw limit
  to 2.3 rad/s, so the back steps out and holds a slide; letting go snaps it straight.
- **Hills and air.** The body has its own height and vertical speed. On the ground it is pulled down at 5 m/s²; the
  road pushes it up when it rises faster. Where the road falls away faster than that pull (speed² × crest curvature
  over 5 m/s²) the wheels leave it, and in the air gravity is 10 m/s². San Francisco's stepped blocks make every
  crossing a lip: on Powell St the truck lifts at about 45 mph and gets 0.3 s of air at 45 mph, 0.5 s at 54 mph and
  0.7 s at 63 mph (node sweep down Powell from California, `TUNING` values above).
- **Walls.** Every building edge is a one-sided wall in an 8 m grid, with its roof height, so a truck in the air
  clears a low roof. The truck is three 1.25 m circles along its length. Moves are cut into steps of at most half a
  radius, so no speed tunnels (tested at 60 m/s into a 0.4 m wall). A hit is a rigid-body impulse at the contact
  circle with restitution 0.35 and wall friction 0.3, so a nose hit bounces back and a glancing hit spins the truck
  along the wall and keeps over 60% of its speed. Collisions cost speed only.
- **Camera.** It sits 12.5–15.5 m back and 5.4–6.2 m up, aims at the road 24 m (80 ft) ahead, lags on turns, swings
  a little toward a drift's direction, widens from 60° to 78° with speed, dips on landing and pulls in when a wall
  is between it and the truck.

Tests: `games/junk-run/tests/truck.test.js` covers top speed, braking into reverse, steering direction, drift slip,
rolling back on a grade, launching off a crest at speed but not at a crawl, landing impact, no tunnelling at 8–60 m/s,
glancing hits and roof clearance. `tests/drive.test.js` drives the real district with key-press steering to the
first three stops: up Nob Hill, down Powell, never inside a building, more than 55 m of climb and over 0.3 s of air.

## Licence and attribution

- Code ported from slop-sanfrancisco is MIT. Its notice is in `games/junk-run/NOTICE.md`.
- DataSF data is PDDL or CC0. Attribution is a courtesy.
- USGS 3DEP elevation is public domain.
- OpenStreetMap is ODbL. The source road graph checks one-way direction against OSM, so the district file is a
  derived database. Obligations: show "© OpenStreetMap contributors" (the HUD does, linked to the OSM copyright page,
  at all times), and offer the district file under the ODbL. It ships unencrypted in the build and the extractor is
  in the repo, which meets that. This is a reading of the licence, not legal advice.
- The truck carries the Ally mark (`public/ally-logo.svg`) and no maker's marks.

## Risks

| Risk | Evidence | What to do |
| --- | --- | --- |
| The handling has only been judged by numbers and a script, not by a person | Tests and the drive tool; nobody has played it | A feel pass by Nick and two cold testers on the preview before tuning anything else |
| Performance on ordinary hardware is unknown | One M4 Max measured | Run `drive.mjs` on a 2022 Intel or M1 laptop, and the preview in Safari, before committing to the district size |
| The source repo is two days old, AI-generated and could vanish or change | Commit `bdd5d37`; spot checks only (stops on streets, plausible grades and widths) | The district file is committed and rebuilds from a pinned checkout. A raw-data extractor from DataSF is the fallback, and the formats show what it must produce |
| The district ends at a wall | Invisible wall at the box edge; the terrain stops and buildings are cut by centroid | A low-detail skirt from the source's regional tiles (8 m terrain and building boxes) out to the fog |
| Market St is two carriageways, each carrying the full street width | Lane paint landed on sidewalks until masked against curbs | Stops and future traffic need the lane geometry the source's `road-network.js` derives, not raw centrelines |
| The ground map is a 4,180 × 3,800 canvas (about 85 MB on the GPU with mipmaps) | Now that paint is geometry it only carries asphalt, sidewalk and park fills | Drop it to 1 px/m before measuring on integrated GPUs |
| The look is one window pattern on every facade | Screenshots | Per-type facades (the source already classifies rowhouses, flats, towers) and a few landmarks as compass points |
| The ODbL reading may be wrong | One-way flags checked against OSM make the file a derived database, by this doc's reading | A short legal check before launch; the on-screen credit and the shipped file already meet the usual reading |

## Recommendation

Build v1 on this spike's shape:

1. WebGLRenderer with stock materials. Re-measure WebGPU when a scene feature needs it (compute traffic, many lights).
2. Keep the offline extractor and the compact committed district. Reuse slop-sanfrancisco's processed data, not its
   code. Grow the district from the same files: the core box already covers Russian Hill, Lombard and the
   Embarcadero.
3. Keep the pure physics step and its tests as the contract for feel changes; tune `TUNING` from playtests.
4. First tasks after the feel pass: stops on the curb rather than the centreline, traffic on lanes, the edge skirt,
   per-type facades, then the concept's tricks and multiplier.
