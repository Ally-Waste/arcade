---
name: accessibility
description: Write or audit the Breezeway Rush accessibility requirements at docs/design/accessibility.md. A checklist for a browser game covering the committed tier, keyboard and alternate input, reduced motion and flashes, color independence, text size and contrast, screen reader status, audio, per-system concerns, a test plan, and known limitations. Use when setting accessibility commitments, before the convention, or when a change touches input, HUD, motion, or color.
argument-hint: "[audit | <section name>]"
---

# Accessibility

This doc holds the project-wide accessibility commitments, the feature checklist, the test plan, and the audit history. Per-element notes belong in `docs/design/hud.md`. When a feature conflicts with a commitment here, change the feature, not the commitment, unless the doc is revised on purpose.

Output is `docs/design/accessibility.md`. Write it directly. With `audit`, verify each row against the running game and update its status. Otherwise fill missing sections.

## Read what exists

The game already does some of this. Record it accurately before planning more.

- `src/game/input.js` maps arrows, WASD, Space, Escape, and P. `dispatch()` is the single entry point for other input adapters, such as a gamepad.
- `src/main.js` reads `prefers-reduced-motion` into the Extra motion setting. It has `role="status"` and `aria-live` regions for the toast, countdown, and messages. It has `role="progressbar"` on service goals, `aria-label` on lives and touch buttons, and focus moves to Play, Resume, and Again. The info dialog uses `showModal` and restores focus on close.
- `src/style.css` has `:focus-visible` outlines. Check the font sizes used on the HUD.
- `src/game/audio.js` synthesizes all sound. Settings offer mute only.

## Tier commitment

| Tier | Commitment |
| --- | --- |
| Basic | Critical text readable at standard size. No feature needs color discrimination alone. Sound can be muted. No photosensitivity risk. Pause anywhere. |
| Standard | Basic, plus remappable keys, a second input method, adjustable text size that survives browser zoom, reduced-motion mode, and visual cues for gameplay-critical sounds. |
| Comprehensive | Standard, plus a screen reader can operate every menu and hear game status, independent volume controls, high contrast mode, and an assist mode for speed. |
| Exemplary | Comprehensive, plus full caption styling, cognitive-load assists, haptic alternatives, and an external audit. |

Pick a target and write three to five sentences of rationale. Name the barriers this genre creates. A lane runner is fast and timed, so motor and reaction barriers dominate, and reading barriers are small. Name the audience. Booth visitors are strangers with no setup time, on a TV at standing distance. Phone players bring their OS settings. Name what dropping a tier would cost, in players. Then list features raised above the tier and features excluded. Every exclusion also goes in Known limitations.

## Keyboard and alternate input

- [ ] Every action works from the keyboard: start, move, jump, slide, pause, resume, restart, and every dialog and setting.
- [ ] Tab order through menus is logical. No element is unreachable. No keyboard trap outside an open modal.
- [ ] Focus is visible on every interactive element against every backdrop.
- [ ] Keys can be remapped, or a documented alternate set exists for each action. WASD and arrows count as a pair today.
- [ ] No action needs two keys at once or a held key. If a hold is added, offer a toggle.
- [ ] No sustained rapid input over three presses per second.
- [ ] A gamepad adapter calls `InputController.dispatch()` with the same actions, so menus and play both work from the pad at the booth.
- [ ] Touch targets are at least 44px and spaced so a thumb does not hit two.
- [ ] Pause works in every state, including countdown and community transitions. Losing window focus pauses a run.

## Motion, flashes, and the camera

- [ ] `prefers-reduced-motion: reduce` sets the default, and the in-game setting overrides it both ways.
- [ ] Reduced motion removes camera shake, camera feedback, particle trails, scrolling and parallax in menus, and HUD slide or pulse animations. It keeps the runner and obstacle motion the player needs to read.
- [ ] Each animation is listed in a table: name, severity mild, moderate, or high, whether reduced motion disables it, and its replacement.
- [ ] No content flashes more than three times per second above the luminance threshold. Check collisions, bloom on the magnet, and pickup sparks.
- [ ] Depth of field and bloom never hide an obstacle.

