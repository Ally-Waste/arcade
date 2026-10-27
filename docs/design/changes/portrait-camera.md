# Portrait camera: under the ceiling

Type: Tuning
System: renderer camera, portrait branch only
Date: 2026-10-26

Prior specs touching these constants: `feel.md` (lag, roll, dip, punch), unchanged here. The portrait branch itself came from PR #11, "Frame portrait phones for the road, not the sky", which raised the phone camera to 4.8 m so all three lanes and the road ahead filled a tall screen.

## Problem

At 4.8 m the phone camera sits at the height of the interior community's pendant fixtures (underside 4.85 m) and 0.4 m under its dropped ceiling band. In a hallway the nearest fixture fills the top of the frame and the player looks out from inside the ceiling. The desktop camera at 3.3 m reads the same hallway as a hallway.

## Change

| Parameter | File | Old | New | Reason |
| --- | --- | --- | --- | --- |
| Portrait camera height | `cinematic-world.js` | 4.8 | 3.7 | 1.15 m under the fixtures; the ceiling recedes overhead |
| Portrait camera z | `cinematic-world.js` | 11.0 | 10.4 | Keeps the valet the same size on screen from the lower height |
| Portrait look-at y (at z −15) | `cinematic-world.js` | −0.9 | −0.8 | Holds the horizon near 40% from the top, road over sky |
| Portrait base FOV | `cinematic-world.js` | 80° | 78° | Slightly less fisheye at the lower height; still 83° at the speed cap |
| Landscape camera | `cinematic-world.js` | 3.3, 9.7, look 1.65, 53° | unchanged | |
| Lag, roll, dip, punch, shake | `cinematic-world.js` | `feel.md` values | unchanged | The 0.07 m dip and 2° roll read the same at 3.7 m |
| Title framing (`titleScale`, `titleForward`) | `character.js` | 1.32, 0.6 | unchanged | Lockup, squirrel and Play still stack without overlap |

## Clearance rule

The portrait camera's highest excursion stays at least 0.6 m under the lowest geometry above the camera's column (|x| ≤ 0.65 m, the camera's lane follow plus shake).

- Highest excursion: base height plus shake, 3.7 + 0.2 × 0.3 = 3.76 m. The landing dip only lowers it (to 3.63 m).
- Lowest overhead geometry, found by casting rays straight up through every community's scenery from z −80 to 12: interior fixture underside 4.85 m; lofts utility cable 5.64 m; garden, resort and modern have nothing overhead within 20 m.
- Clearance: 4.85 − 3.76 = 1.09 m in the interior. The rule caps the portrait base height at 4.19 m.
- Obstacles: the tallest, the bar's lamp tops, reach about 2.55 m, 1.1 m under the dip-low camera as they pass beneath it.

## Framing numbers

Screen fractions from the top of a 390×788 stage, at the 25 m/s cap. Computed from the camera constants; the frames below confirm them.

| Measure | Old (4.8 m) | New (3.7 m) | Landscape (3.3 m) |
| --- | --- | --- | --- |
| Horizon | 0.40 | 0.41 | 0.46 |
| Valet feet | 0.65 | 0.64 | 0.82 |
| Valet ears | 0.55 | 0.51 | 0.59 |
| Floor 1.1 s ahead (27.5 m) | 0.45 | 0.46 | 0.52 |
| 1 m box 1.1 s ahead, height on the stage | 12 px | 12 px | 20 px |
| Outer lane edge at the valet, from the left edge | 0.12 | 0.07 | off screen |
| Nearest floor in the valet's own lane visible over the ears | 6.4 m ahead | 9.9 m ahead | 11.8 m ahead |

The last row is the cost of a lower camera: the valet's head hides the next 10 m of the lane it is in, about 0.4 s at the cap, the same as the desktop view. Obstacles stand above the floor, so they show over the head sooner than that.

## Acceptance criteria

- [ ] Portrait 390×844, low tier: in the interior the walls, floor and ceiling recede to one vanishing point, and every fixture is overhead, shrinking toward the far end, never at the lens.
- [ ] All three lanes and both lane edges stay inside the frame with the valet in either outer lane and mid lane change.
- [ ] A box 1.1 s ahead at 25 m/s is visible above the valet's head.
- [ ] Ears and tail stay inside the frame in a jump, a slide and on landing.
- [ ] The title screen keeps the lockup on top, Play at the bottom, and the squirrel between them in every community.
- [ ] Landscape frames match the old camera.
- [ ] `npm test` and `npm run build` pass; `npm run measure -- --phone` draws and triangles stay within noise of the previous build.
