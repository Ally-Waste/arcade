# Route Rush

Drive the valet cart, grab bins off doorsteps, dump them at the compactor. Demo is a 60-second run; Endless runs until the clock wins. Everyone plays the same map each day. Arrow keys or WASD steer and Space brakes; on a phone, swipe to turn and hold to brake.

The whole game is `index.html`, a classic script served at `/route-rush/` by its own Vite pass (`vite.config.js`, run by `npm run build`; `npm run dev:route-rush` serves it alone). The simulation in its `<script id="sim">` is deterministic (fixed 60 Hz, seeded maps and spawns); `tests/sim.test.js` runs it straight out of the page.

## Leaderboard

Route Rush uses the arcade's shared leaderboard (`packages/leaderboard`): a Demo board and an Endless board, highest score first, with the bins dumped and the level reached beside each. `leaderboard.config.js` says what a valid score is; `leaderboard.js` is a small module that hands the shared client to the page as `window.routeRushLeaderboard`. When the shared board can't be reached, the client keeps one in the browser and sends those scores up later.

Changing any setting in the `CFG` block at the top of `index.html` starts each device's personal bests over. The shared boards keep their scores.

## Handy query strings

`?autopilot=1` plays unranked runs on its own; the gallery preview is recorded with `node tools/capture-preview.mjs route-rush --start canvas --query autopilot=1`. `?seed=<word>` plays an unranked practice map, and `?debug=1` exposes the game state to the console.
