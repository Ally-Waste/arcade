# Route Rush

Drive the valet cart, grab bins off doorsteps, dump them at the compactor. Demo is a 60-second run; Endless runs until the clock wins. Everyone plays the same map each day, with an all-time top 10 per mode. Arrow keys or WASD steer and Space brakes; on a phone, swipe to turn and hold to brake.

The whole game is `index.html`, served at `/route-rush/`. The simulation in its `<script id="sim">` is deterministic (fixed 60 Hz, seeded maps and spawns), so the leaderboard can trust it.

## Leaderboard

`worker/route-rush.js` serves `/api/route-rush/*` from the arcade's Worker:

- `POST start` signs a token for one run and hands the page that run's seed.
- `POST submit` replays the recorded inputs with the same rules and stores the score the inputs earned, never the score the page claims. Each token scores once, runs faster than real time are refused, and submits are rate-limited per IP (a salted hash, never the address).
- `GET top` returns the top 10 for a mode.

`scripts/extract-sim.mjs` copies the sim out of `index.html` into `sim.js` on every build and test run, so the page stays the one source of the rules.

Scores live in the arcade's shared leaderboard database (`LEADERBOARD_DB`), in the `route_rush_` tables from `migrations/0002_route_rush_leaderboard.sql`. Runs are signed with the `ROUTE_RUSH_TOKEN_SECRET` Worker secret. Without the database or the secret (previews, or before setup) the API answers 503 and the game keeps each device's own bests.

Changing any setting in the `CFG` block at the top of `index.html` changes the rules fingerprint: tabs still on the old rules are refused a ranked score until they reload, and each device's bests start over. The leaderboard keeps its scores.

## Local

`npm run dev` serves the game without the leaderboard. For the full stack, put `ROUTE_RUSH_TOKEN_SECRET=<any string>` in `.dev.vars` and run `npm run dev:worker`.

`?autopilot=1` plays unranked runs on its own; the gallery preview is recorded with `node tools/capture-preview.mjs route-rush --start canvas --query autopilot=1`. `?seed=<word>` plays an unranked practice map, and `?debug=1` exposes the game state to the console.
