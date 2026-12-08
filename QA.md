# Review and verification

Reviewed October 25, 2026.

## Automated checks

25 tests cover reproducible seeded generation, 20,000 traversable obstacle rows, lane bounds, jump/slide/furniture collision rules, recovery time and game over, pause, magnet collection and expiry, scoring, clean resets and the introductory pickup trail, ten minutes of bounded simulation, and all community route boundaries from every starting community.

The production build is also checked. Vite reports a large Three.js vendor chunk; this is an advisory, and the build succeeds. Assets and fonts are self-hosted.

## Browser review

Tested in the desktop in-app Chromium browser:

- All five community previews and their generated thumbnails.
- Keyboard lane changes, jumping, sliding, pause/resume, restart, and return to the arcade.
- A complete run through the first community transition, collisions, game over, personal records, and copying a score.
- Graphics, sound, and motion settings.
- Expanding the game to fill the browser viewport and returning to the page.
- Desktop and narrow layouts, including 1280 × 800 and 390 × 844 viewports. No horizontal page overflow in those checks.
- No console errors in the reviewed build.

The review led to substantive changes: more expressive character proportions and animation, richer community geometry, HDR lighting and contact shadows, clearer obstacle silhouettes, a rewarding introductory pickup trail, preview thumbnails rendered from the actual scenes, removal of scenery that blocked the playing view, and a reliable in-page expanded view.

## Performance and limits

The cinematic setting generally measured around 50–60 frames per second in this desktop browser, depending on viewport size and scene. This is an observation of this machine, not a promise for other hardware. Debug counters include every postprocessing pass. Geometry, active items, and particles are bounded; repeated architecture is batched or instanced.

Physical phones, Safari, Firefox, and other GPUs have not been tested. The responsive layout check does not establish mobile performance. Balanced and Performance presets offer lighter rendering. The intended default remains high-quality desktop play.

The visual direction draws on animated films, but this is a real-time stylized browser game, not a film renderer. Camera/body controls, verified shared scores, a Durable Object backend, and the custom Ally domain are future work. Current records stay on the player's device.

## Second art and animation pass

Replaced rigid actor primitives with a skinned Blender asset and four blended clips; added blink morphs and woven cloth normals. Replaced bag spheres with three modeled plastic-bag variants. Foliage now uses individual shaped leaves, stems, petals, and soil.

New automated checks cover compressed asset contracts, skin/animation/morph retention, packed bag materials, moving collection targets, finite reduced-motion paths, and pickup identity/score-once behavior. The original gameplay tests still pass.

The second browser review uses an explicit slow-motion/frame-step interface. It found and corrected the slide's floor penetration and excess height, incorrect limb bend directions, a weak magnetic-field contrast, and an overbright magnet light. Measured Blender held-pose bounds after correction: idle minimum 0.009 m; run sampled minimum 0.012 m; slide minimum 0.029 m and maximum 1.463 m. These pose measurements complement gameplay collision tests.

The upgraded scenes measured approximately 50–60 fps on this desktop browser after loading. This remains a local measurement. A frame-stepped recording demonstrates the actual browser collection paths; it is not a performance benchmark.

Effect lifecycle tests also exercise 50 repeated magnet waves, the flight-cap overflow case, reset during flight, single release of each pooled mesh, and field fade after expiry.

Production-browser smoke check: all compressed models loaded without console warnings/errors; the field-guide practice entry worked; collection continued through a lane change and jump; the practice completed with 24 bags / 1,390 points while the personal record remained zero; returning to the title cleared the magnetic field and active pickups. The game canvas retained keyboard focus after closing the field guide.

## Snow v4 safety-uniform pass

Adapted the actual Blender Studio Snow v4 source (archive contains v4.2), with a yellow reflective vest, official rear logo, gloves, long trousers, dark closed shoes, and a medium warm skin tone. The character is credited in the footer's keyboard-accessible Game credits dialog and in the runtime asset.

Self-review corrected jagged vest edges, polygon-stepped reflective bands, a stretched and intermittently occluded logo, mismatched face/forearm color, wrist texture artifacts, and a forearm rotation axis that made the running arms look stiff. The final logo is part of the vest texture and shares its deformation. Reflective bands have a dedicated roughness/metalness mask.

Final compressed GLB: 5,244,652 bytes, 35,813 vertices and 24 meshes. All 24 tests pass; production build succeeds. An independent Three.js audit samples deformed skin vertices over all four clips. Idle minimum y=0.012 m; run minimum y=0.009 m with contact height up to 0.038 m; jump minimum y=0.054 m before gameplay adds jump height; slide y=0.015 to 1.385 m, below the 1.585 m obstacle clearance. All sampled vertices are finite.

