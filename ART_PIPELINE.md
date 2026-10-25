# Art and animation pipeline

## What changed in the second pass

The original rigid-piece character was replaced by an authored Blender model with continuous jacket/trouser surfaces, a 17-bone skeleton, blended weights, separate idle/run/jump/slide clips, and blink morphs. Tailored forms, curved cap bill, modeled fingers, seams, hardware, and a fine twill normal map supply detail. The original source is `tools/valet.blend`; the reproducible modeling/rigging script is `tools/build_valet.py`.

Trash bags now come from three authored meshes: uneven filled volumes, grounded bases, gathered tension folds, a tied neck, loose film tails, drawcords, and microfold normals. `tools/build_bags.py` rebuilds them. All of these assets are original to this project.

The renderer loads compressed glTF assets. Meshopt reduces the valet from approximately 8.35 MB to 1.40 MB and the three bags from 2.45 MB to 0.684 MB. Compression retains the skeleton, animations, and facial morphs. It is separate from the normal site build: users need neither Blender nor the asset tools to run the site.

## Rebuild

Run `node tools/build-assets.mjs`. Blender is required. The script defaults to the installed macOS application or `blender` on PATH elsewhere; set `ALLY_BLENDER_BIN` to override. It runs the authored Blender scripts and the pinned `@gltf-transform/cli@4.5.1` Meshopt compressor. The first compressor run may download that development tool from npm. Generated studio images and intermediate files are ignored. Ordinary `npm run build` only packages the checked-in, ready-to-load assets.

The character GLB contract is: a skin, named Idle/Run/Jump/Slide animation clips, a Blink morph, ground near y=0, and a forward direction of -Z. The bag contract is three named roots at origin with ground at y=0. Automated tests verify these contracts survive export and compression.

## Animation and effects ownership

Gameplay remains in the fixed-step model. Pickup events carry the item's identity and pickup position. A visual collection temporarily owns the bag mesh after gameplay marks it collected, then returns it to a pool on arrival. This prevents disappearance at magnet range and avoids duplicate collection. Flights are capped at 24; trails and sparks use fixed-capacity buffers. Reset clears the flights and field. Pause freezes both gameplay and effects.

Magnet pickup activates expanding ground rings, moving field lines, orbiting motes, a restrained green light, a countdown meter, and audio. Off-lane bags lift, lean and arc toward a moving collection point, shrink only during the final part of arrival, and finish with a brief spark and score pop. Reduced motion keeps the collection readable with less lift and no trail/roll.

The public field guide includes a magnet practice shift, which does not write records. `?debug=1` additionally exposes repeatable run/magnet rehearsals, slow motion, freeze and frame stepping. This is useful for future input adapters as well as animation review.

## Quality gates

Judge assets in motion and at the gameplay camera, as well as in studio renders. Verify silhouette, material response, skin deformation, occlusion, floor contact, and the correspondence between collision rules and visible motion. The revised slide was measured in Blender: approximately 1.46 m tall with a 0.029 m minimum height at its held pose. The striped barrier starts at about 1.585 m. That replaced a pose which was both too tall and below the floor.

Do not equate polygon count, WebGPU adoption, or a successful build with finished art. This rebuild materially improves the three reported weaknesses, but further art direction and animation critique remain appropriate. Performance figures are machine-specific, not a guarantee across devices.

## Next character-art decision

A professionally sculpted character base could provide better facial anatomy, expressions, and deformation than a scripted custom sculpt. It would require wardrobe adaptation, simplified export bones, baked materials, retargeted animation, licensing review, and testing in this renderer. It is not a drop-in replacement.

An example worth evaluating is [Blender Studio's Snow](https://studio.blender.org/characters/snow/v2/), whose published v2 page describes a free CC-BY rig with layered facial controls. Its attribution and compatibility requirements must be retained. No third-party character has been integrated or purchased. The current original character stays fully editable and replaceable through the same glTF loading boundary.

The alternatives are to continue sculpting the original character, adapt an appropriate licensed base, or commission a dedicated character artist. The web engine does not require a change for any of those routes. Environment set pieces, less repetitive community layouts, bespoke animation performance, and device profiling are additional production work after the central character direction is approved.

## Primary technical references

- [Blender glTF export](https://docs.blender.org/manual/en/5.1/addons/import_export/scene_gltf2.html)
- [Three GLTFLoader](https://threejs.org/docs/pages/GLTFLoader)
- [Three AnimationMixer](https://threejs.org/docs/pages/AnimationMixer)
- [Meshopt compression](https://gltf-transform.dev/classes/extensions.meshoptcompression.html)
