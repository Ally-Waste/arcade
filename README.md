# Ally Arcade — Breezeway Rush

A complete browser game and the first entry in an Ally Waste marketing arcade. A squirrel valet in an Ally safety vest, original animated-film-inspired environments, the Ally Waste brand palette, Geist and Geist Pixel, keyboard on desktop and swipe on phones.

## Run locally

Requires Node 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Vite prints the local URL: the root is the arcade's gallery, Breezeway Rush is at `/breezeway-rush/` and Scrappy's Quest at `/scrappys-quest/`. `npm run build` creates the portable static site in `dist/`. `npm run preview` serves that production build. `npm test` runs the gameplay and route tests, then Scrappy's Quest's tests. Scrappy's Quest has its own [README](scrappys-quest/README.md), and so does [Route Rush](games/route-rush/README.md), which `npm run dev:route-rush` serves on its own.

## The arcade

The root page is a gallery of the arcade's games (`index.html`, `src/home.js`, `src/home.css`), and each game is its own page at `/<slug>/`. `src/games.js` lists the games, each with its `author`, credited on its card: the build renders one card per entry and builds each `<slug>/index.html`, so the gallery ships no game code. A card shows `public/previews/<slug>.webp` and plays `<slug>.av1.mp4`, or `<slug>.h264.mp4` where AV1 doesn't decode, on hover or keyboard focus, and on touch screens while it is in view. Reduced motion and Save-Data keep the still.

To add a game: give it a folder with its `index.html`, add one entry to `GAMES`, and run `node tools/capture-preview.mjs <slug>`, which records the game playing itself in Chrome and writes all three files (`--start`, `--query` and `--warmup` adapt it to a game that starts differently). Then run `node tools/link-images.mjs`, which draws the link-preview images from the cards' posters: `public/og.jpg`, every game under the arcade's mark, and `public/og/<slug>.jpg` for each game. The build writes each page's Open Graph and Twitter tags to match (`src/link-meta.js`, applied by `tools/link-meta.mjs` after every game's build), so a link to the arcade or to any game shows its own picture in Messages, Slack and the like.

Games share one leaderboard database. To give your game a leaderboard, follow [packages/leaderboard/README.md](packages/leaderboard/README.md): a small config file in your game's folder, one line in `worker/games.js`, and `@arcade/leaderboard/client` in your code.

The root used to be Breezeway Rush, so `worker/index.js` redirects any request to `/` that carries a query, such as the booth's `/?input=body`, to `/breezeway-rush/` with the same query.

## Play

| Action           | Keys                |
| ---------------- | ------------------- |
| Change lanes     | Left / Right, A / D |
| Jump             | Up, W, Space        |
| Slide            | Down, S             |
| Pause / resume   | Esc, P              |
| Start from title | Enter or Play       |
| Phone            | Swipe left, right, up, down |
| Body (camera)    | Choose **Play with your body** on the title: raise both hands to start, step left or right, jump, crouch to slide |

Collect the Ally Waste trash cans residents set out for 25 points each (now and then a loose bag, which valets take too and which counts the same), build a multiplier every eight pickups without a collision, and collect the magnet for nine seconds of collection across all lanes. Jump anything waist high, slide under anything striped overhead, and change lanes around anything tall. Three collisions end the shift. A hit gives a brief recovery window and resets the multiplier. Distance and successful obstacle clearances also score points.

The route visits a new community every 280 metres, starting at Palm Terrace, then Foundry Lofts, The Oasis, Parkline Residences and Cedar & Glass.

These are fictional game environments, not named Ally customers.

## Rendering and gameplay

The default **Cinematic** setting uses Three.js WebGL 2, physically based materials, a floating-point multipass renderer, multisample antialiasing, HDR image-based lighting, GTAO contact shadows, bloom, 4096px directional shadows, and preview-only depth of field. Balanced and Performance settings are available, but high-end visuals set the default. Scene architecture is material-batched and instanced, and scenery, obstacles, and particles have bounded lifetimes. Apartments have 12-metre-deep volumes with finished end elevations; the garden and modern entries have recessed portals. Courtyard and woodland ground, and coastal water, extend 180 metres laterally. An eleven-section coverage pool extends beyond the fog, with fully hidden strips omitted from rendering.

