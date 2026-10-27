# Obstacle variety

Type: Addition
System: renderer obstacles (`src/game/obstacles.js`, `cinematic-world.js`); the runner model is untouched
Date: 2026-10-26

Prior specs touching these systems: `feel.md` (2026-10-26) set the clearance numbers this spec keeps (a box is cleared above 0.95 m, the barrier underside sits at 1.585 m, the near-miss rules). This spec agrees with it and changes none of them.

## Summary

Every obstacle was one of three meshes, so the run read the same at 2,000 m as at 200 m. This adds fourteen obstacles drawn from things that stand in apartment breezeways, courtyards and corridors, and ties them to the community they stand in. The sim still sees only `box`, `bar` and `cart`. Which mesh draws an obstacle is a renderer choice.

## Motivation

Nick: "I would love to have more variation in the kinds of obstacles." Then: "should we have obstacles that match the building type and always pair those together?" Runners keep a long run fresh by varying what an obstacle is while keeping what it asks of the player. The risk is a variant the player misreads, so the read rules come first.

## Current rule

- `src/game/model.js`, `update()`: a `box` is cleared when `y > 0.95`, a `bar` when sliding with `y < 0.2`, a `cart` never; the player must leave its lane. Near misses use the same types.
- `src/game/cinematic-world.js`, `makeItem(type)`: one baked prototype per type, pooled per type in `this.pools`.

Measured classic meshes, origin at ground centre:

| Class | Mesh | Width m | Top m | Centre underside | Draws | Triangles |
| --- | --- | --- | --- | --- | --- | --- |
| Jump (`box`) | Cardboard box | 1.45 | 1.09 | solid from 0 | 4 | 460 |
| Slide (`bar`) | Striped DUCK barrier | 2.28 | 2.63 | 1.585 m | 5 | 1,410 |
| Dodge (`cart`) | Sofa and mattress | 1.97 | 3.16 | solid from 0.23 m | 7 | 4,692 |

## New rule

### 1. Silhouette is the read

A stranger must name the class from the silhouette alone, from the chase camera at phone size and at top speed.

| Class | Band | Shape |
| --- | --- | --- |
| Jump | top 0.95 to 1.15 m, width 1.2 m or more | Knee to waist high and solid to the ground. |
| Slide | nothing within 0.7 m of the centre below 1.55 m; overhead cover across the centre below 2.3 m; top 2.7 m or less | Supports only at the sides. An open gap the width of the lane. |
| Dodge | top 1.95 m or more, width 1.2 m or more | Solid in the centre from 0.3 m to 1.7 m and taller than any jump. |

New dodges top out between 1.98 and 2.23 m instead of the sofa's 3.16 m. That is well above the 1.44 m jump apex plus the 1.09 m box, and no taller than the real thing. Every variant is at most 2.28 m wide, the classic barrier's width, so neighbouring lanes never overlap.

`tests/obstacles.test.js` checks these bands on the baked triangles of every new variant. Moving a hanging basket's vines to 1.45 m or raising the planter's hedge to 1.3 m fails it.

### 2. Shape-coded accent per class

Colour helps the read but never carries it. Each class carries one accent whose orientation is the code, so it survives greyscale and colour blindness:

- Jump: a pale cream band running across the top (tape, a lid, a capstone, a handle).
- Slide: a yellow band with dark hazard blocks overhead, from the classic DUCK barrier.
- Dodge: vertical orange-red straps or trim up the front. The classic sofa's mattress gains two straps.

### 3. Community pools

Each class has one shared core variant, the classic, that appears everywhere so the clearance read is learned once. About three picks in ten are the core (`CORE_SHARE = 0.3`); the rest come from the variants that fit the community the obstacle stands in.

| Class | Variant | Palm Terrace (garden) | Foundry Lofts (urban) | The Oasis (resort) | Parkline (interior) | Cedar & Glass (modern) |
| --- | --- | --- | --- | --- | --- | --- |
| Jump | `box` cardboard box (core) | yes | yes | yes | yes | yes |
| Jump | `parcels` delivery stack | | yes | | yes | yes |
| Jump | `planter` trough and hedge | yes | | yes | | |
| Jump | `hose` hose reel | yes | | | | |
| Jump | `cooler` stacked pool coolers | | | yes | | yes |
| Jump | `laundry` stacked laundry baskets | | yes | | yes | |
| Slide | `bar` DUCK barrier (core) | yes | yes | yes | yes | yes |
| Slide | `banner` banner on weighted posts | | yes | yes | yes | yes |
| Slide | `plank` painter's plank on stepladders | | yes | | yes | yes |
| Slide | `hangers` hanging baskets on a beam | yes | | | | |
| Slide | `umbrella` cantilever patio umbrella | yes | | yes | | |
| Dodge | `cart` strapped sofa and mattress (core) | yes | yes | yes | yes | yes |
| Dodge | `vending` snack and drink machines | | yes | yes | yes | |
| Dodge | `fridge` fridge on an appliance dolly | | yes | | yes | yes |
| Dodge | `armoire` wardrobe on a furniture dolly | yes | | | | yes |
| Dodge | `maintenance` maintenance cart and mop | | yes | | yes | |
| Dodge | `grill` propane grill, hood open, smoking | yes | | yes | | |

