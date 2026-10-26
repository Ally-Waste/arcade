---
name: playtest-report
description: Turn Breezeway Rush playtest notes into a structured report at docs/playtests/<date>-<tester>.md, or print a blank report for an observer to fill in. Covers phone and booth sessions, first impressions, pain points, bugs, and the top three priorities. Use after anyone plays the game and leaves notes, video, or recollections.
argument-hint: "[new | analyze <path-to-notes>]"
---

# Playtest report

Two modes.

- `new` prints a blank report into the conversation for an observer to fill in during a session. It writes nothing.
- `analyze <path>` reads raw notes and writes a structured report.

With no argument, use `analyze` if the user pasted or pointed at notes, otherwise `new`.

## Platforms

Breezeway Rush has two real platforms. Record which one the session used.

- Phone. Touch controls (`#touch-controls` in `src/main.js`), portrait. The hard target.
- Booth. The convention machine on a TV, played with keyboard or gamepad. Players stand, often have never seen the game, and play one short run while others watch.

The booth session type matters. A booth player gives one run of attention with no tutorial reading. A phone player may replay. Judge findings against the platform they came from.

## Report template

```markdown
# Playtest: <tester> on <date>

## Session
- Date:
- Build: <git short SHA from `git rev-parse --short HEAD`>
- Platform: Phone (touch) | Booth (TV + gamepad) | Booth (TV + keyboard)
- Device and browser:
- Duration:
- Runs played:
- Tester: <name or anonymous id>
- Session type: First time | Returning | Targeted test
- Observer present: yes | no

## Test focus
What this session set out to check.

## First impressions, first run
- Understood the goal? Yes | No | Partly
- Understood the controls without help? Yes | No | Partly
- First input attempted:
- Emotional response: Engaged | Confused | Bored | Frustrated | Excited
- Notes:

## Gameplay flow
### What worked
-
### Pain points
- <issue>. Severity: High | Medium | Low
### Confusion points
- <where, and why the tester was confused>
### Moments of delight
-

## Bugs
| # | Description | Platform | Severity | Reproducible |
| --- | --- | --- | --- | --- |

## Feature feedback
### <feature, such as magnet, service objectives, community transition>
- Understood its purpose? Yes | No
- Found it engaging? Yes | No
- Tester suggestions:

## Numbers, if captured
- Score and distance per run:
- Cause of each game over: <obstacle type and lane>
- Bags collected, longest streak:
- Features discovered versus missed:
- Time from page load to first input:

## Overall
- Would play again? Yes | No | Maybe
- Difficulty: Too easy | Right | Too hard
- Pacing: Too slow | Good | Too fast
- Run length preference: Shorter | Good | Longer

## Findings by type
### Design changes
### Tuning
### Bugs
### Polish

## Top three priorities
1.
2.
3.
```

## Analyze notes into the template

Read the notes in full. Fill every field the notes support. Leave a field as `not recorded` when the notes are silent. Never infer a tester's reaction the notes do not state.

Cross-check against what the game intends. The design record lives in `README.md`, `QA.md`, and any files under `docs/design/`. Flag an observation that contradicts the intended experience, and quote the line it contradicts.

Sort each observation into one bucket.

- Defects go in the Bugs table. A crash, a frame drop, a stuck input, a touch button that misses, a visual glitch. Something that breaks rather than plays badly. A bug is never a pain point.
- Pain points are how the game feels to play. Unfair-feeling collisions, unclear obstacles, a slide that reads late.
- Tuning covers numbers that feel wrong: jump arc, lane change speed, speed ramp, spacing. The `quick-design` skill writes the change spec for these.
- Polish covers friction that does not block play.

For a booth session, also note what spectators did. Whether they understood the game from watching is a booth finding.

## Choose the top three

Rank by how many players the issue would hit and how early in a run. A first-run confusion on the booth outranks a late-run nit on phone. Each priority names the evidence from this session, not a general opinion.

## Write the report

Write to `docs/playtests/<YYYY-MM-DD>-<tester>.md`. Use today's date and a kebab-case tester name, or `anon-<n>` if unnamed. Create the folder if needed. If the file exists, add a numeric suffix rather than overwrite.

After writing, give the user the path and the three priorities in one short list.
