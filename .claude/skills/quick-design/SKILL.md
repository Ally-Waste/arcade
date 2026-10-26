---
name: quick-design
description: Write a short design spec for a small Breezeway Rush change, such as jump arc, lane change time, slide length, speed ramp, obstacle spacing, or a minor mechanic tweak. Records old and new values, the reason, knock-on effects on other feel numbers, and acceptance criteria. Writes docs/design/changes/<slug>.md. Use before changing a gameplay constant or adding a small behavior.
argument-hint: "[short description of the change]"
---

# Quick design

The light design path. Use it for changes under about a week of work: tuning numbers, a small behavior tweak, a small addition to an existing system, or a standalone feature too small for a full design doc. Most tuning changes take hours.

Output is `docs/design/changes/<slug>.md`. Write it directly.

## Classify the change

Read the argument and pick one type.

- Tuning. Numbers change. Behavior does not. "Raise jump velocity from 10.4 to 11."
- Tweak. A small behavior change with no new states or systems. "Allow a slide to cancel a jump on the way down."
- Addition. A small mechanic in an existing system, adding one or two states. "Add a short lane-change buffer like the jump buffer."
- New small system. Standalone, no existing doc, under a week. "An attract-mode loop for the booth."

Stop if the change adds a system with many cross-system dependencies, needs more than a week, or rewrites a core rule such as how collisions work. Say so and suggest a full design doc under `docs/design/` instead.

## Find the current values

The feel constants live in code. Read them each time. Do not trust numbers in an older spec.

| Feel | Where | Constant |
| --- | --- | --- |
| Lane positions | `src/game/model.js` | `LANES` |
| Lane change speed | `src/game/model.js`, `update()` | Exponential rate in `1 - Math.exp(-k * dt)` |
| Jump launch velocity | `src/game/model.js`, `update()` | `this.vy = ...` on jump |
| Gravity | `src/game/model.js`, `update()` | `this.vy -= g * dt` |
| Jump buffer | `src/game/model.js`, `command()` | `this.jumpBuffer = ...` |
| Slide length | `src/game/model.js`, `command()` | `this.slide = ...` seconds |
| Speed ramp and cap | `src/game/sequences.js` | `speedAt(distance)` |
| Obstacle spacing and recovery | `src/game/sequences.js`, `composeSequence` | `spacing`, `recovery` |
| Sim step | `src/game/model.js` | `STEP` |

Also check `docs/design/changes/` for earlier specs that touched the same constant. Name each one and say whether it agrees or conflicts. Name a prior spec even when it agrees. "No conflicts" alone reads the same as "no prior specs".

## Derive the feel numbers

A constant alone does not say how the game feels. Convert it to what the player experiences, before and after.

- Jump apex height = v² / (2g). Airtime = 2v / g.
- Ground covered in one jump = speed × airtime. Check it at the starting speed and at the cap.
- Lane change time to 95% of the way = ln(20) / k.
- Time to reach top speed. For `speedAt = min(cap, s0 + d / r)`, distance to cap is (cap - s0) × r. Time is r × ln(cap / s0).
- Reaction time between obstacles = spacing / speed.

Worked example at the time of writing: launch 10.4 and gravity 26 give a 2.08 m apex and 0.8 s airtime. At the 23 m/s cap one jump covers 18.4 m. Lane rate 18 reaches 95% in 0.17 s. The ramp from 11 to 23 m/s at r = 160 reaches the cap after 1,920 m, about two minutes. Recompute from the current code before using any of these.

## Check the knock-on effects

Feel numbers are coupled. For each change, check:

- Jump distance at the cap against the minimum obstacle spacing. A jump longer than the gap lands on the next obstacle.
- Airtime against the slide length. A slide that ends before an overhead barrier passes is a collision the player could not avoid.
- Slide pose height against the barrier height. `ART_PIPELINE.md` records the measured slide pose and barrier heights. The animation must still match the collision rule.
- Lane change time against reaction time. `composeSequence` keeps at least 1.3 s of response time at the cap. Any change to the ramp or spacing must keep that rule.
- Character animation timing. The jump and slide clips in `public/assets/models/valet.glb` were authored for the current airtime and slide length. A large change may need clip time scaling.
- Phone and booth. A tap on glass has more latency than a key. A change that only feels right on keyboard is not done.

## Spec format

For a tuning change:

```markdown
# <Title>

Type: Tuning
System: <runner model | sequences | ...>
Date: <today>

## Change
| Parameter | File | Old | New | Reason |

## Feel numbers
| Feel | Old | New |
| Jump apex m | | |
| Airtime s | | |
| Jump distance at cap m | | |

## Knock-on checks
One line per coupling above: holds, or what changes.

## Acceptance criteria
- [ ] `npm test` passes. `tests/model.test.js` and `tests/sequences.test.js` cover jump, slide, lane bounds, spacing, and the speed cap.
- [ ] The difference is visible in a `?debug=1` run with slow motion and frame step.
- [ ] Played on a phone with touch and on the booth input device.
- [ ] No regression in <the related behavior>.
```

For a tweak or addition, add these sections after the type line:

- Summary. One or two sentences on what changes and why.
- Motivation. The player problem it solves. Cite the playtest report in `docs/playtests/` if one prompted it.
- Current rule. Quote the code or doc that defines today's behavior, with file and line.
- New rule. Precise enough to implement from this text alone. List new states and new parameters with their ranges.
- Affected systems. A table of system, impact, and action needed.
- Acceptance criteria. Specific and testable, plus a no-regression line.

For a new small system:

- Overview. One paragraph a new team member could follow.
- Core rules. Numbered for sequences, bulleted for conditions.
- Tuning knobs. A table of knob, default, range, and why that default.
- Acceptance criteria. Functional, edge case, feel, and no regression on neighbors.
- Estimated implementation in hours.

## Write the spec

Pick a kebab-case slug that describes the change, such as `jump-arc-higher` or `slide-cancel-jump`. Write to `docs/design/changes/<slug>.md`, creating the folder if needed. If the file exists, append a date to the slug.

After writing, give the path, the type, and the one feel number that changes most.

A quick spec skips a full design review by design. It is for small, low-risk changes where the review costs more than the risk. If the work grows past the limits under "Classify the change", stop and say so.