## Color independence

Fill this table with every place color carries meaning. Each row needs a backup that works for red-green and blue-yellow color blindness.

| Location | Color signal | What it means | Non-color backup | Status |
| --- | --- | --- | --- | --- |
| Clean Sweep bags | Green ring | Counts toward the sweep goal | Ring shape and the sweep counter | |
| Lives | Filled versus empty hearts | Lives left | Icon count and `aria-label` | |
| Obstacles | Stripes, cardboard tone | Jump versus slide versus change lanes | Silhouette and height | |

- [ ] Check screenshots from `npm run measure` in a color blindness simulator. No information is lost.
- [ ] Each community's palette keeps obstacles distinct from scenery.

## Text and contrast

- [ ] Body text contrast at least 4.5:1. Large text, 18px or 14px bold and up, at least 3:1. Measure against the brightest and darkest community backdrops.
- [ ] HUD text that matters, such as lives and the magnet timer, is at least 16px on a 390px-wide phone and readable from booth distance.
- [ ] The page works at 200% browser zoom with no lost content. Check the HUD and dialogs.
- [ ] `prefers-contrast: more` gets opaque panels behind HUD text.

## Screen reader status

A blind player cannot play a lane runner by audio alone today. They can still use every menu, hear status, and learn their result.

- [ ] Every button and control has an accessible name. Icon buttons use `aria-label`.
- [ ] Game state changes are announced through a polite live region: run started, paused, community reached, game over with score.
- [ ] The countdown is the only assertive announcement. Nothing announces every frame or every pickup.
- [ ] Progress bars expose current values as they change.
- [ ] Dialogs have a label, trap focus while open, and return focus on close.
- [ ] Tested with VoiceOver on iOS and macOS. Note results for TalkBack and NVDA if available.

## Audio

- [ ] Every sound that changes what the player should do next has a visual equivalent. Fill a table: sound, meaning, visual backup, caption needed.
- [ ] Sound can be muted from the game and from the pause state. Mute persists.
- [ ] Separate music and effects volume, if music is ever added.
- [ ] No critical cue lives only above 4 kHz.

## Cognitive

- [ ] How to play is reachable from the title card and from pause, not only on first visit.
- [ ] No message with actionable content auto-dismisses in under five seconds.
- [ ] Count what a running player must track at once. Over four things is a review trigger for HUD clarity.
- [ ] An assist option for starting speed or ramp rate, if the tier calls for it. `src/game/sequences.js` owns the ramp.

## Per-system matrix

One row per system: runner and collisions, service objectives, magnet, community transitions, HUD, menus, booth idle flow. Columns are visual, motor, cognitive, and auditory concerns, then whether each is addressed. A system with an unaddressed concern is a known limitation or an open issue, never silently fine.

## Test plan

| Check | Method | Pass |
| --- | --- | --- |
| Contrast | Contrast checker on screenshots of every community | All text meets the ratios above |
| Color | Simulator on gameplay screenshots | No information lost |
| Keyboard | Unplug the mouse, play two runs, change every setting | Everything reachable, focus always visible |
| Reduced motion | OS setting on, play a run, open every dialog | Listed animations gone, gameplay readable |
| Screen reader | VoiceOver through title, settings, a run, game over | Every control named, status announced, score heard |
| Zoom | 200% browser zoom on desktop | No clipped or overlapping text |
| Booth | Gamepad only, standing at TV distance | Start, play, restart without touching the keyboard |

Record people with disabilities who played, and what they found, under Audit history.

## Known limitations and audit history

Known limitations table: feature, tier that requires it, why it is excluded, who it affects, mitigation. A lane runner's timed input cannot be extended without changing the game. An assist speed is the usual mitigation. Every entry is a risk. Assess it honestly.

Audit history table: date, auditor, type, scope, findings, status. Add a row on every `audit` run.

End with an open questions table.