The simulation runs at 120 fixed steps per second independently of rendering. The model, controller, renderer, and audio are separate:

- `src/game/model.js`: game state, sequence streaming, collision rules, score, effects.
- `src/game/sequences.js`: seven authored obstacle patterns, seeded mirroring and shuffle rotation, learning order, speed-aware spacing, and recovery stretches.
- `src/game/service-objectives.js`: marked-stretch collection, collision-free community tracking, bonus awards, and reset rules.
- `src/game/input.js`: semantic actions, currently keyboard plus touch-button input.
- `src/game/route.js`: community sequence and route boundaries.
- `src/game/cinematic-world.js`: renderer, scene lifecycle, effects, lighting, and object pools.
- `src/game/obstacles.js`: the obstacle variants per clearance class and the seeded pick that ties them to each community.
- `src/game/communities.js`: five distinct architectural kits.
- `src/game/community-vistas.js`: courtyard, coast, and woodland scenery, each with two planting/furniture variants.
- `src/game/world-kit.js`: shared geometry, material, texture, and batching helpers.
- `src/game/character.js`: glTF character loader, authored clip blending, blink morphs, and movement responses.
- `src/game/audio.js`: synthesized effects and a light original arcade beat.
- `src/main.js`: accessible HTML interface, state transitions, settings, and local records.

Use `/breezeway-rush/?debug=1` to inspect FPS, draw calls, submitted triangles across all rendering passes, resident geometry count, active items, and game state. These counters measure the complete composer frame, not just its final fullscreen pass. They are absent from normal play.

## Designed route sequences

Runs begin with a steering pattern, followed by jump and slide rhythms. Later runs mix seven authored patterns, mirrored left/right, without immediate repeats. Each pattern returns to the centre lane and ends in a clear recovery stretch. Cans mark the intended line before and after obstacles; jump and slide challenges always have an adjacent open escape lane. Every third recovery offers a magnet and a fan of pickups.

Obstacle spacing scales with speed to preserve at least 1.3 seconds between beats. Recovery gaps preserve at least 3.6 seconds between the last obstacle and the next pattern. Generation uses absolute route distance with a bounded 90-metre streaming window, so frame rate does not alter the route. The debug panel includes a seeded Sequence rehearsal; practice runs do not save records.

## Service objectives

Clean Sweep awards 250 points for collecting every green-ringed can in a marked stretch. The opening six cans form the first objective; each authored sequence then provides another. Unmarked recovery pickups are bonus opportunities outside that goal, and magnet pickups count toward marked targets. Missing a can ends that stretch’s eligibility and the next stretch starts fresh.

Safe Service awards 500 points at each completed 280-metre community if there were no collisions. Contacts during damage protection still invalidate it. Collision checks use the actual encounter distance so boundaries are attributed correctly. Progress pauses with the game, restart resets all goals, and the end-of-run summary shows both completion counts and the bonus already included in the score. These remain browser-local gameplay objectives; no backend is required.

The resort’s 8.2-metre pools have coping on all four sides and occur roughly every 56 metres, separated by dry planted seating decks. The beach and ocean remain continuous.

## Future camera controls

`InputController.dispatch(action, source)` is the integration seam. Supported actions are `left`, `right`, `jump`, `slide`, and `pause`. A future pose adapter should calibrate the player’s center, smooth measurements, use confidence thresholds and hysteresis, and emit discrete actions. Run inference away from the render loop and pause on lost tracking. The current game does not access a camera.

## Cloudflare roadmap

The current game needs no server. `wrangler.jsonc` describes a static-assets Worker serving `dist/`; it contains no account ID, credentials, custom-domain route, or Durable Object binding. It has not been deployed to the Ally Cloudflare account or connected to `arcade.allywaste.com`.

When a shared backend becomes useful, add a Worker API and a SQLite-backed Durable Object for a named challenge or competition room. Use server-issued run seeds, versioned rules, action logs and score verification before accepting competitive scores. A browser’s local record is not a trusted public leaderboard result. Keep rendering and input responsiveness in the browser; use Durable Objects for coordination and durable shared state.

