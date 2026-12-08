# Art and animation pipeline

## What changed in the second pass

The game's player is now the scripted squirrel valet (`tools/build_squirrel.py`, `docs/design/changes/squirrel-feasibility.md`). This document describes the human valet, which still loads in the character study with `?model=valet`.

The original rigid-piece character was replaced by an authored Blender model with continuous jacket/trouser surfaces, a 17-bone skeleton, blended weights, separate idle/run/jump/slide clips, and blink morphs. Tailored forms, curved cap bill, modeled fingers, seams, hardware, and a fine twill normal map supply detail. The original source is `tools/valet.blend`; the reproducible modeling/rigging script is `tools/build_valet.py`.

Pickups are the Ally Waste bin residents set out on collection night: a 13-gallon household can with a fitted, slightly domed lid and a handle ridge, the bag of trash inside. `src/game/waste-bin.js` builds it in code as one 230-triangle mesh with one material, its body and lid colours in a vertex attribute. The leaf mark and wordmark on the front face come from a 256² mask, `public/assets/textures/bin-logo.png`, that the shader tints with the brand colours. `BIN` at the top of that file holds the colours and logo placement; colours apply at runtime, and a size or layout change needs `node tools/bin-logo.mjs`, which reuses the vest's rasterizer.

About one pickup in eighteen is a loose bag instead, because valets take a bag a resident set out without a can. `src/game/pickup-looks.js` picks the look from the item id, only among the unmarked bonus pickups and at least six cans apart; to the sim both are the same `bag` pickup. The loose bags come from three authored meshes: uneven filled volumes, grounded bases, gathered tension folds, a tied neck, loose film tails, drawcords, and microfold normals. `tools/build_bags.py` rebuilds them. All of these assets are original to this project.

The renderer loads compressed glTF assets. Meshopt reduces the valet from approximately 8.35 MB to 1.40 MB and the three bags from 2.45 MB to 0.684 MB. Compression retains the skeleton, animations, and facial morphs. It is separate from the normal site build: users need neither Blender nor the asset tools to run the site.

## Rebuild

The phone sets the asset budget: the whole first load stays under 3 MB (`CLAUDE.md`). `tools/build-assets.mjs` writes full-resolution GLBs to `tools/.cache/*-full.glb`, then `tools/slim-assets.mjs` makes the runtime copies in `public/assets`: valet diffuse maps at 1024, normal maps at 512, lossy WebP, bags simplified to a tenth of their vertices, the HDRI at 256×128 (it only feeds the prefiltered environment), and the tiled surface textures at 512. The Poly Haven originals live in `tools/source/`. The slim step needs ImageMagick (`brew install imagemagick`). Measured on 2026-10-26 it took the first load from 8.3 MB to 1.9 MB with no visible change at the gameplay camera or in the character study.

Run `node tools/build-assets.mjs`. Blender is required. The script defaults to the installed macOS application or `blender` on PATH elsewhere; set `ALLY_BLENDER_BIN` to override. It runs the authored Blender scripts and the pinned `@gltf-transform/cli@4.5.1` Meshopt compressor. The first compressor run may download that development tool from npm. Generated studio images and intermediate files are ignored. Ordinary `npm run build` only packages the checked-in, ready-to-load assets.

The character GLB contract is: a skin, named Idle/Run/Jump/Slide animation clips, a Blink morph, ground near y=0, and a forward direction of -Z. The bag contract is three named roots at origin with ground at y=0. The bin contract is under 300 triangles, standing on the walkway, with the logo only on the face toward the camera. Automated tests verify these contracts survive export and compression.

## Animation and effects ownership

Gameplay remains in the fixed-step model. Pickup events carry the item's identity and pickup position. A visual collection temporarily owns the bin or bag mesh after gameplay marks it collected, then returns it to a pool on arrival. This prevents disappearance at magnet range and avoids duplicate collection. Flights are capped at 24; trails and sparks use fixed-capacity buffers. Reset clears the flights and field. Pause freezes both gameplay and effects.

Magnet pickup activates expanding ground rings, moving field lines, orbiting motes, a restrained green light, a countdown meter, and audio. Off-lane pickups lift, lean a little (a bin is rigid, so nothing tumbles) and arc toward a moving collection point, shrink only during the final part of arrival, and finish with a brief spark and score pop. Reduced motion keeps the collection readable with less lift and no trail/roll.

The public field guide includes a magnet practice shift, which does not write records. `?debug=1` additionally exposes repeatable run/magnet rehearsals, slow motion, freeze and frame stepping. This is useful for future input adapters as well as animation review.

## Quality gates

Judge assets in motion and at the gameplay camera, as well as in studio renders. Verify silhouette, material response, skin deformation, occlusion, floor contact, and the correspondence between collision rules and visible motion. The revised slide was measured in Blender: approximately 1.46 m tall with a 0.029 m minimum height at its held pose. The striped barrier starts at about 1.585 m. That replaced a pose which was both too tall and below the floor.

