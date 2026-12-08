# Polish program

Started 2026-10-26. One game, two presentations: a phone build people take home from the convention, and a booth build on a TV driven by a machine Ally brings. The phone is the hard target and sets every budget (see `CLAUDE.md`).

Each step is one branch, stacked on the previous one, and ends in a check that proves it on the real surface. Status: `todo`, `in progress`, `done <sha>`.

| # | Branch | What it delivers | Proof | Status |
| --- | --- | --- | --- | --- |
| 1 | `driver` | `npm run measure` and the budgets | Baseline numbers in `CLAUDE.md` | done 182adb5 |
| 2 | `studio-skills` | Curated game-studio skills adapted to this repo | Skills load, `npm test` green | done 779a06f |
| 3 | `phone-measure` | An autopilot that plays the game by reading the route, and `?measure=1`, which autoplays 30 s on any device and shows copyable numbers | Numbers from a real phone pasted into this doc | done 758442a |
| 4 | `asset-diet` | First load under 3 MB (valet textures, HDRI, normal maps, lazy communities) | `npm run measure` transfer KB | done 4d458fc (8,286 KB to 1,858 KB) |
| 5 | `render-budget` | Phone tier under 150 draws and 1.5 M triangles with no post stack, designed to look intentional, not cheap | `npm run measure` draws and triangles, screenshots | done (scene 216 to 79 draws, 2.8 M to 1.3 M triangles, desktop p95 25.3 to 8.9 ms) |
| 6 | `feel` | Snappier jump, lane lean and camera lag, hitstop, landing dip, near-miss bonus, baseball slide clip, speed ramp review | Frame-step recordings, `tools/audit-character.mjs` | todo |
| 7 | `difficulty` | Rows that force a jump or a slide with no escape lane, more patterns, tuned ramp | Sequence tests, autopilot survives, playtest | todo |
| 8 | `page-hud` | Page redesign (one title, Geist Pixel display face, no eyebrow labels) and HUD cut to score, hearts, route line | Screenshots at phone and desktop widths, `hud-design` doc | done |
| 9 | `portrait-touch` | Portrait camera and swipe input | Phone screenshots and playtest | todo |
| 10 | `booth` | Kiosk route: attract loop, gamepad, initials leaderboard, QR to the phone URL, idle reset | Soak test on the booth machine | todo |
| 11 | `audio` | Sound pass on real devices | Playtest | todo |
| 12 | review | Codex reviews of the whole program | Review notes addressed | todo |
| 13 | `deploy` | arcade.allywaste.com behind basic auth, Workers Builds with PR previews | Live site answers 401 then 200; preview comment on a PR | done |

## Phone numbers

None yet. Open `/breezeway-rush/?measure=1` on the phone, wait for the card, tap Copy, paste here with the device name.
