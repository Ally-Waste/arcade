---
name: soak-test
description: Write a soak test protocol for the Breezeway Rush booth build and analyze the filled-in log. Covers WebGL and JS memory growth, renderer.info.memory counts, frame-time drift, graphics context loss, idle auto-reset, and player fatigue over hours on one machine. Writes docs/soak/<date>-<duration>.md. Use before the convention, after fixing a leak, or after any change to reset, disposal, or the render loop.
argument-hint: "[30m | 1h | 2h | 4h | 8h] [memory | stability | booth | fatigue | all]"
---

# Soak test

The booth runs one Chrome tab on one machine for a full convention day. A soak test is a long session with set observation points. It surfaces what short runs cannot:

- Memory leaks. GPU or JS memory that grows run after run because something is not disposed.
- Frame-time drift. A booth that is smooth at 9am and stutters by 3pm.
- State accumulation. Bugs after the hundredth reset: stale items, flights, timers, or listeners.
- Booth failures. The game stuck on a dialog, paused by a lost focus, or showing a dead screen after the GPU drops the context.
- Fatigue. Whether a run still feels good on the fortieth attempt, for staff and for repeat visitors.

This skill writes the protocol and analyzes the results. A person runs it. A protocol document is not a result.

## Arguments

Duration, default `2h`:

| Duration | Checkpoints | Use |
| --- | --- | --- |
| 30m | T+0, 10, 20, 30 | Regression check after one fix |
| 1h | T+0, 15, 30, 45, 60 | Most leak categories |
| 2h | T+0, 20, 40, 60, 80, 100, 120 | First full soak |
| 4h | T+0, 30, 60, 90, 120, 180, 240 | Half a booth day |
| 8h | T+0, then every 60 | A full booth day. Required once before the convention. |

Focus, default `all`: `memory`, `stability`, `booth`, `fatigue`, or `all`. The first soak uses `all`. Narrow focus is for a regression soak after a specific fix.

## Load context

- `src/main.js`. The `?debug=1` meter text, the `webglcontextlost` handler, the `blur` pause, settings, and the dialog code.
- `src/game/cinematic-world.js`. `reset()`, `dispose()`, and the render loop.
- `ART_PIPELINE.md`. Flights cap at 24, and trails and sparks use fixed buffers. Reset clears flights and the field.
- The most recent files in `docs/playtests/`, so known issues are not logged twice.
- Budgets from the table in `CLAUDE.md`.

## Booth session cycle

Booth traffic is a loop, not one long run. Repeat this cycle for the whole duration:

1. Start a run from the title card. Play to game over. Vary skill: some short runs, some long ones that reach a community transition.
2. Leave the game-over card untouched for one to three minutes.
3. Every few cycles, open and close How to play and Settings. Toggle quality once per hour.
4. Every hour, leave the machine idle for ten minutes with no input.

Use the actual booth machine, browser, TV, and input device when possible. Record which were used.

## Memory items

Record each value in the unit the tool shows. Never convert units. Every threshold is a ratio or delta against this session's own T+0, so it holds whatever the unit.

Sources, all in Chrome:

- `?debug=1` meter. Shows `renderer.info.memory.geometries`, draws, triangles, items, flights, and state.
- `renderer.info.memory.textures` is not in the meter today. Record it as `NOT ASSESSED` unless the build exposes it. Adding it to the meter is a recommended fix.
- Chrome Task Manager, opened with Shift+Esc. Record the tab's memory footprint and the GPU process memory.
- DevTools console. `performance.memory.usedJSHeapSize`, a Chrome-only value.

Alert thresholds:

- JS heap or GPU process memory grows more than 20% from T+0 after the first 15 minutes. Some growth on first load is expected. Sustained growth is a leak.
- Any value grows monotonically across three or more checkpoints.
- Geometries and textures read at the title card must return to the same count after every reset. These are the absolute numbers worth watching. A count that sits one higher after each run is a leak no matter how small.
- Items and flights must return to their starting values at the title card. Flights never exceed 24.

