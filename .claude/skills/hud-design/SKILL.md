---
name: hud-design
description: Write or revise the Breezeway Rush HUD design doc at docs/design/hud.md. Covers HUD philosophy, the information inventory, layout zones for phone portrait and the booth TV, per-element specs, gameplay states, visual budget, notifications, and acceptance criteria. Use when adding, moving, or cutting anything that overlays the game while the player is running.
argument-hint: "[element or section to revise, or blank for the full doc]"
---

# HUD design

The HUD is everything drawn over the world while the player controls the runner. Menus, dialogs, and the title card are out of scope. The test: if it shows while the player is steering, it belongs here.

Output is one file, `docs/design/hud.md`. Write it directly. If it exists, revise only the sections that are missing, stale, or named in the argument.

## Read the current HUD first

The HUD already exists. Inventory it from code before designing anything.

- `src/main.js` holds the HUD markup (`#hud`, `#service-objectives`, `#power`, `#game-toast`, `#countdown`, `#pickup-feedback`, `#touch-controls`) and the code that updates it.
- `src/style.css` holds sizes, positions, and fonts. Note every `font-size` under 12px and whether any rule uses `env(safe-area-inset-*)`.
- `src/game/model.js` emits the events and state the HUD reads.
- `docs/design/accessibility.md` and `docs/design/art-bible.md`, if they exist, set contrast, motion, and type rules the HUD must follow.

Take screenshots at phone size and booth size with `npm run measure -- --phone` and `npm run measure`. They land in `tools/.cache/measure/<label>/`. Judge the HUD in `play.jpg`, not only in a mockup.

## HUD philosophy

Write one paragraph that states this game's relationship with on-screen information. It is a design constraint, not a feature list. Every later element is measured against it. Without it, elements get added one reasonable request at a time until the HUD covers the world.

Examples of the register to aim for. A stealth game: "The world is the interface. If the player has to look away from the environment to survive, the HUD has failed." A runner on a phone: "The lane ahead is the game. Anything the thumb or the eye must leave the lane for has to pay for that glance."

Then state the visibility principle, the default for ambiguous cases. Pick one of HIDE, SHOW, or CONTEXTUAL. Most games want CONTEXTUAL.

Then complete the Rule of Necessity sentence: "A HUD element earns its place when ______." Examples: "the player would make worse lane decisions without it in the next two seconds", or "removing it in playtests confuses more than a quarter of first-time players." This sentence is the veto on future requests to add HUD elements. Cite it in reviews.

## Information inventory

List every piece of information the game produces, whether or not the HUD shows it. Then categorize each one. Do this before any layout work. It is the most consequential HUD decision.

| Information | Always show | Contextual | On demand | Hidden (world or audio) | Reasoning |
| --- | --- | --- | --- | --- | --- |
| Lives left | X | | | | A collision decision changes when one life is left |
| Score | | X | | | Matters at the end and at milestones, not mid-dodge |
| Bag count and multiplier | | X | | | Show while a streak is live, hide on reset |
| Route progress to next community | | X | | | Useful near a boundary, noise elsewhere |
| Service objectives | | X | | | Show while a goal is active in this stretch |
| Magnet time left | | X | | | Exists only while the power is active |
| Upcoming obstacle type | | | | X | The obstacle silhouette carries it |
| Personal best | | | X | | Title card and records dialog |

Replace the example rows with what the code actually tracks. Flag a conflict when the philosophy says "minimal" but the always-show column keeps growing.

## Layout zones

Name zones before placing elements. Every element must sit in a zone defined here.

The center of the screen is the lane ahead. Keep the middle 40% of width and height clear of anything persistent. Only brief, high-contrast cues may appear there, such as the countdown.

| Zone | Position | Primary elements | Max simultaneous | Notes |
| --- | --- | --- | --- | --- |
| Top left | Inside safe margin | Score cluster | 1 | Player's own progress |
| Top right | Inside safe margin | Lives, pause | 2 | Pause must stay reachable by thumb or key |
| Top center | Below the notch | Route meter, magnet timer | 2 | One message line at a time |
| Center | Middle 40% | Countdown | 1 | Nothing persistent |
| Bottom | Above home indicator | Touch controls, toasts | 2 | Thumbs cover this zone on phones |

Safe-zone margins by target:

