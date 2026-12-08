# Grand Trash Auto

An asymmetric party game for the Ally Waste arcade. An Ally bulk crew works three properties in three minutes: a garden-style community, a luxury mid-rise and an urban high-rise. The driver steers the truck and trailer on the big screen by holding up both hands and turning an invisible wheel in front of the webcam. The crew plays from their phones. The team score goes on the leaderboard.

## Run it

From the arcade's root:

```sh
npm install
npm run dev:worker              # the whole arcade with its worker and a local database, at http://127.0.0.1:8787
npm run dev:grand-trash-auto    # or the game alone with hot reload, at http://localhost:5180/grand-trash-auto/
```

The big screen is `/grand-trash-auto/` and phones join at `/grand-trash-auto/play/?room=ABCD`. The lobby shows a QR code and a four-letter room code. Rooms and the leaderboard need the worker: `dev:grand-trash-auto` passes them on to `dev:worker` when it is running, and without it the big screen plays with the CPU in every seat and keeps its leaderboard in the browser. The dev server is open on the Wi-Fi and its QR code uses this machine's Wi-Fi address, so phones on the same network can join it.

`npm test` runs the game's rule tests with the arcade's; `npm run build` builds it into `dist/grand-trash-auto/`. The camera needs HTTPS (or localhost).

The jukebox's songs are licensed and not in the repository: see `public/music/README.txt` to add them. Without them the game plays silently.

## The crew

| Seat | Device | Job |
| --- | --- | --- |
| Driver | Big screen + webcam | Turn the invisible wheel to steer. Hug a kerb so the loader can reach; keep the whole rig, trailer included, clear of parked cars, vans, taxis, cones, scooters and residents crossing the road. Streets are two-way with three lanes each side and steering is free: turn where you like, U-turn if you must. The blue line is only the GPS suggestion and reroutes when you ignore it. |
| Dispatcher | Phone | Take on the GPS: tap a property's streets in the order the truck should make them. The route is measured in blocks against par, the best order the GPS can find, and scored in stars when it is locked in. Slot in the Transfer Station (dump) or the Equipment Yard (drop the trailer and take a 14, 20 or 30-yard one) before the trailer overfills, avoid closures and chase ★ return pickups. |
| Loader | Phone | Tap GRAB left or right as bulk items, trash outs and cardboard pass, and on dumpsters (level) and compactors (pull for the hauler). Leave red-flagged hazards. |
| Customer Service | Phone | Answer residents and property managers before they give up. "We'll come back" replies add a ★ return pickup to the dispatcher's options. |

The world is one street grid that stays put: the three properties side by side, each two streets wide with cross streets, a Transfer Station and an Equipment Yard, joined by arterial roads with stoplights. Streets keep what is on them, so a missed pickup is still there next time round the block. The route is a goal (a street, a stop, or the next property) and the GPS works out the next turn from wherever the truck is: miss a left and it routes you round the block, at the cost of 50 points and the time it takes. The big screen and the dispatcher's phone both show the map; the dispatcher taps streets on it in order, with Dump and Swap buttons for the Transfer Station and the Equipment Yard, and Undo to take the last stop back. The opening run and each drive to the next property are planning rounds for that property: the route is scored when the dispatcher taps Go, or when the truck gets there.

The shift runs from 3 AM, through sunrise and the working day, to stars after sunset, and the truck speeds up as it goes. When it is time for the next property the GPS takes over and leads the crew across two short links, each ending at a stoplight that may be green, yellow or red.

Each pickup takes trailer room in cubic yards (a couch is 3, a trash out 2, cardboard 1); leveling and compactor pulls take none. A bigger trailer holds more but is slower and longer, so it clips more. With three players, dispatch and customer service are one seat, the Coordinator, with fewer customers and two replies each; a fourth player splits them. Empty seats go to the CPU, and a corner QR code during the shift lets anyone take one.

## Scoring

