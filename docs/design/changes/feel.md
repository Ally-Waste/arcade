# Feel pass: jump, lanes, camera, hitstop, near miss, slide

Type: Tuning plus two additions (hitstop, near-miss bonus)
System: runner model, renderer camera, character clips
Date: 2026-10-26

Prior specs touching these constants: none in `docs/design/changes/`. The other agent's README note "Faster difficulty curve" (2026-10-26) changed `speedAt` to reach 23 m/s at 720 m; this spec leaves the ramp alone.

## Change

| Parameter | File | Old | New | Reason |
| --- | --- | --- | --- | --- |
| Jump launch velocity | `model.js` | 10.4 | 9.3 | 0.8 s in the air floats; runners sit near 0.55 s |
| Gravity rising | `model.js` | 26 | 30 | Snappier rise |
| Gravity falling | `model.js` | 26 | 42 | Falls faster than it rises, the classic arcade shape |
| Lane change rate k | `model.js` | 18 | 22 | 95% in 0.14 s instead of 0.17 s |
| Jump buffer | `model.js` | 0.16 | 0.16 | Unchanged |
| Slide length | `model.js` | 0.85 | 0.85 | Unchanged; the clip changes, not the rule |
| Hitstop | `main.js` | none | 70 ms sim freeze on a hit | Impact reads as impact |
| Camera x follow | `cinematic-world.js` | 0.09 × x, instant | 0.22 × x, damped at 7/s | The camera leans into the lane change a beat late |
| Camera roll | `cinematic-world.js` | none | up to 2° against the lane change | Sells the weight shift |
| Landing dip | `cinematic-world.js` | none | 0.07 m camera dip on landing, damped | The ground arrives |
| FOV punch on hit | `cinematic-world.js` | none | −3° for 120 ms | Pairs with hitstop |
| Near-miss bonus | `model.js` | none | +25 and a "Close call" toast | Rewards late, tight dodges; the most proven delight in the genre |
| Slide clip | `tools/build_snow.py` | held crouch | baseball slide: drop in, hold, pop up | Nick's ask; reads as a slide, not a squat |

## Feel numbers

| Feel | Old | New |
| --- | --- | --- |
| Jump apex m | 2.08 | 1.44 |
| Airtime s | 0.80 | 0.57 (0.31 up, 0.26 down) |
| Box clearance window s (y > 0.95) | 0.12 to 0.68 | 0.12 to 0.46 |
| Jump distance at 11 m/s | 8.8 m | 6.3 m |
| Jump distance at the 23 m/s cap | 18.4 m | 13.1 m |
| Lane change to 95% | 0.17 s | 0.14 s |
| Time to top speed | 720 m, about 44 s | unchanged |

## Knock-on checks

- Jump distance at the cap (13.1 m) against the minimum beat spacing (18 m): holds, with more margin than before.
- Airtime against slide length: a slide outlasts the new airtime by 0.28 s; a jump-then-slide chain still reads.
- Slide pose height against the 1.585 m barrier: the new clip must keep every vertex under 1.585 m in every sampled frame. `tools/audit-character.mjs` enforces it and fails the build if the pop-up swings an arm too high.
- Lane change time against reaction time: `composeSequence` keeps 1.08 s between mature beats; 0.14 s is well inside.
- Autopilot lead: the jump lead drops from 0.34 s to 0.28 s so the crossing lands near the new apex. The fairness test (2,000 m on eight seeds, zero hits) must still pass; if it fails, the arc is unfair to humans too.
- Character clips: the Jump clip plays once and clamps; the Slide clip is 0.8 s and plays once, matching the 0.85 s rule.
- Phone latency: swipe recognition adds up to one frame; the box window is 0.34 s wide, so a late swipe still clears when it lands inside the window.

## Near-miss rule

A cleared obstacle counts as a close call when any of these hold at the crossing:

- the player left the obstacle's lane less than 0.3 s before;
- a box was cleared with the player below 1.2 m;
- a bar was cleared with less than 0.25 s of slide remaining.

Close calls pay 25 points on top of the 10 for the dodge, fire a `near` event, and never trigger during the damage-protection window.

## Acceptance criteria

- [ ] `npm test` passes, including the autopilot fairness test with the new lead.
- [ ] In a `?debug=1` run with frame step, a jump reaches its apex in about 9 frames at 30 fps and lands in about 17.
- [ ] A late lane change past a cart shows "Close call" and +25 on the score.
- [ ] A hit freezes the world for about four frames, with the FOV punch and the shake, then resumes.
- [ ] The slide clip starts standing, is at its lowest within 0.2 s, and the audit reports a maximum height under 1.585 m.
- [ ] `tools/audit-character.mjs` passes on the rebuilt `valet.glb`.
