# Breezeway Rush

Phone-first. The booth build at the convention runs on a machine we bring; the phone is the hard target and sets every budget.

## Budgets

Measured with `npm run measure` (desktop) and `npm run measure -- --phone`, on the production build.

| Metric | Budget |
| --- | --- |
| First load to Play enabled | under 3 MB transferred |
| Frame time, phone profile | p95 under 16.7 ms |
| Draw calls while running | under 150 |
| Triangles per frame | under 1.5 M |

A PR that touches rendering, assets, or the sim posts before and after numbers from `npm run measure` in its description. The numbers describe the machine that ran them. The `--phone` profile runs on this Mac's GPU, so it proves layout and pixel count only. Phone frame times need a real phone.

Baseline at the start of the polish program (2026-10-26, Mac, Chrome, production build): 8.3 MB first load, 615 draw calls, 8.1 M triangles per frame, p95 17.4 ms at 1440×900@2x.

After the render-budget branch (same machine): 1.9 MB first load; desktop tier 270 draws, 3.2 M triangles, p95 8.9 ms; phone tier at 390×844 153 draws, 1.9 M triangles. The triangle budget is not yet met on the phone tier because the shadow pass redraws the scenery; the next cut waits for a real phone number.

First real phone (2026-10-26, Nick's iPhone, iOS 18.7 Safari, 402×714@3x, arcade.allywaste.com `?measure=1`): the phone tier runs at 60 fps, p50 17 ms, p95 17 ms, p99 18 ms (vsync-bound), 135 draws, 1.59 M triangles, 556 ms load from cache. The same phone stuck on the desktop tier by a stale setting ran 46 fps, p95 45 ms, p99 47 ms, 243 draws, 3.4 M triangles. The 1.5 M triangle budget was a proxy set before any phone reading. The phone tier holds 60 fps at 1.59 M on this device, so the next triangle cut is optional until a slower phone says otherwise.

## Tiers

`quality` in settings. `high` is the booth and desktop tier: composer with GTAO, bloom and title-screen bokeh, a 4096²-texel shadow map. `auto` is the same stack with a 2048²-texel shadow map at 1.5× DPR. `low` is the phone tier: direct render with hardware multisampling, a 1024²-texel PCF shadow map over a shorter range, no rect-area softbox, nearer fog and culling. Coarse-pointer touch devices with a small screen start on `low`. Settings save only what the player picked in the game (`src/game/settings.js`); every other setting follows the device on each load, so a changed default reaches everyone who never overrode it. Anything drawn with a custom shader must include the tone-mapping and colour-space output chunks so it matches across tiers. The sun's shadow box is fitted from the ground each tier must shadow (`SHADOW_TIERS` in `src/game/sun.js`); change that ground, never the box by hand, or a shadow edge appears in view.

## Working here

- `npm test` runs the sim and route tests. `npm run build` must pass before a PR.
- Measure after any rendering change. A green build is not proof.
- The site root is the gallery; the game is at `/breezeway-rush/`. The gallery must never load three.js or game code. Add a game with one entry in `src/games.js`, `node tools/capture-preview.mjs <slug>` and `node tools/link-images.mjs`.
- Keep the page simple. No eyebrow labels, no explanatory text that the game can show by playing.