| Target | Top | Bottom | Left | Right | Notes |
| --- | --- | --- | --- | --- | --- |
| Phone portrait | 15% | 10% | 5% | 5% | 15% top clears the notch or camera cutout. Use `env(safe-area-inset-*)` with `viewport-fit=cover`. |
| Phone landscape | 5% | 5% | 15% | 15% | Hands cover the side zones |
| Booth TV | 10% | 10% | 10% | 10% | Action-safe for TVs that overscan. Test on the real booth TV, not a monitor. |
| Desktop browser | 3% | 3% | 3% | 3% | Check at 1280x800 for crowding |

## Element specs

One row per element. This is the implementation brief.

| Element | Zone | Always visible | Trigger | Data source | Updates | Max width (% screen) | Min readable size | Overlap priority | Non-color alternative |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lives | Top right | Yes | | `model.lives` | On collision | 15% | 24px icons on phone | 1 | Icon count, `aria-label` with the number |
| Magnet timer | Top center | No | Magnet active | `model.magnet` | Every frame | 30% | 16px text | 3 | Seconds as text, not only a draining bar |

Then a detail block per element:

- Visual description. Shape, fill direction, background treatment.
- Data displayed, including any text label.
- Update behavior. Tween timing, flash on large change.
- Urgency states. For lives: normal, last life, zero.
- Interaction. Display only, or tappable. Tappable elements need 44px targets on phone.
- Player customization, if any.

## States by gameplay context

The HUD is a state machine. Cover every state `model.state` can take plus the overlays.

| Context | Shown | Hidden | Modified | Transition in |
| --- | --- | --- | --- | --- |
| Title (`ready`) | Nothing from the HUD | All | | Instant |
| Countdown | Countdown | Score cluster | | Fade 200ms |
| Running | Per the inventory | | | Instant on go |
| Community transition | Zone label | Objectives | Route meter resets | Per `src/game/sequences.js` timing |
| Paused | Pause card | Touch controls | World dims | Instant |
| Game over | Result card | All HUD | | Fade 300ms |
| Graphics context lost | Interrupted card | All HUD | | Instant |

## Information hierarchy and visual budget

Give every element a tier: MUST KEEP, SHOULD KEEP, CAN HIDE, or ALWAYS HIDE. Give the reason and what carries the information when it is hidden. This is the order the budget drops elements in.

| Budget | Limit | How to measure |
| --- | --- | --- |
| Simultaneous visible HUD elements | 6 | Count non-faded elements in `play.jpg` |
| Screen area covered while running | 12% | HUD element pixels over total pixels |
| Center zone coverage | 0% persistent | Only the countdown may enter |
| Text contrast | 4.5:1 | Against the brightest and darkest community backdrops |
| Panel opacity behind text | 65% max | The lane must read through it |
| Minimum size at 390px wide | 40px icons, 16px text | Measure in the phone screenshot |

These are limits, not guidelines. Anyone proposing a new element states which line it affects, the new total, and what gets reduced to stay inside. "It's a small icon" is not an analysis.

## Notifications

One row per transient message: pickup feedback, toasts, service goal complete, magnet start and end, new best.

| Type | Trigger | Position | Duration (ms) | In and out | Max at once | Priority | Queue behavior |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Clean Sweep complete | Service objectives | Toast zone | 2000 | Fade 150 / 300 | 1 | Medium | Extend the visible toast, do not stack |

Queue rules to state explicitly:

1. Which low-priority messages hold while an obstacle is close, and when they flush.
2. Merge rule. Same-type messages within 500ms merge into one with a combined value.
3. Critical bypass. A collision or last-life cue is never queued and never merged.

## Accessibility

Walk this list for the HUD and record each result.

- Keyboard and gamepad reach every interactive HUD element, such as pause.
- Text contrast and minimum sizes hold at booth viewing distance.
- No state relies on color alone. A last-life cue needs a shape or count change, not only red.
- Every pulsing or sliding HUD animation has a reduced-motion replacement. The game already reads `prefers-reduced-motion` and the Extra motion setting in `src/main.js`.
- Non-text indicators expose their value to screen readers through `aria-label` or `role="status"`.

If `docs/design/accessibility.md` does not exist yet, note it under open questions and use WCAG AA as the baseline.

## Tuning knobs and acceptance criteria

List every HUD value worth externalizing, such as toast duration or fade timing, with current value, range, and the effect of raising and lowering it.

Write at least five checkbox criteria a tester can verify without reading another doc. Cover:

- [ ] Every element sits inside the safe margins for phone portrait and the booth TV.
- [ ] Each context in the states table shows exactly the listed elements.
- [ ] HUD area while running stays under the budget at 390x844.
- [ ] Removing color from each element still communicates its state.
- [ ] Two notifications fired in the same frame follow the queue rules.

End the doc with an open questions table: question, owner, resolution.