Do not equate polygon count, WebGPU adoption, or a successful build with finished art. This rebuild materially improves the three reported weaknesses, but further art direction and animation critique remain appropriate. Performance figures are machine-specific, not a guarantee across devices.

## Snow v4 and Ally safety workwear

The selected character base is [Blender Studio Snow v4](https://studio.blender.org/characters/snow/v4/); the official archive contains `snow_v4.2.blend`. Snow's character sculpt, core topology and painted facial texture are retained. The original braided hair and top knot are replaced with short hair beneath a fitted black baseball cap with a green accent. The adaptation adds a fluorescent yellow vest with reflective bands and the actual Ally Waste logo on the back, protective gloves, relaxed-fit work trousers and dark closed shoes. The trousers use a continuous relaxed garment envelope across the thighs, knees and calves, preserving the waistband, seams, fine cloth folds and skin weights. The intended skin appearance is a medium warm tone with stylized facial detail, reviewed under outdoor and interior lighting.

Snow is licensed under CC BY 4.0. Required attribution is in the game's accessible credits dialog, `public/SNOW-LICENSE.txt`, and the model metadata. The base is not an exclusive Ally character. The original procedural character files remain as development history; `build-assets.mjs` now builds the Snow adaptation instead.

`tools/prepare-snow.mjs` downloads the original 106 MB authoring archive from Blender Studio when absent and verifies SHA-256 before extraction. It requires Node and `unzip`; the source is cached in `tools/.cache/snow/`, outside the tracked application. The vest's back logo comes from `public/ally-logo.svg`: `tools/vest-logo.mjs` rasterizes the leaf mark (the lockup's first path) and the wordmark (the rest) with ImageMagick into `tools/.cache/vest-logo/`, and `tools/vest_logo.py` area-averages them into the vest texture in the vest's charcoal edge colour. Run `node tools/build-assets.mjs` to prepare source, run `tools/build_snow.py`, rebuild the bin logo mask and the bags, and compress runtime GLBs. No source archive or authoring tool is downloaded by a player.

The adaptation uses a compact skeleton with hand and foot attachment names shared with the game. Film-only rig controls are not shipped. The runtime has 17 bones and one Blink morph. A gentle smile and relaxed eyelids are baked into the base face; live facial acting, cloth simulation and hair dynamics are not included. Color textures use lossless WebP and the mesh uses Meshopt, bringing the adapted runtime model from approximately 10.2 MB to 5.3 MB without reducing texture resolution. The animation contract remains Idle/Run/Jump/Slide and a Blink morph, with external gameplay controlling jump height. The portable editable source is `tools/snow-ally.blend`.

For development review, open `/tools/character-review.html` on the Vite server. This loads the actual runtime model in Three.js, with front/back views, orbiting, clip selection, freeze and frame stepping. It is a development tool and is not part of the built website. `node tools/audit-character.mjs` independently samples deformed vertices of the shipped compressed GLB through Three.js to detect non-finite positions, floor penetration and slide-clearance failures. Studio renders alone do not establish in-game correctness.

## Primary technical references

- [Blender glTF export](https://docs.blender.org/manual/en/5.1/addons/import_export/scene_gltf2.html)
- [Three GLTFLoader](https://threejs.org/docs/pages/GLTFLoader)
- [Three AnimationMixer](https://threejs.org/docs/pages/AnimationMixer)
- [Meshopt compression](https://gltf-transform.dev/classes/extensions.meshoptcompression.html)

The run clip uses a backward ground-contact sweep and a bent-knee forward recovery. An independent Three.js audit measures each ankle’s near-ground travel and rejects reversed contact timing, in addition to checking deformed mesh bounds. Runtime cadence increases from about 2.9 to 3.8 steps per second as the course accelerates.


## Open-sided community scenery

Palm Terrace keeps apartments on the left with a guarded courtyard outlook on the right. The Oasis combines left-side apartments with a pool, beach and ocean on the right. Cedar & Glass places the building on the right and woodland on the left. Foundry Lofts and Parkline remain enclosed, with staggered opposing door/window bays.

Architecture and landscape strips are batched separately. Nine 14 m route sections remain the fixed pool; two scenery variants share those slots. Courtyard landmarks appear once every four sections, separated by quieter planting, while woodland layouts alternate. Continuous pool, beach and ocean edges meet at strip boundaries. All scenery remains outside the lanes. Broadleaf trees use smooth irregular crowns with individual shaped leaves; firs use drooping branch sprays, and palms use overlapping leaflets. The ocean uses a shared animated ripple/colour shader and the pool/fountain retain the existing water material.

The trouser rise was also refined with a modest lowered saddle, front/seat fabric ease, and pelvis-supported deformation through the stride. This preserves the approved straight legs and correct run direction. Runtime model size is 5,252,392 bytes; topology and animation contracts are unchanged.