Reviewed the final compressed model in the local production build: outdoor and interior lighting, keyboard lane change/jump, frame-stepped jump/slide, magnetic pickups following the animated glove, and rear logo stability in motion. No console errors or warnings were observed. The desktop game measured about 53–55 fps in the reviewed gameplay frames; this remains a machine-specific observation.

Color textures use lossless WebP; normal maps retain their original format. Meshopt intentionally leaves repeating texture coordinates unquantized. The character preserves Snow's authored sculpt and painted facial detail, but uses a simplified game rig; this pass does not include the film rig's full live facial controls, cloth simulation or hair dynamics.

## Relaxed trousers, cap and forward stride

Reworked the trousers around a continuous straight-leg garment envelope. The first widening pass retained too much thigh/calf anatomy; review led to smoothing those bulges and easing the inward knee fold while retaining seams, fine wrinkles and the cuff break. Replaced the braided hair/topknot with short fitted hair under a black six-panel cap, curved visor and green trim. Face, skin tone and safety uniform remain consistent with the approved Snow adaptation.

Corrected the run's recovery-knee timing, which had extended the leg during forward recovery and bent it during the backward ground sweep. The independent shipped-GLB audit now measures both ankle trajectories over 96 intervals. The old asset fails: backward/forward near-ground travel was 0.471/0.843 m per foot. The corrected clip passes at 0.764/0.364 m. This verifies contact direction, not exact world-speed foot locking. Cadence is now approximately 2.9–3.8 steps per second as gameplay speed increases.

Final compressed model: 5,252,276 bytes, 39,187 vertices, 35 meshes. Run sampled minimum y=0.012 m, maximum contact height 0.037 m; held Slide y=0.015–1.393 m. All 25 tests and the production build pass. Reviewed the final compressed model from the front and side, including frame-stepped running; reviewed the production game with keyboard lane change, jump and slide. No browser warnings or errors were observed. Saved an actual browser stride recording and a front wardrobe screenshot. These checks were on desktop Chromium; other platforms were not newly tested.


## Open vistas and trouser-rise refinement

Reviewed the new courtyard, coastal pool/beach and woodland views in desktop Chromium, including the route recycling from woodland into courtyard and onward into enclosed corridors. The building remains on one side, guarded landscape on the other; enclosed settings remain in the route with staggered opposing doors. Six scenery variants were checked for finite geometry and bounds outside x=±4m and within the 14 m segment depth. Architecture and scenery reuse the same nine route slots. Resident geometry count remained 427 through the reviewed route; the new scenery does not grow with distance.

Self-review replaced overly faceted trees and thin palm fronds with fuller shaped foliage, removed repetitive pool endcaps, and spaced courtyard fountains/pergolas with quieter garden stretches. The debug review panel was raised so it no longer covers the expanded-view exit control, and run rehearsal now crosses community boundaries without saving practice scores.

The revised trousers were reviewed from front/back in the runtime viewer and during running. The fly/seat have more fabric ease and a slightly lower crotch saddle; no visible tears or exposed skin were seen during the reviewed poses. The actual compressed skin retains its previously measured floor, slide and gait-direction bounds. All 25 tests pass and the production build succeeds. A fresh production browser load reports no warnings or errors; transient development reloads during unfinished foliage edits are excluded from this final-build result. Other browsers and physical devices were not newly tested.


## Landscape depth and apartment volume follow-up

Replaced shallow apartment slabs with twelve-metre-deep volumes, garden pitched roofs, roof edges and side-wall windows. Garden and modern entrances now sit inside actual wall openings. Courtyard views include substantial apartment wings beyond the planting; forest views include rolling terrain and distant canopy layers. All three open landscapes extend to 180 metres, backed by continuous world ground. Eleven route sections cover the far fog boundary; wholly hidden strips are excluded from rendering.

Geometry audit: all six vista variants contain finite vertices and exact z boundaries at ±7 metres; adjacent terrain boundary heights match. Courtyard roof slopes face upward. All five main architectural kits have finite geometry and building extents of at least 15.95 metres from the lane centre.

Reviewed courtyard and woodland ground continuity, recessed entries, coastal views, and community transitions in the browser. Production preview loaded with no console errors or warnings. Expanded Cinematic scenes remained GPU intensive: observed roughly 35–40 fps with the development view active, and 24–29 fps while both development and production views were rendering. These observations are not a device benchmark or a 60 fps guarantee. A dedicated performance pass remains useful.

## Authored sequence follow-up

Replaced independent random rows with seven authored patterns. The first three introduce lane changes, jumps, and slides; later patterns mix those skills. Seeded mirroring and a shuffle rotation vary the route without immediate repeats. Every pattern has a recovery stretch, every third recovery offers a magnet, and every jump/slide obstacle has an adjacent open escape lane.