If no memory source could be read, nothing was measured, and "no leak detected" means "no leak could have been detected". The verdict is NOT ASSESSED.

## Stability items

At each checkpoint:

- [ ] No crash, hang, white screen, or "Aw, Snap" page since the last checkpoint.
- [ ] Frame rate on the meter is in line with T+0. Note p95 if a measure run was taken.
- [ ] Audio still plays after the last few runs. Watch for a suspended audio context.
- [ ] HUD renders correctly, with no stale objective or power timer.
- [ ] Input responds on the booth device with no lost or doubled actions.
- [ ] Console shows no new errors or warnings.

## Context loss

Run this once per soak, at a checkpoint after T+60, and again whenever the GPU or driver hiccups on its own.

```js
document.querySelector('#world canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()
```

Expected today: the run pauses, input stops, and a "Game interrupted" card offers a reload. Record:

- [ ] The card appears and nothing throws.
- [ ] Reload returns to a working title card.
- [ ] How long the booth would sit dead if no staff member is watching. An unattended booth needs an automatic recovery, not a button. Log it as an issue if recovery needs a person.

## Idle auto-reset

The booth must return to an attract state with no staff action. Check each hourly idle period:

- [ ] Idle on the game-over card returns to the title card within the intended timeout.
- [ ] Idle while paused returns to the title card. The window `blur` handler pauses a running game, so a booth that loses focus to an OS notification parks itself paused.
- [ ] An open dialog closes on idle.
- [ ] The display does not sleep and the OS shows no update or notification over the game.

If the build has no idle reset, record it as an issue. It is a booth requirement, and its absence is never a pass.

## Fatigue items

At each checkpoint, ask the tester:

- Does the core run still feel rewarding? Yes or no.
- Difficulty: too easy, right, or too hard.
- Any "seen this before" moments since the last checkpoint? This tests content exhaustion across communities and route sequences.
- Any frustration since the last checkpoint, and its cause.
- Any peak moment since the last checkpoint, and its cause.

## Protocol document

Write to `docs/soak/<YYYY-MM-DD>-<duration>.md`. Create the folder if needed. Sections:

1. Header. Date, duration, focus, build SHA, machine, browser version, display, input device.
2. Setup checklist. Fresh launch of the production build from `npm run build` and `npm run preview`. Background apps closed. Task Manager and the `?debug=1` meter visible. Known issues to watch, from the latest playtest.
3. Baseline at T+0, taken at the title card before the first run. JS heap, tab memory, GPU process memory, geometries, textures, draws, triangles, and fps. Record each unit.
4. One checkpoint block per time in the table above. A memory table with value, delta from T+0, and alert. Then the stability, booth, and fatigue checklists, and free observations.
5. Context loss and idle results.
6. Analysis. Memory trend per checkpoint with growth per hour. Extrapolated time to trouble at that rate, measured against a day of booth hours. Crash and hang counts. Worst fps and when. Fatigue curve.
7. Issues. ID `SOAK-001` and up, severity S1 to S4, checkpoint, description.
8. Verdict.

## Verdict

- PASS. No leak, stable throughout, idle reset and context recovery work, fun holds.
- PASS WITH CONCERNS. Minor drift or fatigue to fix before the convention.
- NOT ASSESSED. The soak did not run long enough to show what it looks for, or no memory source was readable, or the protocol was never run. Record `NOT ASSESSED: reached T+<n> of <duration>; checkpoints <list> not reached`.
- FAIL. A confirmed leak, a crash or hang, a booth that cannot recover unattended, or severe fatigue.

A short soak cannot return PASS. Slow leaks and late failures are invisible early. NOT ASSESSED ranks above both pass values and below FAIL. A crash at T+20 is a real finding however short the run, so it is never demoted behind the run's length.