Hard exclusions: nothing outdoor (grills, hanging baskets, umbrellas, planters, hose reels, coolers) in the interior corridors. Every community has at least two of its own variants per class, so the no-repeat rule below always has a choice.

Rejected, and why:

- Suitcases and a hotel housekeeping cart: hotel things, not apartment things (Nick). The maintenance cart replaced the housekeeping cart.
- A wet-floor sign: its yellow is the slide accent and its A-frame is open underneath, so it reads as neither class.
- A pet gate, a dropped bike and a bike rack: see-through; at speed they read as nothing.
- Caution tape between stands: too thin at phone size.
- A dolly stacked with boxes: boxes mean "jump".
- A grill with its lid closed: 1.25 m, between the jump and dodge bands. The grill stands with its hood open and smoke rising to 2.2 m.

### 4. Budget

- Each variant at most 600 triangles after `bake()`.
- Only `mat()` colours, so `bake()` merges a variant into one draw per roughness class. No `textSign`, `glow` or `physical` materials: each of those is its own draw. New variants bake into one or two draws, against four, five and seven for the classics, so draws while running cannot rise.
- Every baked mesh casts and receives shadows like today.

### 5. Selection

`ObstacleDealer` in `src/game/obstacles.js` picks the pool key when the renderer first meets an item, the same way `pickup-looks.js` picks a can or a loose bag, and with the same hash:

1. The community is `routeTheme(item.routeDistance, startTheme)`: the one the obstacle stands in, which is also the strip the world draws under it. The lane ahead can cross a boundary, so the player's own community is the wrong input.
2. A `box` or `bar` in the same row as the previous one of its type takes the same variant, so a forced all-lane row is one obstacle across. Two carts in one row are two different variants.
3. Otherwise `seededRandom(hash(type, distance, lane))` draws the core with probability 0.3, else one of the community's own variants. The variant the previous row of that type used is excluded, so adjacent beats never repeat.

Items reach the renderer in route order and each pick depends only on the item and the last pick of its type, so a seed replays identically. The dealer resets with the world.

### 6. Placement

Every variant has its origin at ground centre and is pooled under its own key (`box` for the classic, `box:parcels` for a variant). Placement, hit shake, hitstop and the close-call toast are type-based and need no special cases.

`?debug=1&obstacle=parcels,plank,grill` forces those variants for their classes. `tools/obstacle-review.html` shows every variant side by side in the game's lighting, with draw and triangle counts; `?silhouette=1` draws flat black shapes on white.

## Affected systems

| System | Impact | Action |
| --- | --- | --- |
| Runner model, sequences | none | No change; the fairness run proves it |
| Renderer prototypes and pools | a prototype and pool per variant | `obstacles.js` builds them; `cinematic-world.js` pools by key |
| Shader warm-up | new material classes could compile on first sight | `warmUp` compiles every prototype |
| Draw calls, triangles | variants draw less than the classic of their class | `npm run measure` before and after |
| How to play copy | named boxes, barriers and furniture | Now "anything waist high", "anything striped overhead", "anything tall" |

## Acceptance criteria

- [x] `npm test` passes, including the 2,000 m autopilot fairness run on eight seeds, unchanged.
- [x] `tests/obstacles.test.js`: every new variant sits in its class band, under 600 triangles and at most three draws; the dealer replays a seed, keeps a forced row on one variant, never repeats a variant on adjacent beats, keeps every pick inside its community's pool or the core, and draws the core about three times in ten.
- [x] Screenshots at 1440×900 and 390×844 from the chase camera at speed, each variant in a community it belongs to.
- [x] The silhouette sheet sorts into three unmistakable groups.
- [x] `npm run measure` draws while running at or below main on both tiers; triangles flat or lower.
- [ ] Played on a phone with touch.
