# Squirrel valet feasibility

Status: exploration on the `squirrel` branch. Nothing here changes what players get. The valet stays the shipped character.

## Answer

A squirrel valet is feasible. A from-scratch scripted build reached a playable prototype in one session. It meets the existing character contract: the game's bone names, the five clips, a Blink morph, ground at y=0, forward -Z, a run gait that passes the audit, and a baseball slide under the 1.585 m bar. It weighs 330 KB, a third of the valet. It is not ship quality yet. Shoulder deformation, leg shape and tail shading need an artist pass. The biggest design finding came from the gameplay camera: a classic upright tail hides the vest completely from behind.

## See it

Run `npm run dev` in this worktree and open `/tools/character-review.html?model=squirrel`. Without `?model` the page loads the valet as before. The Idle, Jog, Run, Jump and Slide buttons drive the real runtime (`src/game/character.js`), and the new Game camera button reproduces the chase camera from `src/game/cinematic-world.js` (position `(x, 3.3, 9.7)` looking at `(x, 1.65, -15)` with the player at `PLAYER_Z = 2`).

| View | Image |
| --- | --- |
| Idle, front | ![idle](squirrel/idle-front.webp) |
| Idle, three-quarter front | ![idle three-quarter](squirrel/idle-threequarter.webp) |
| Face, front | ![face front](squirrel/face-front.webp) |
| Face, three-quarter | ![face three-quarter](squirrel/face-threequarter.webp) |
| Face, side | ![face side](squirrel/face-side.webp) |
| Run, front | ![run front](squirrel/run-front.webp) |
| Run, side | ![run side](squirrel/run-side.webp) |
| Run, back | ![run back](squirrel/run-back.webp) |
| Vest back logo, close | ![vest back](squirrel/vest-back.webp) |
| Feet, low front and side | ![feet](squirrel/feet.webp) |
| Pass 4 feet, low front and side (before) | ![pass 4 feet](squirrel/pass4-feet.webp) |
| Hand: palm and back at the wave's peak, Idle, Run | ![hand](squirrel/hand.webp) |
| Pass 4 hand, same views (before) | ![pass 4 hand](squirrel/pass4-hand.webp) |
| Wave peak on the title screen: desktop before and after, portrait before and after | ![wave hand](squirrel/wave-hand.webp) |
| Jump, side | ![jump](squirrel/jump-side.webp) |
| Slide, side | ![slide side](squirrel/slide-side.webp) |
| Slide, front | ![slide front](squirrel/slide-front.webp) |
| Run, game camera | ![game](squirrel/run-game.webp) |
| Run, game camera, cropped to the character | ![game detail](squirrel/run-game-detail.webp) |
| Run, game camera, three phases | ![game phases](squirrel/run-game-phases.webp) |
| Wave, title-screen clip | ![wave](squirrel/wave.webp) |
| Eyes ahead, turned 25° each way, pitched 15° each way, and blinking | ![eye look](squirrel/eyes-look.webp) |
| Eyes turned toward the camera, front and three-quarter | ![eyes to camera](squirrel/eyes-camera.webp) |
| Pass 3, idle, three-quarter (before) | ![pass 3 idle](squirrel/pass3-idle-threequarter.webp) |
| Pass 3, run, game camera, cropped (before) | ![pass 3 game detail](squirrel/pass3-run-game-detail.webp) |
| Pass 2, run, front (before) | ![pass 2 run front](squirrel/pass2-run-front.webp) |
| Pass 2, run, game camera (before) | ![pass 2 game](squirrel/pass2-run-game.webp) |
| Pass 1, run, front (before) | ![pass 1 run front](squirrel/pass1-run-front.webp) |
| Pass 1, run, game camera, tail streaming (before) | ![pass 1 game](squirrel/pass1-run-game.webp) |
| Pass 1, run, game camera, tail upright (rejected) | ![tail up](squirrel/run-game-tail-up.webp) |
| Valet, game camera, for scale | ![valet](squirrel/valet-run-game.webp) |
| Valet, front, on the review page's new lights | ![valet front](squirrel/valet-front.webp) |

The images were captured headless in Chrome from the review page by a Playwright script outside the repo. They are 600 px reductions of the originals. The images without a pass label show pass 4, described in section 8, under the game's own lights. Section 7 describes pass 3, section 6 pass 2, and sections 1 to 5 pass 1. The pass 1 to 3 images were lit by the review page's old, harder rig. The wave and eye images come from a scratch page outside the repo that plays a named clip and turns the eye bones, because the runtime does not play Wave or move the eyes yet.

## 1. Source

A survey of public sources found no model that is at once commercially licensed, rigged with game clips, near 1 MB and in the clean animated-film style. Polygon counts and licences below are as stated on each page. Quality is judged from the preview images.

