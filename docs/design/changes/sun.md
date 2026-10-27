# Sun rig: the shadow in front of the valet

Type: Bug fix plus lighting change
System: renderer lights and shadow map (`src/game/sun.js`, `src/game/cinematic-world.js`)
Date: 2026-10-26

## Bug

Nick: "there is a large shadow that always just stays in front of the character and it moves with him."

The sun sat ahead-left of the run, so the continuous terrace on the left shaded the whole walkway. Outside the shadow camera's box nothing is shadowed, and the hand-sized box ended right at the player. Its near edge crossed the walkway at z +3.5 to +5.5 on the high tier, just behind the valet's feet (he stands at z = 2), and at z 0 to −2 on the phone tier, a metre or two in front of him. The ground below that edge was lit and the ground beyond it was in the terrace's shadow. The edge is fixed in world space and the camera is fixed relative to the player, so it reads as a shadow that follows him.

Root cause: the box was a guess, not derived from the ground the camera can see. Any box that stops short of the visible ground draws an edge somewhere.

## Change

The box is now fitted, not tuned. `fitSunShadow` in `src/game/sun.js` takes the sun direction and the stretch of ground each tier must shadow, and returns the smallest box that covers it, with casters up to 21 m tall. The shadow camera's up axis is the run direction, so the box's long sides run parallel to the walkway and scenery never scrolls in through a side edge. Each tier keeps its texel count, laid out to the box's aspect so texels stay square, with the long side capped at the GPU's texture limit.

| Parameter | Old | New |
| --- | --- | --- |
| Sun direction (toward the sun) | (−17, 24, −8): ahead-left, 52° up | (16, 26, 40): behind the camera over the right shoulder, 31° up, 22° right |
| Sun colour, intensity | #ffda9f, 3.7 | #ffd29a, 4.2 |
| Shadowed ground, high and auto | walkway z +4.5 to −32.5 (centre lane) | x −12 to 16, z −100 to 8 |
| Shadowed ground, low | walkway z −1 to −27 (centre lane) | x −10 to 10, z −48 to 8 |
| Shadow camera up | world up | −z, the run direction |
| Box, high and auto (half width, half height, far) | ±17, ±23, 85 | ±12.4, ±39.1, 137.4 |
| Box, low | ±12, ±16, 60 | ±9.0, ±21.7, 93.5 |
| Map, high | 4096 × 4096, 1.1 cm texels | 2309 × 7266 (16.8 M texels), 1.1 cm; 1302 × 4096 and 1.9 cm where the GPU caps textures at 4096 |
| Map, auto | 2048 × 2048 | 1154 × 3633 |
| Map, low | 1024 × 1024, 3.1 cm texels | 661 × 1587 (1.05 M texels), 2.7 cm |
| Hemisphere fill | 1.0 | 0.45 |
| Environment | 0.45 | 0.3 |
| Softbox | 3.5 | 0.6 |
| Rim light | (8, 10, 7), 1.2 | (−8, 2.5, −16), 1.5: low, ahead-left, across the valet from the sun |
| Sun disc | (−25, 24, −115), sinks at dusk | dropped |

Bias (−0.00015), normal bias (0.035), PCF radius (3) and the night and interior ramps are unchanged. The night ramp now scales the rig's sun and fill (×(1 − 0.62 night) and ×(1 − 0.3 night)), which gives the old numbers exactly for the ahead rig.

### Why the fill dropped

With the sun ahead, almost nothing the camera saw was in direct sun. The softbox, sky fill and environment carried the image, and the walkway sat in the terrace's shadow. With the sun behind, it lights the walkway, the facade and the valet's visible side. At the old fill levels, each of the hemisphere, environment, softbox, rim and sun lit the walkway about equally, so a shadow kept 93% of the lit brightness after tone mapping and the valet's shadow barely showed. Measured on a frozen frame, a walkway patch reads 0.82 lit and 0.76 with the sun off at the old levels, and 0.80 lit and 0.57 shadowed at the new ones.

### Scenery behind the camera

With the sun behind, scenery behind the camera shades the ground in front of it. An 11.2 m building throws its shadow 17.2 m forward (11.2 × 40 / 26). Strips used to be culled once their near edge passed z = 13 and recycled at z = 28, so in Foundry Lofts and Cedar & Glass a large shadow around the player vanished every 14 m. Measured on the foreground walkway as a strip crosses the line, mean brightness jumps from 0.52 to 0.61 (Foundry) and 0.56 to 0.67 (Cedar & Glass). Both thresholds now derive from the rig's shadow reach (`shadowReach` in `sun.js`). Strips stay drawn until their near edge passes z 25.2 and recycle at z 32.2. The ahead rig keeps 13 and 28. The pool's far edge moves from −133 to −128.8, still past the high tier's far cull at −112.

### Shadow casters

Section batches skip frustum culling, so the shadow pass used to draw every submitted strip, including strips past the tier's shadowed ground that cannot shade anything in the box. Instances now run nearest first, and `onBeforeShadow` trims each batch to the strips that can shade the tier's ground (near edge past z −48 on the phone tier, −100 on high, padded by the backward shadow shift for the ahead rig). The main pass still draws every strip. On the phone tier this more than pays for the strips kept behind the camera: triangles go from 1.69 M on main (dc4473e) to 1.60 M.

### Sun disc

Dropped for this rig. The sun is behind the camera, and a disc ahead would sit exactly where every shadow points. The ahead rig keeps it.

### The alternative

`SUN_RIGS.ahead` keeps the original light, colours, fill, rim and disc. Changing `export const SUN_RIG = SUN_RIGS.behind` to `SUN_RIGS.ahead` restores it, with a box fitted over the same ground, so the terrace shadow then runs continuously under the player instead of ending in front of him.

## Why behind

With the sun ahead the walkway sits in the terrace's shadow for the whole run and the valet reads as a silhouette against bright ground. With the sun behind the camera the walkway and the terrace facade are lit, the valet's own shadow falls ahead-left of him where the player can see it, and it is obviously his.

## Acceptance criteria

- [ ] No shadow edge anywhere near the player on desktop 1440×900 high or phone 390×844 low.
- [ ] The valet's shadow is visible, attached to his feet, and falls ahead-left: title screen, running, jump, slide, magnet pickup, lane change.
- [ ] No acne on the walkway and no peter-panning at the valet's feet or under bags.
- [ ] No shadows popping in as scenery scrolls into the box (far edge in fog), and none vanishing as strips behind the camera are culled or recycled.
- [ ] Night ramp and the interior theme still read; the scene stays warm.
- [ ] `tests/sun.test.js`: every tier's box contains its ground, the valet's shadow, and tall casters behind him.
- [ ] `npm run measure` before and after on desktop and `--phone`, in the PR.
