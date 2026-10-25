# Review and verification

Reviewed October 25, 2026.

## Automated checks

15 tests cover reproducible seeded generation, 20,000 traversable obstacle rows, lane bounds, jump/slide/furniture collision rules, recovery time and game over, pause, magnet collection and expiry, scoring, clean resets and the introductory pickup trail, ten minutes of bounded simulation, and all community route boundaries from every starting community.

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