| Candidate | Licence | Polys | Rig / clips | Fur | Judgement |
| --- | --- | --- | --- | --- | --- |
| [Belka](https://sketchfab.com/3d-models/belka-cd9f019b432240eaab3a1090bc5bf635) (Sketchfab) | CC BY | 111k faces | 1 animation, rig unconfirmed | sculpted, toon shaded | Best look found. Ten times over budget, wears a flower crown, and the uploader's account dates from 2025, so the licence label is unproven. |
| [Rinky, Big Buck Bunny](https://studio.blender.org/characters/5d40627f3af7a2c809f7aab3/v1/) (Blender Studio) | CC BY 4.0 | not stated | film rig, no clips | particle hair | The most trustworthy licence and real film quality. All the fur is particle hair, so it needs retopology, baked colour and new clips. Download requires a login. |
| [Squirrel RIG](https://sketchfab.com/3d-models/squirrel-rig-29d2da2bd8e148ffb54c9f4f0d2d0910) (Sketchfab) | CC BY | 145k faces | rig, 2 animations | sculpted tufts | Good cartoon look, but it wears a tracksuit and is far over budget. |
| [Squirrel Warrior](https://sketchfab.com/3d-models/squirrel-warrior-36610f4292d04029a6528f4aaef41d0a) (Sketchfab) | labelled CC BY | 7.4k faces | rig, 8 animations | texture only | In budget, but the description says it comes from a commercial idle game. Treat the licence as unsafe. |
| [Lowpoly Squirrel](https://poly.pizza/m/dQdmcEiCXU3) (Poly Pizza) | CC BY 3.0 | 792 tris | none (inspected, no skin) | flat faceted | A static statue on a base. Wrong look. |
| [Undead Squirrel](https://opengameart.org/content/undead-squirrel-animated) (OpenGameArt) | CC0 | not stated | rigged, animated | texture only | The only rigged CC0 squirrel found. Semi-realistic and partly a zombie. Wrong tone. |

Quaternius and Kenney have no squirrel (searched quaternius.com and kenney.nl). Skippy Squirrel, Squirrel Girl, Sandy Cheeks and Chip uploads were excluded as branded IP even where they carry CC labels. CC BY-NC uploads were excluded as non-commercial.

A scripted build is the better path. `tools/build_squirrel.py` builds the squirrel from primitives in 4 seconds of Blender time, with no third-party mesh and so no licence question. It mirrors `tools/build_snow.py`: the same world-axis `rot()` and `offset()` helpers, the same per-frame floor measurement, the same NLA export settings and the same Meshopt step (`tools/build-squirrel.mjs` runs `ally-meshopt` with `tools/asset-compression.config.mjs`). The approach:

- The body is one metaball field (belly, chest, neck, head, cheeks, muzzle, haunches, limbs) converted to a mesh and voxel remeshed. The fused volume needs no seams between head and body.
- Every metaball element names the bone it follows. Skin weights are each element's share of the field at a vertex, so they come straight from the shape description with no weight painting.
- Eyes, eyelids, nose and buck teeth are placed by ray casts against the body, so they stay seated when the proportions change.
- The vest is cast outward from the torso alone, then cut for arm holes and a V neck, with reflective tape as face materials and a bound edge built the way `build_snow.py` builds the valet's.

## 2. Fur

The prototype ships three cheap cues and no hair system.

1. **Silhouette.** It does most of the work at 250 px. The tail is one lofted volume whose radius carries helical clumps that lean toward the tip, giving a feathered, stepped outline from every angle. Ear tips carry five-spike tufts, and a cream chest ruff spills out of the vest's V neck. These are opaque triangles, so they cost no overdraw or alpha sorting.
2. **Vertex colour.** It gives rust fur, a darker back, a cream belly, muzzle and eye rings, dark paws, and frosted tuft tips on the tail. That needs no texture, and the whole body stays one mesh and one draw. One mesh matters because `mergeByMaterial` in `src/game/character.js` keeps only position, normal, uv and skin attributes and would drop `COLOR_0` if two meshes shared the fur material.
3. **Sheen.** Principled Sheen exports as `KHR_materials_sheen` (confirmed by `gltf-transform inspect public/assets/models/squirrel.glb`). Three.js renders it as a velvet lobe at grazing angles, which is the cheap rim-fuzz term.

Alpha-tested tail cards were considered and not built. They add overdraw and alpha-to-coverage cost on the phone tier, and they break up when seen edge-on from the chase camera. A fur normal map would not resolve at 250 px.

Sheen moves the fur to `MeshPhysicalMaterial`, which costs more per pixel than the valet's standard material. That is an inferred cost on roughly 250×250 px and is not measured on a phone. If it shows up in phone frame time, the fallback is a Fresnel rim added to `MeshStandardMaterial` with `onBeforeCompile`, keeping the tone-mapping and colour-space chunks per `CLAUDE.md`.

The tail still reads as shingled from close up in the side view. At the gameplay camera it reads as fluffy. An artist would soften the clumps and vary their colour more.

## 3. Scale and animation

The brief assumed a character of roughly 1.7 m. The shipped valet measures 2.46 game units tall (`node tools/audit-character.mjs`, Idle maxY 2.459), because `build_snow.py` scales Snow by `2.5/1.858`. The squirrel is authored at 1.5 m to the crown and scaled by 1.45 (`ALLY_SQUIRREL_SCALE`), so the ear tips reach 2.36 units at idle and 2.44 while running. It occupies about the same screen height as the valet at the chase camera (compare the two game-camera images). Collision rules are untouched because they test the player's state, not the mesh: a box clears when `y > 0.95` and a bar clears when sliding with `y < 0.2` (`src/game/model.js`).

**Bipedal, not quadruped.** A biped keeps the 17-bone contract, the runtime's additive spine recoil and right-hand reach, the `hand_R` collection point and the `foot_L`/`foot_R` dust points in `character.js`. It also keeps the vest legible as a vest. A quadruped would need new collection and foot logic, would hide the vest's front, and would leave the game's two-legged slide and jump reading oddly. The squirrel identity comes from the ears, the eyes and the tail.

**The tail is the design problem.** In the rejected variant, the tail curled upright behind the back and covered the vest completely from the chase camera (`run-game-tail-up.webp`). The built Jog and Run clips stream the tail out low behind, as real squirrels carry it at speed. The vest, its tape and the ears then read over it (`run-game.webp`). Idle keeps the upright curl for the title and the character study. The Ally logo on the valet's vest back would sit under the tail in idle. It belongs on the chest or the tail side of the vest instead, which this prototype does not attempt.

**Bones.** The skeleton has the game's 17 bones with their exact names (root, hips, spine, neck, head, upper_arm, forearm, hand, thigh, shin and foot on both sides), plus tail_1 to tail_4 parented to hips. `character.js` looks bones up by name, so the extra four need no runtime change. `ART_PIPELINE.md` would need to describe the contract as "17 named bones plus optional extras".

**Clips.** Idle (90 frames) holds the paws at the chest, breathes and sways the tail. Jog and Run (24 frames each, same phase, as the audit requires) lean forward and swing the arms, the tail trailing in a lagged wave. Jump tucks the legs and lifts the arms, with the tail curled. Slide is a feet-first baseball slide. The torso lies back, the lead leg goes out straight with its toes up, the trail leg folds under, one paw rises for balance, and the tail streams along the ground. The slide is grounded on the body, not the tail, so the seat meets the floor.

**Audit.** `node tools/audit-character.mjs public/assets/models/squirrel.glb` exits 0:

| Check | Squirrel | Limit |
| --- | --- | --- |
| Slide max height (clip / runtime after interruption) | 1.525 / 1.524 | under 1.585 |
| Lowest vertex, all clips | 0.011 or higher | above -0.08 |
| Run gait, backward ground travel per foot (forward travel) | 0.596 (0.220) | at least 0.2 and twice forward |
| Jog gait, backward ground travel per foot (forward travel) | 0.495 (0.084) | same |
| Jog/run blends, worst min / max contact | 0.004 / 0.076 | above -0.04 / under 0.10 |
| Runtime gaits at 11, 15.5, 23, worst max contact | 0.095 | under 0.10 |

The slide clears the bar by 6 cm and the fastest runtime gait leaves 5 mm of contact margin. Both are thinner than the valet's margins, so any change to proportions has to rerun the audit.

## 4. Prototype

| | Squirrel | Valet |
| --- | --- | --- |
| File | 330 KB (`public/assets/models/squirrel.glb`) | 1,018 KB |
| Meshes after load, which are draw calls | 9 | 35 in the file, 15 after merging |
| Vertices | 21,848 | 39,187 |
| Fur triangles | 34,852 | |
| Textures | none | WebP diffuse and normal maps |

Sources: the audit report for bytes, meshes and vertices, `gltf-transform inspect` for triangles. The first load would drop by about 690 KB if the squirrel replaced the valet.

To rebuild, run `node tools/build-squirrel.mjs`. It needs Blender (as `build-assets.mjs` does) and writes `tools/.cache/squirrel-built.glb`, then `public/assets/models/squirrel.glb`.

Changes outside the new files are small. `createCharacter` in `src/game/character.js` takes an optional URL that defaults to the valet. The review page reads `?model=` and gains the Game camera button. The valet's build scripts and assets are untouched, and `npm test` passes (41 of 41).

Known defects, seen in the screenshots:

- **Shoulders.** Skin stretches into a fan between the vest and the forearm when an arm rises (`jump-side.webp`). Field-share weights cannot give a shoulder a clean hinge. This needs a deliberate shoulder loop and painted weights.
- **Legs.** They read as long and tubular from the front. A squirrel wants bigger haunches and a shorter shin. Changing that reopens the gait and slide margins above.
- **Vest.** It is a plain cast shell with no logo, and its edge follows a voxel grid.
- **Faces.** The face has no mouth. The eyelids' Blink morph works through the existing runtime, but the eye rings and lids are flat colour.

## 5. Recommendation

The squirrel is feasible, and I would build it from a script, not source it. No candidate combined a safe licence, a game rig and the budget. Belka has the right look but is ten times too heavy and its licence is unverified. Rinky has a trustworthy licence but particle fur and no clips. The scripted prototype already passes the existing contract and audit at a third of the valet's weight with one fur draw. My path is to keep `build_squirrel.py` as the skeleton and contract, and to have an artist sculpt the body and tail in Blender against that rig. The script would then carry the clips, the vest and export as it does for Snow. I estimate 2 days to bring the scripted model to ship quality (shoulders, legs, vest logo, tail shading, a phone frame-time check) or 5 to 8 days with an artist-sculpted body and hand-tuned clips. Both are guesses. The risks are these. On the phone, the sheen material is unmeasured. Animation quality is limited by procedural clips, which read as competent rather than charming. The vest fights the tail for the back of the character, and the tail must stream low in play or the brand disappears. The slide clears the bar by only 6 cm, so proportion changes keep reopening the audit. Licence risk is nil for the scripted path. To decide, Nick should open `/tools/character-review.html?model=squirrel`, compare the Game camera view against the valet at the same view, and judge the run and slide in motion with Slow motion on.

## 6. Pass 2

Nick reviewed pass 1 and asked for four things. The squirrel should look more like a character an animated-film studio would build. The arms should not be joined to the body by a web of skin. The tail should be smaller, so the vest reads from behind. The proportions should match Chip and Dale, using a reference render he supplied. Everything below lives in `tools/build_squirrel.py`. The export contract, the bone names and the clip names did not change.

**Proportions.** The head is now about a third of the standing height and wider than the chest. It sits straight on the torso with no visible neck. The torso is an egg, narrow at the shoulders and widest at the belly. The thighs are short round haunches set wide, and the feet have three toes with small dark claws. The head carries a brow ridge, round cheeks that overhang the chest, and a short muzzle. All face features are placed relative to one head height constant (`HZ`), so the eyes, nose, smile and teeth stay seated when the head moves. The eyes grew slightly with the head (radius 0.052 to 0.058). The face gained a smile, a thin dark tube cast onto the muzzle. The cream colour is now one bib from chin to crotch, and the muzzle mask is an ellipse, not a box. The ears are taller (0.17 to 0.20) and end in nine thin dark tufts.

**Arms.** Pass 1 put the arms in the same metaball field as the torso, so the implicit surface bridged them along their whole length. Each arm is now its own metaball shell, remeshed on its own and appended to the fur mesh, so the fur is still one draw. A shell has a shoulder ball on the joint that sinks into the chest under the vest, a tapering upper arm, an elbow ball, a forearm that swells below the elbow and tapers to the wrist, and a paw with four finger balls. The rest pose bends the elbow slightly. Skin weights come from that arm's elements only. The shoulder ball turns about its own centre, so raising an arm no longer stretches skin into a fan (compare `jump-side.webp` with pass 1). The front views show clear space between arm and body. Idle now lets the arms hang relaxed instead of holding the paws at the chest.

**Tail.** Peak radius fell from 0.215 to 0.14 authoring units, 65% of pass 1. The rest line rises in an S behind and to the squirrel's left, reaching above the head and curling out at the tip. The loft uses a parallel-transport frame, so the rings do not skew where the path bends sideways. The surface carries nine soft helical locks (`sin` raised to 1.6) with a small lean toward the tip, in place of eleven shingled spikes (raised to 2.5). Run and Jog swing the base further left (tail_1 yaw -0.34) and bob it gently. In the game camera both vest straps and the whole vest back show beside the tail (`run-game-detail.webp`). In pass 1 the tail covered the lower half of the vest (`pass1-run-game.webp`). This held at three sampled Run phases and in Jog. Idle swings the tail left by a smaller amount, so the left armhole sits behind the tail in the back view.

**Vest.** It is cast on the new egg torso with the same method. It runs from 0.50 to 0.915 authoring units, and the belly bib shows below it. The band heights, arm holes and V neck are named constants scaled to the new torso.

**Colour.** The fur, back and tail colours moved slightly toward the reference's chestnut (`#b4501b` to `#a8461a` for the base). Sheen dropped from 0.6 to 0.3, because the review lighting washed the fur to peach at grazing angles. The vest colours are unchanged.

| | Pass 1 | Pass 2 |
| --- | --- | --- |
| File | 330 KB | 371 KB (379,800 bytes) |
| Draw calls | 9 | 9 |
| Fur triangles | 34,852 | 46,416 |
| Slide max height (clip / runtime) | 1.525 / 1.524 | 1.449 / 1.448, limit 1.585 |
| Run gait, backward ground travel per foot (forward) | 0.596 (0.220) | 0.435 (0.095) |
| Runtime gaits, worst max contact | 0.095 | 0.084, limit 0.10 |
| Lowest vertex, all clips | 0.011 | -0.022 (Slide), limit -0.08 |

`node tools/audit-character.mjs public/assets/models/squirrel.glb` exits 0. The shorter legs cut the run's ground travel, which still clears the 0.2 minimum. The slide margin grew from 6 cm to 14 cm. The fur gained about 11,500 triangles, mostly from the finer voxel size on the arms (0.0085) that the fingers need. That is inferred, not profiled.

What the scripted approach does not reach:

- **Fur.** The tail reads as soft locks, not individual hair. Long soft fur like the reference's needs a groom or alpha cards, which section 2 rejected for phone cost.
- **Eyes.** The reference has brown irises in white sclera. The prototype keeps the glossy black eyes Nick liked. Changing them is a choice for Nick.
- **Profile.** In side views the eyeballs bulge past the head outline. Fixing that means sculpting eye sockets, which a metaball field does not give cleanly.
- **Colour steps.** Vertex colour follows the voxel grid, so the edge of the eye mask steps when seen close up. A baked texture would fix it at the cost of a texture fetch.
- **Animation.** The clips are still procedural. They read as competent rather than charming, as section 5 says.

## 7. Pass 3

Nick saw pass 2 and two figure renders of a classic cartoon chipmunk, then asked for that face and those proportions: "the face isn't right", and "this may be more chipmunk than squirrel but so be it". The face came first. The tail, the colour wash and the side profile from the pass 2 list came second. Proportions were set from a per-height-band table measured off the figure's mesh, not by eye. No part of that mesh is used.

**Face.** The glossy black eyeballs are gone. Each eye is a tall white oval with a big dark pupil and a small highlight. It is a flattened ellipsoid sunk into the forehead so only about 4 mm stands proud. The eyes sit close together, look forward and lean apart slightly at the top. A thin dark line runs along each upper lid. The forehead sits in front of the eyes, so in profile the eye stays inside the head outline. The eyelids are now ellipsoid shells sized to the oval. Blink covers the whole eye and the rest pose hides inside the head. A short blunt muzzle ends in a round black nose bulb, the front-most point of the head. Two buck teeth sit apart under a smile line with a short philtrum above it. Big cheek pouches flare behind the muzzle and overhang the jaw. The cream covers soft ellipses round each eye, the muzzle, the pouches and the chin. Brown fur runs down between the eyes to the top of the muzzle. The ears are small rounded cups set high and back. A crest of three tufts sits on the crown. A shaggy cream ruff spills from the vest neckline. The cranium, forehead, muzzle and pouches are separate metaball elements in the one body field, so the face is still part of the single fur mesh.

**Proportions.** In the figure the head is 38% of standing height, widest at the pouches. In pass 2 it was 30%. The head now scales by 1.22 about the chin and drops 4 cm. This is a blend on each vertex's head skin weight, the same as scaling the head bone, so the neck stays smooth and every face feature scales with it. Idle leans forward from the hips (0.26 rad) with soft knees and holds the paws in front of the chest. Run and Jog lean further, and the legs are compensated so the gait is unchanged. The feet are longer (0.29 authoring units heel to toe) and set wider, with three toes and claws. The finger balls are smaller and further apart, so the paws show fingers rather than mittens.

**Tail.** It is smaller again. Peak radius is 0.10 authoring units against 0.14 in pass 2 and 0.215 in pass 1. The tip curls out at head height instead of above it. The section is round. The surface carries staggered clumps in a brick pattern around the tail. Each clump is longer than it is wide, tapers and lifts slightly at its tip, and the lumps stay within about 11% of the radius, so no groove runs the whole length. Three soft swells break the outline, and the tip closes as a hemisphere. The base colour is darker than the back (`#451905`). The clump crests and the tip are frosted, and a light frost runs along the outer side. Small cone tufts were tried twice, as thin spikes and as low scallops. Both read as thorns or a pine cone, so they were dropped. The vest back and both straps stay visible from the chase camera at three Run phases (`run-game-phases.webp`).

**Why the fur looked washed out.** Three causes, each measured from rendered fur pixels (mean saturation and the share of pixels under 0.55 saturation):

- The sheen export ignored its weight. Blender's glTF exporter writes Sheen Tint straight to `sheenColorFactor` and reads Sheen Weight only as on or off. Pass 2's "sheen 0.3" shipped as a full-strength peach lobe, `(1, 0.5, 0.28)`. Stripping it from the pass 2 file moved the review page's run-side shot from 0.54 to 0.58 saturation and from 53% to 42% pale pixels. The strength now lives in the tint, `(0.25, 0.155, 0.10)`, and roughness rose from 0.86 to 0.90.
- The chestnut was too light for the game's ACES exposure. Pass 2 fur rendered at a mean value of about 200 out of 255, twice the reference's 100. Red compressed on the curve's shoulder and the hue slid to peach. The base is now `#82401c`, with a darker back and tail. Under the game's lights the fur now holds 0.70 to 0.72 saturation with 3% pale pixels on the lit side.
- The review page lights the sides and back harder than the game does. Its rim is 2.0 against the game's 1.2, and its environment runs at 1.0 against 0.45. The same pass 3 file shows 0.58 saturation and 42% pale pixels in the review page's side view, against 0.70 and 3% under the game's lights (`game-light-sheet.webp`). The page was left unchanged because the valet's reviews use it too.

The valet rendered with the same script held its colour on the review page, because its albedos sit lower. The vest base dropped from `#e4ec32` to `#d6e21e`. The vest's mean saturation in the review page's front view rose from 0.41 to 0.56, which matches the valet's vest.

**Draws.** The eye whites, highlights and teeth share one material, so the file has 8 draws instead of 9.

| | Pass 2 | Pass 3 |
| --- | --- | --- |
| File | 371 KB (379,800 bytes) | 388 KB (397,716 bytes) |
| Draw calls | 9 | 8 |
| Fur triangles | 46,416 | 49,526 |
| Slide max height (clip / runtime) | 1.449 / 1.448, limit 1.585 | 1.395 / 1.394 |
| Run gait, backward ground travel per foot (forward) | 0.435 (0.095) | 0.399 (0) |
| Runtime gaits, worst max contact | 0.084, limit 0.10 | 0.084 |
| Lowest vertex, all clips | -0.022 (Slide), limit -0.08 | -0.002 (runtime gait at speed 15.5) |

`node tools/audit-character.mjs public/assets/models/squirrel.glb` exits 0.

What pass 3 does not reach:

- **Mouth.** The figure has an open smiling mouth. A dark lens sunk under the smile line was tried and read as a stray spot from the side, so the closed smile stays.
- **Review lighting.** The review page still washes the sides and back. Matching it to the game's lights would change the valet's review images too, so that is Nick's call.
- **Fur.** The tail reads as sculpted clumps, not hair. Soft wisps at the silhouette need cards or a groom.
- **Saddle.** The dark saddle runs down the back as in the figure, but the vest covers most of it.
- **Colour steps.** Vertex colour still follows the voxel grid, so the edges of the cream mask step close up.

## 8. Pass 4

Nick liked pass 3 and shipped it. He asked for a tail that looks fluffy, then for a wave and eyes that look at the player on the title screen. Pass 4 also widens the head, sinks the eyes into the face, and puts the game's lights on the review page. The export contract keeps its names. It gains two bones and one clip, described below.

**Tail.** Three passes sculpted fur into a lofted tube, as shingles, grooves and then clumps. All three read as carved, and a smooth loft with scalloped edges, tried first in this pass, read as a ribbed caterpillar from every side. The tail is now its own metaball shell of 13 soft puffs strung along the S, the way the body is built. Puffs grow from a 0.058 radius at the root to 0.16 at the tip, so the plume is fattest at its round, puffy end. Each puff steps alternately toward the inner and outer edge and a little to either flank. The fused surface stays smooth, and the outline carries big, soft, uneven scallops from every view. Each puff names the tail bone it follows, so its skin weights come from the field like the rest of the fur. The colour is two tones. The outside is the back's dark chestnut and a cream stripe runs along the inner side, widening to cover the tip. The blend between them is soft, and the tail has no frosting. The fur material is unchanged (roughness 0.9, a faint sheen). Run swings the tail out further left (tail_1 yaw from -0.34 to -0.42). The vest back and both straps stay clear of the plume at three Run phases (`run-game-phases.webp`).

The plume is larger than the brief's 0.10 to 0.12. Its puffs peak at 0.16, flattened to 0.86 side to side, and at 0.10 the tail read as a thin worm beside the body. Nick's word was fluffy, and at 250 px fluffy needs volume.

**Head.** The cranium is wider (half-width 0.165 to 0.178), and the cheek pouches are bigger, higher and further out. Measured against the figure's band table, in rest pose without tail and arms:

| Height (share of standing height) | Figure | Pass 3 | Pass 4 |
| --- | --- | --- | --- |
| 0.67 | 0.37 to 0.39 | 0.350 | 0.399 |
| 0.70 to 0.74 (pouches) | 0.41 to 0.42 | 0.300 to 0.346 | 0.396 to 0.404 |
| 0.77 | 0.396 | 0.289 | 0.350 |
| 0.81 | 0.33 | 0.293 | 0.311 |

Widths are shares of standing height. The pouches now match the figure. At the temples the head is still 2 to 5 points narrower than the figure, and the ears still sit a little wider.

**Eyes.** Each eye is now the front of a ball, radius 0.11, on its own bone (`eye_L`, `eye_R`, children of `head`, at the ball's centre, pointing forward). A negative metaball carves an oval socket into the head, so the ball shows as a tall oval and the skin wraps its edge. The head is probed once before the final mesh to place the eyes and carve the sockets. An upper lid sits on a shell 7% outside the ball, as a crescent from the socket rim to just inside the top of the oval. It takes the face's cream and darkens to a lash line at its edge. A lower lid hides under the pouch. Blink moves both edges to meet a little below the centre. A soft brow ridge of seven small metaballs rises over each eye in the head volume, so the drawn brow line is gone. In profile the eyes stay inside the head (`face-side.webp`).

The pupil and its highlight are thin domed caps on the ball and are weighted wholly to the eye bone. The white and lids stay on `head`. Turning a bone slides its pupil over the ball. At 25° of yaw the pupil slides mostly under the socket rim, and nothing floats or sinks anywhere within 25° of yaw and 15° of pitch (`eyes-look.webp`). Beyond that range the pupil leaves the ball's built front and shows on the skin, so the runtime must clamp the look. At 15° of yaw the pupil turning toward the nose already meets the rim, so a title-screen look reads best within about 10°. The rest pose looks along the game's forward axis, so the pupils sit a little toward the nose.

**Wave.** A new clip, `Wave`, runs 2.0 s (60 frames at 30 fps, the file's frame rate). It starts and ends on Idle's first frame. The right paw rises beside the head, waves three times with a small head tilt, and comes back down. The clip is exported as an NLA track like the others. The squirrel has no ear bones, so the ear and tuft bounce the request mentioned is not built.

**Review lighting.** `tools/character-review.js` now uses the game's light rig from `src/game/cinematic-world.js`. It has the same hemisphere, sun, rim and softbox colours and intensities, the same light directions, and environment intensity 0.45. The lights are moved from the player's spot at z = 2 to the page's origin. The floor and sky colours match too. The valet still reads correctly on it (`valet-front.webp`). Without `?model=` the page now loads the squirrel, because `createCharacter` defaults to it since the ship PR. The valet needs `?model=valet`.

**Budget.** The tail, the eye shells and the new clip pushed the file to 451 KB. The tail's voxel size grew from 0.011 to 0.017 and the arms' from 0.0085 to 0.0095, and the lids use a coarser grid. The renders above use these sizes.

| | Pass 3 | Pass 4 |
| --- | --- | --- |
| File | 388 KB (397,716 bytes) | 417 KB (426,764 bytes) |
| Draw calls | 8 | 8 |
| Fur triangles | 49,526 | 51,082 |
| Clips | 5 | 6 (adds Wave) |
| Slide max height (clip / runtime) | 1.395 / 1.394 | 1.395 / 1.394, limit 1.585 |
| Run gait, backward ground travel per foot (forward) | 0.399 (0) | 0.399 (0) |
| Runtime gaits, worst max contact | 0.084 | 0.084, limit 0.10 |
| Lowest vertex, all clips | -0.002 | -0.002 (runtime gait at speed 15.5) |

`node tools/audit-character.mjs public/assets/models/squirrel.glb` exits 0. `tests/assets.test.js` now expects the Wave clip and the two eye joints.

**Vest logo.** The Ally leaf mark now sits on the vest back, 0.095 tall and 0.092 wide in authoring units (0.138 by 0.134 in game units), centred between the back straps just above the top band. It is charcoal `#252b24` on the vest yellow. That panel is only about 0.12 wide, so the wordmark does not fit and is left off. The vest was never vertex coloured. The yellow material's flat colour is replaced by a 256×256 texture, exported as WebP at quality 85. Its yellow is the same `#d6e21e`. The UVs follow the arc around the vest from the back centre and are clamped, so the texture covers only that panel and its plain yellow border fills the rest. Draw calls stay at 8. The masks come from `tools/vest-logo.mjs` and `tools/vest_logo.py`, the same step the valet uses.

**Feet.** Nick saw claws sticking out past the feet. The three cone claws are gone. The foot is a long, flat ellipsoid with the heel under the shin, and three rounded toe ellipsoids in the same field form its front, the middle one biggest, splayed 0.2 rad outward. From the front and the side nothing sticks out past the foot (`pass4-feet.webp` before, `feet.webp` after). The sole stays at the same height. Run's backward ground travel is now 0.401 per foot (was 0.399), the worst runtime contact is still 0.084, and the lowest vertex across clips is -0.001.

With the logo and the feet the file is 422 KB (432,232 bytes). That is 2 KB over the 420 KB budget and inside the approved 440 KB. The texture accounts for 3 KB and the UVs for about 3.6 KB. Removing the claws saved about 2 KB.

**Hands.** Nick asked for real fingers to sell the wave. Each paw was a palm ball with four small finger balls, and the raised paw read as a round pad (`pass4-hand.webp`). The palm is now a flat ellipsoid, wider than thick (0.092 across, 0.040 thick and 0.069 long in authoring units). Four fingers and a short thumb are fused into it in the arm's field. Each finger is three ellipsoid phalanges along a gentle curl toward the palm, 0.65 rad over its length. The middle two are 0.055 long and the outer two 0.046, about four fifths of the palm's length. That is longer than the half the brief asked for. At half length, with the same thickness, the fingers webbed into a mitten at title size. The fingers fan out to 0.3 rad at the outside and end in round tips with no claws. The thumb is one ellipsoid on the thumb side of the palm, angled toward the fingers. Every hand element follows `hand_L` or `hand_R`, with no new bones, and the palm blends to the forearm at the wrist as before. The wrist does not pinch in any clip.

The finger elements are stiffer than the rest of the field (stiffness 4, not 2). Blender's field is stiffness times (1 - d²/R²)³, so a stiffer element keeps its visible size but reaches less far, and neighbouring fingers stay apart instead of webbing. Their skin weights still use the soft reach. Fingers also need a finer grid than the arms had. The arm shells are now built at voxel 0.0045 (was 0.0095) and decimated to a fifth. The decimation is weighted by each vertex's hand share, so the cuts fall on the upper arm and forearm and the paw keeps its detail.

The Wave clip now turns the open palm to the title camera. Measured in the game on this branch, the camera sits ahead of the squirrel, a little up and to its left. In the character's frame (x right, y forward, z up) its direction is (-0.08, 0.97, 0.21) on desktop and (-0.38, 0.89, 0.25) in portrait. Each frame the clip solves the hand's rotation so the palm faces (-0.2, 0.92, 0.3), between the two, with the fingers up and a little out. The hand wags 0.3 rad either way about that line of sight and does not take the forearm's swing, so the palm stays square to the viewer through all three waves. At title size the raised hand reads as an open hand with four fingers, on desktop and in portrait (`wave-hand.webp`, captured from the title screen's own wave, 1.1 s after `__world.player.wave()`). Idle and Run keep the curled rest shape, so a running paw hangs loose rather than splayed (`hand.webp`).

The file shrank to 416 KB (426,040 bytes), and the fur has 50,470 triangles (was 51,022), because the decimated arms cost less than the old coarse ones. Draw calls stay at 8. The audit passes with the same numbers as the feet: slide max 1.391 in the clip and 1.390 at runtime, worst runtime contact 0.084, lowest vertex -0.001, Run travel 0.401 per foot.

**Gloves.** Nick asked for work gloves, because the valets wear them. The squirrel's gloves are the valet's charcoal `#343a32` from `build_snow.py`, so both characters read as one crew. Rendered side by side under the game's lights, the two gloves match. A cuff in the vest's yellow `#d6e21e` runs round each wrist, 0.018 wide in authoring units (0.026 in game units). Yellow was picked over the tape's silver. A vertex colour cannot carry the tape's gloss and metal, so a silver cuff rendered as matte off-white beside the cream bib and read as a white sock. The yellow reads as gear and ties the gloves to the vest. The gloves are colour, not new parts. Fingers, thumb and palm take the glove colour in the arm shell's colour pass, and fingertips are fully covered. A stiff ring in each arm's field, on the forearm bone, thickens the wrist a little so the cuff has a rolled edge in silhouette. The colour edges are cut along the line from the wrist toward the fingertips, not on the field weights. Each edge is a pair of loops cut 0.0012 apart in the decimated arm, so the colour turns over inside that strip and the line runs straight round the wrist. The cuff is spared most of the decimation, so it stays round, and the ratio rises from 0.2 to 0.215 so the forearm keeps its vertices. The dark fingers still separate at title size, because in the wave they stand against the pale floor and in Idle they sit over the vest (`wave-gloves.webp`, before and after, desktop then portrait, the Wave held at its midpoint). No palm pad or seam lines were needed. Close-ups of the palm, the back of the hand, Idle, Run and Slide are in `gloves.webp` (top row before, bottom row after).

The file grows to 421 KB (431,548 bytes, was 426,040), inside the 440 KB budget. The fur has 51,886 triangles (was 50,470). Draw calls stay at 8, and the audit numbers are unchanged apart from size and vertex count. `npm run measure` on the desktop tier (Mac, Chrome) moves from 1,293 KB to 1,299 KB transferred. Draw calls stay at 243. Frame p95 went from 16.6 to 16.3 ms. That is one run each, so the 0.3 ms is not evidence either way.

What pass 4 does not reach:

- **Hair.** The tail reads as a soft plush plume, not as hair. Wisps at the silhouette still need cards or a groom.
- **Colour steps.** The tail's stripe and the face's cream mask follow the voxel grid, so their edges step close up.
- **Ears.** They have no bones, so they cannot bounce in the wave or in a landing.
- **Look range.** The eyes are tall ovals on round balls, so a sideways look of more than about 10° starts to tuck a pupil under the rim. Wider looks need eye-shaped balls or a squashed eye joint, which glTF bones do not carry well.
- **Fingers.** They have no bones, so one static shape serves every clip. It is curled enough for the run and open enough for the wave, but the paw cannot make a fist or spread wider. The glove has no pads or seams, so at title size the hand reads by its outline. In portrait the hand is small, the gaps between fingers are only a couple of pixels wide, and the cuff is a thin yellow line.
- **Cuff facets.** The cuff keeps most of the arm's fine grid, but its rim still shows flat facets in hand-size close-ups. At game sizes they do not show.
- **Wave aim.** The palm is aimed at the title camera on `main`. If the title framing or the squirrel's title yaw changes, the palm direction in `build_squirrel.py` should follow it.
- **Animation.** The clips are still procedural, as before.

