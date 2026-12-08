# HUD design

Everything drawn over the world while the player steers. Menus, dialogs and the title card are out of scope. Written with the page redesign on 2026-10-26; revise it whenever anything is added over the running game.

## Philosophy

The lane ahead is the game. On a phone the thumb and the eye must never leave the lane for more than a glance, and on the booth TV a passer-by should read the score from across the aisle without reading anything else. Information that changes a lane decision in the next two seconds is shown. Information that explains the score afterwards belongs on the result card. Information the world can carry (what an obstacle is, which cans are marked, where the next community starts) stays in the world.

Visibility default: CONTEXTUAL.

**A HUD element earns its place when the player would make a worse lane decision in the next two seconds without it, or when it is the one number a spectator wants.** Cite this before adding anything.

## Information inventory

| Information | Always | Contextual | On demand | Hidden (world or audio) | Reasoning |
| --- | --- | --- | --- | --- | --- |
| Score | X | | | | The spectator's number. Six zero-padded pixel digits, stable width. |
| Lives | X | | | | A collision decision changes on the last life. |
| Cans collected | X | | | | The game's own currency; cheap to read beside the score. Loose bags (about one pickup in eighteen, never on a green-ringed line) count here too; the label and glyph stay about cans. |
| Multiplier | | X | | | Shown from ×2 up, beside the can count. At ×1 it is noise. |
| Magnet time left | | X | | | Exists only while the power runs. Bar plus a seconds digit. |
| Route progress to the next community | | X | | | A 3 px line along the top edge. Read when curious, invisible otherwise. |
| Current community name | | | | X | Toast on arrival ("Next stop: Foundry Lofts"); the architecture carries it after. |
| Clean Sweep progress | | | | X | Green rings mark the cans in the world. A toast reports the award. |
| Safe Service progress | | | | X | Toast on the award. Counting metres mid-run changes no decision. |
| Distance | | | X | | Result card. |
| Upcoming obstacle type | | | | X | Box, cart and bar silhouettes. |
| Personal best | | | X | | Title card and the records dialog. |
| Pause | X | | | | Reachable by thumb and by key. |

Removed in the redesign: the route card ("NEXT NEIGHBORHOOD", name, metres to go), the two objective cards, the persistent community label with its subtitle, the distance readout, and the on-screen arrow buttons (swipe replaces them). None changed a lane decision.

## Layout zones

The middle 40% of width and height is the lane ahead and holds nothing persistent. Only the countdown enters it.

| Zone | Position | Elements | Max | Notes |
| --- | --- | --- | --- | --- |
| Top edge | Full width, 3 px | Route line | 1 | Under the header on phones. |
| Top left | 16 px plus safe-area inset | Score, can count with multiplier, magnet bar | 3 | Stacked, left aligned. |
| Top right | 16 px plus safe-area inset | Lives, pause | 2 | Pause is a 44 px target. |
| Center | Middle 40% | Countdown | 1 | Nothing persistent. |
| Bottom center | 28 px plus safe-area inset | Toast | 1 | One at a time; a new toast replaces the old. |

Safe margins: phone portrait 16 px plus `env(safe-area-inset-*)` on every side, with `viewport-fit=cover` set in `index.html`; booth TV, test on the real TV for overscan before the convention; desktop, 16 px inside the rounded stage.

## Element specs

| Element | Zone | Always | Trigger | Source | Updates | Min size at 390 px | Non-colour alternative |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Score | Top left | Yes | | `model.totalScore` | Every HUD tick (90 ms) | 28 px pixel digits | Digits |
| Can count | Top left | Yes | | `model.bags` | On change | 20 px pixel digits, 18 px trash-can glyph with the leaf on its body, stroked like the other icons | Icon plus digits |
| Multiplier | Top left | No | `model.multiplier >= 2` | `model.multiplier` | On change | 20 px pixel | "×N" text |
| Magnet bar | Top left | No | `model.magnet > 0` | `model.magnet` | Every tick | 22 px tall, 120 px wide | Seconds digit on the bar |
| Lives | Top right | Yes | | `model.lives` | On collision | 18 px icons | Icon count; empty hearts are outlined; last life pulses and turns Grassy Yellow |
| Pause | Top right | Yes | | | | 44 px | Icon plus `aria-label` |
| Route line | Top edge | Yes | | `model.distance % 280` | Every tick | 3 px | Not needed; decorative progress |
| Toast | Bottom center | No | Events | `onEvent` | 2.2 s | 14 px text | Text |

All HUD text sits on the scene with a soft dark text shadow instead of panels, so the lane reads through it. Panels are reserved for the pause and result cards.

## States

| Context | Shown | Hidden |
| --- | --- | --- |
| Title (`ready`) | Nothing from the HUD | All |
| Countdown | Countdown digit, HUD at rest | |
| Running | Per the inventory | |
| Community arrival | Toast with the community name | |
| Paused | Pause card over a blurred, dimmed world | Toast |
| Game over | Result card over a blurred, dimmed world | HUD stays beneath, dimmed |
| Context lost | Interrupted card | All |

## Visual budget

| Budget | Limit | Now |
| --- | --- | --- |
| Simultaneous HUD elements | 6 | 5 at most (score, cans, multiplier or magnet, lives, pause) |
| Screen area covered while running | 12% | Under 6% at 390×844 by inspection of `play.jpg` |
| Center zone persistent coverage | 0% | 0% |
| Text contrast | 4.5:1 | White pixel digits with shadow over the brightest community; verify on the booth TV |
| Minimum size at 390 px | 40 px targets, 16 px text | Pause 44 px, smallest HUD text 20 px |

## Notifications

One toast at a time. A new message replaces the current one.

| Type | Trigger | Duration | Priority | Merge rule |
| --- | --- | --- | --- | --- |
| Service award | Clean Sweep or Safe Service | 2.2 s, holds off other toasts 2.4 s | High | Awards in one frame join with a separator |
| Multiplier step | Every 8 cans, up to ×5 | 2.2 s | Low | Dropped while a service toast holds |
| Magnet | Pickup | 2.2 s | Low | Dropped while a service toast holds |
| Next stop | Community change | 2.2 s | Low | Dropped while a service toast holds |
| Loose bag | First loose bag collected in a run: "No can? We take it." | 2.2 s | Low | Once per run. A multiplier step on the same pickup wins; if a service toast drops it, the next loose bag tries again |

A collision is never a toast. It is a red inset flash on the stage, a shake and a sound.

## Accessibility

- Pause is a button reachable by keyboard and by thumb. Escape and P also pause.
- Empty lives are outlined, not just dimmed; the last life pulses and changes colour, so the state survives without colour.
- Multiplier and magnet carry their value as text, not only as a bar.
- Reduced motion (system or the Extra motion setting) removes the pulse, the magnet blink and the card entrance; opacity transitions stay.
- Lives and status changes are announced through `#announcement` (`role="status"`).

## Acceptance

- [ ] At 390×844 every HUD element clears the safe-area insets with the notch simulated.
- [ ] Nothing persistent appears within the middle 40% of the stage while running.
- [ ] Each state above shows exactly the listed elements.
- [ ] With colour removed, lives, multiplier and magnet still read.
- [ ] A service award and a multiplier step in the same second show one toast.

## Open questions

| Question | Owner | Resolution |
| --- | --- | --- |
| Booth TV overscan: how much of the 16 px margin survives on the actual TV? | Nick, at the venue | |
| Should the score grow when a community is cleared, as a spectator cue? | Design | |