Personal records currently live only in `localStorage`, capped at ten. Audio, graphics, and motion preferences also stay local. There are no accounts, analytics, cookies, purchases, or fabricated global leaderboard entries.

## Research, assets, and review

See [RESEARCH.md](RESEARCH.md) for primary-source research and design decisions. See [QA.md](QA.md) for verification results and limits. See [ART_PIPELINE.md](ART_PIPELINE.md) for the Blender assets, compressed glTF pipeline, animation review controls, and next quality gates. The field guide now includes a magnet practice shift whose scores are not saved.

The default player is a squirrel valet built from a script with no third-party mesh: `tools/build_squirrel.py`, rebuilt by `node tools/build-squirrel.mjs` (see `docs/design/changes/squirrel-feasibility.md`). The human valet, adapted from Blender Studio’s Snow v4 under CC BY 4.0, is the other choice under Character in Settings and loads in the character study with `?model=valet`. The game fetches `public/assets/models/valet.glb` only when a player picks it. A new pick loads behind the current character and takes over on the title screen or at the next countdown, never during a run. See `public/SNOW-LICENSE.txt`. Architecture, props, UI icons, and effects were authored for this game. Ally’s logo was copied from the provided website checkout. Geist fonts use SIL OFL 1.1. The HDRI and material maps are CC0 Poly Haven assets already used in that checkout. License notices are included in `public/`.

### Character pace and title preview

The title scene is stationary; blinking is animated. Jog and Run share a cycle duration and footfall phase, blending continuously as route speed rises from 13 to 18. Faster running uses a longer stride, more arm drive and a forward lean. Jump and slide retain their own transitions. `tools/character-review.html` provides a face close-up, both gait presets and a speed slider for review; `?model=valet` loads the human valet. The values the world reads per character (title scale, foot shadow height) live in `CHARACTERS` in `src/game/character.js`. `tools/audit-character.mjs` checks the compressed skin and actual runtime mixer; `npm test` runs it on both characters.

`tools/asset-compression.config.mjs` is loaded by the pinned glTF Transform CLI to preserve unquantized repeating UVs while compressing the character. `ALLY_SKIP_REVIEW_RENDERS=1` skips only the optional Blender still renders when rebuilding.

### Difficulty curve and feel

Route speed rises from 12 to 25 m/s over 520 m (about 30 seconds). The first three phrases teach steering, jumping and sliding in three beats each; mixed patterns begin around 22 seconds. After the lessons, action beats become forced rows with the obstacle in every lane: every other one at first, two of three past 700 m. Mature phrases allow 1.08 s between beats at 300 m tightening to 0.88 s by 1,100 m, and 2.1 s of recovery tightening to 1.5 s, with a 42 m floor so pickups never crowd the next trail.

The jump launches at 9.3 m/s with gravity 30 rising and 42 falling: a 1.44 m apex and 0.57 s in the air. A tight clearance (leaving the obstacle's lane under 0.3 s before it passes, clearing a box below 1.2 m, or a bar with under 0.25 s of slide left) is a close call worth 25 points. A hit freezes the sim for 70 ms with a camera punch. The slide is a baseball slide: both legs forward along the floor, torso leaning back. `docs/design/changes/feel.md` records the numbers.

### Obstacles

The sim knows three obstacles: a box to jump, a bar to slide under, a cart to steer around. Each draws as one of five or six variants. A shared core of the cardboard box, the DUCK barrier and the strapped sofa appears in every community, about three picks in ten; the rest belong to the community they stand in, such as grills, planters and patio umbrellas in the garden courtyards, parcels, laundry, vending machines and maintenance carts in the interior corridors. Shape carries the class: jump-overs are knee to waist high and solid, slide-unders have an open gap below 1.55 m and a yellow hazard band overhead, dodges are over 1.95 m and carry vertical orange straps. `tests/obstacles.test.js` checks every variant's band and budget, and `tools/obstacle-review.html` (`?silhouette=1` for shapes only) shows them side by side. `?debug=1&obstacle=grill,plank` forces variants for review. `docs/design/changes/obstacles.md` is the spec.