All 28 tests pass. New checks cover 60 deterministic seeds over 60 phrases each, unlock order, anti-repeat behavior, lane validity, pickup/hazard separation, minimum time between encounters, recovery gaps, streaming without duplicate events, and bounded pending queues. Fixed-step gameplay simulations clear 24 stitched patterns across four seeds using both the intended jump/slide route and escape lanes, with no invincibility or collisions, through the speed cap. Existing character, collection effect, scoring, pause, and long-run bounds tests remain passing.

Production build passed. Reviewed the new field-guide copy, first sequence, bag-trail readability, keyboard steering, collision/game-over behavior, and unsaved sequence rehearsal in the browser. Production preview had no console errors or warnings. Automated clearance checks do not replace broader human playtesting of difficulty and feel.


## Service objectives and compact pools

Added marked Clean Sweep stretches (+250) and collision-free community objectives (+500), live progress, success/missed-goal states, completion audio/announcements, and an end-of-run bonus breakdown. Goal completions take toast priority over community announcements. Green floor rings identify the bags that count; recovery pickups remain unmarked.

All 37 tests pass. Objective tests cover exact-once awards, missed targets, duplicate/foreign pickups, magnet collection, boundary attribution, grace-period contacts, pause/restart, and bounded tracker memory. Full gameplay simulations also verify safety bonuses across community transitions and at least 20 completed stretches on the recommended route through 24 patterns.

Browser review confirmed the opening 6/6 Clean Sweep adds 250 points, readable active/complete/missed goal displays, and clear dry deck breaks between finite pools. Pool geometry has an 8.2 m water extent, four-sided coping, finite vertices, and no strip-boundary overflow. The beach/ocean remains continuous.

Final production preview: no console errors or warnings. A completed 248 m run showed 23 bags, one Clean Sweep, zero Safe Communities, and the included +250 service bonus in a readable shift summary. Production build and whitespace checks passed. Review was on desktop Chromium; other devices were not newly tested.

## Website simplification

Applied the intent of Jakub's “Less is more, more or less”: the landing page now contains the Ally Arcade identity, “Good, clean fun.”, the game, a compact starting-community picker, and a minimal footer. Removed eyebrow labels, decorative badges/stars, repeated slogans, marketing cards, future-game teaser, duplicate record panel, and their unused styles. Records remain accessible from the start screen; instructions and scoring details use an on-demand dialog/disclosure. Pause, results, settings and credits copy is also simplified.

All 37 existing tests pass. Reviewed desktop and a 390-pixel-wide embedded browser viewport, community selection, records, and the instruction disclosure. No physical mobile device test was performed. Gameplay assets and mechanics are unchanged.

Production review confirmed game start, pause/resume and results; no console warnings or errors. Review caught and corrected a result-card height issue in short game windows, with compact spacing and scroll overflow for constrained heights.

## Stationary title, smile and speed-dependent gait

Removed idle route scrolling: the start-screen apartment geometry stays fixed while the valet idles. Raised the original Snow facial-rig mouth corners for a friendly smile, preserving the Blink target and existing face/skin treatment. Added a separate faster Run clip with greater stride, knee recovery, arm swing and forward lean. The existing grounded stride becomes Jog; shared-phase playback blends Jog to Run across speeds 13–18, with cadence increasing through the game speed cap.

The shipped compressed asset is 5,330,344 bytes. Independent geometry checks cover five clips, both grounded foot directions, intermediate gait blends, the actual character mixer at speeds 11/15.5/23, and jump/slide interruptions. Intermediate and runtime gait samples remain above the floor. Slide remains below the 1.585 m clearance. These checks establish direction/clearance, not exact world-speed foot locking. Compression uses the CLI's ESM instances and preserves repeating texture coordinates; an incorrect intermediate compression was caught by the skin audit and replaced before publication.

All 37 tests and the production build pass. Browser review compared the title scene at two times (fixed building landmarks), inspected the compressed smiling face close-up, and stepped through fast-run flight/contact poses. The review viewer exercises both speed presets and the in-game rehearsal exercises acceleration. No extra page elements were added.

## Earlier difficulty ramp

Shortened the three introductory phrases, brought forward mixed-pattern unlocks and two-lane hazard rows, reduced mature encounter/recovery gaps, and accelerated to the same speed cap sooner. Deterministic planning measures mixed skills at 25.9 seconds versus about 47 previously; top speed arrives at about 44 seconds versus 118. Recovery pickups were repositioned to preserve separation from the following bag trail.

All 38 tests pass, including a new elapsed-time pacing contract, 60 seeded rotations, streaming bounds, and real fixed-step playthroughs of 24 phrases across four seeds. Both recommended routes and escape-lane routes remain collision-free without invincibility; service objectives remain achievable.