| Event | Points |
| --- | --- |
| Cardboard / trash out / bulk item / dumpster leveled or compactor pulled | 50 / 60 / 70 / 80, +10 per pickup in a row (up to +100) |
| Return pickup ★ | 300 |
| Dump at the Transfer Station / drop at the Equipment Yard | 100 + 15 per yard / 40 + 10 per yard |
| Red-flag item skipped / grabbed | +25 / −150 |
| Hit, by truck or trailer: a resident / vehicle / in the lane | −300 / −150 / −75 |
| Route locked in: matches the GPS par ★★★ / up to 2 blocks over ★★ / longer, or the trailer overfills ★ | 50 / 30 / 15 per stop with something to collect |
| Wrong turn (off route) | −50 |
| Complaint: best / ok / bad reply | 150 / 50 / −50 |
| Complaint expired | −100 |
| End of shift | +10 per point of customer happiness (0–100) |

## Big-screen keys

| Key | Action |
| --- | --- |
| Enter | Start shift / next crew |
| ← → or A D | Steer (overrides the camera while held) |
| P or Esc | Pause |
| C | Recentre the wheel (also done automatically at GO) |
| M | Mute |
| 1 2 3, Q E | Dispatch and arm from the keyboard when those seats are empty (rehearsal) |

## How it fits together

- `src/game/sim.js`: the rules, the street grid and the GPS. Pure and seeded; the big screen steps it at 60 Hz. `src/game/match.js` runs a VS shift's two crews in one town. Tested in `tests/`.
- `src/shared/minimap.js`: the map drawn on the big screen and the dispatcher's phone.
- `src/host/`: the big screen. `world.js` draws the three.js scene from the sim, `pose.js` turns MediaPipe wrist landmarks into a steering-wheel angle (in a worker, `pose-worker.js`, with the arcade's pose model in `/body/`), `main.js` runs rounds, the HUD, the room connection and the leaderboards.
- `src/phone/`: the crew controller, one page for every seat.
- `server.js`: the game's part of the arcade's worker. A `Room` Durable Object per big screen relays between the screen and its phones over hibernatable WebSockets and assigns seats; it also serves presenter mode (`/grand-trash-auto/pres`) and the songs with Range.
- `leaderboard.config.js`: the `friendly` and `vs` boards on the arcade's shared leaderboard. Crews sign a score with three initials on the results screen; in VS each team a person played in signs its own.
- `docs/game-modes.md`: Friendly and VS, seats and the room's messages.

The screen is authoritative and sends phones a compact view 30 times a second; phones send taps back. Phones that reload take their seat back. The game is built on three.js 0.186, which the arcade installs as `three-junk` (the game's Vite config points `three` at it).

## Third-party art

The car is the Khronos "Car Concept" sample model (CC BY 4.0); building, asphalt and paving textures are from ambientCG and the reflection sky is from Poly Haven (both CC0). Sources and licences are listed in `public/assets/LICENSES.md`. Most pickup items are scanned furniture and prop models from Poly Haven (CC0). The buildings, pickup, wheels, trailers and trees are modelled by the Blender scripts in `tools/blender/` (`blender -b -P tools/blender/build_vehicles.py` from this folder, likewise `build_buildings.py` and `build_trees.py`), which write to `public/assets/models/built/`. The residents are MakeHuman people with a walk cycle, made by `tools/blender/build_people.py` (needs the MPFB Blender extension and the CC0 MakeHuman asset pack unzipped to `assets-src/makehuman/pack`). A few items (mattresses, large appliances) are still built in code.

`tools/bake-tiles.py` bakes the title screen's tiles from the plain shots in `assets-src/tiles/` (`python3 tools/bake-tiles.py`). `node tools/drive-lab.mjs` drives many shifts with nine driver habits and prints a table; `node tools/replay.mjs traces/<name>.json` reads a shift saved from the big screen (press T during a shift with `?lab`) as a timeline. Run both from this folder.
