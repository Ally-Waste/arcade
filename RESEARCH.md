# Web 3D research and implementation decisions

Research and build: October 25, 2026.

## Quality target

The brief evolved from an arcade runner into a premium stylized experience with the warmth and expressiveness of an animated film. This version uses original characters and environments. The genre reference informed lane changes, jump/slide decisions, and endless progression; no Subway Surfers artwork, characters, music, or branding were copied.

High visual quality comes from geometry, material response, light, composition, animation, and feedback working together. A newer graphics API alone would not fix flat shapes or weak art direction. This implementation therefore invests in a rounded articulated character, five architectural settings, tactile surfaces, and a complete high-dynamic-range rendering pipeline.

## Research findings

**Brand.** Ally’s public website centers on valet trash, bulk removal, and waste support for multifamily communities. Its live stylesheet identifies Ally green `#7EB141`, medium green `#598227`, charcoal `#262626`, and white/paper neutrals. The arcade uses those foundations with brighter green highlights for dark-screen gameplay. The supplied website checkout also provided the real Ally logo and its existing design guide. Sources: [Ally Waste](https://allywaste.com/) and [public brand stylesheet](https://allywaste.com/_astro/text.Bw1C4Eee.css).

**Typography.** Geist Pixel is an actual member of the Geist family. Pixel Square works for the game title and score; Geist Sans keeps instructions and navigation readable. Both are self-hosted. Source: [Vercel Geist](https://vercel.com/font), [official font repository and license](https://github.com/vercel/geist-font).

**Renderer selection.** Three.js gives this small arcade direct control over animation, world generation, rendering, and inputs. WebGL 2 supports the selected high-end effects. WebGPU is an important future option for compute and more integrated render pipelines, but it requires a different node-based postprocessing stack and is not intrinsically an art-quality upgrade. Sources: [Three.js WebGPU postprocessing](https://threejs.org/manual/pages/webgpu-postprocessing.html), [official examples](https://threejs.org/examples/).

**Physically based surfaces and lighting.** Standard/physical materials react to both direct light and a prefiltered HDR environment. Color textures use sRGB; normal and roughness data remain untagged as color. The game combines a warm key, cool fill, an area light for the character, material roughness, fabric sheen, reflective glass/water, and rounded edges. Sources: [MeshStandardMaterial](https://threejs.org/docs/pages/MeshStandardMaterial.html), [color management](https://threejs.org/manual/pages/color-management.html).

**Postprocessing.** The high-quality path uses a half-float render target, MSAA, ground-truth ambient occlusion, restrained bloom, title-screen depth of field, and final ACES tone mapping/output conversion. GTAO supplies contact detail around feet, plant pots, railings, and door frames. Depth of field is disabled during running so it does not hide obstacles. GTAO’s combined Default output is used, not its AO-only diagnostic output. Sources: [r180 GTAOPass implementation](https://github.com/mrdoob/three.js/blob/r180/examples/jsm/postprocessing/GTAOPass.js), [r180 GTAO example](https://github.com/mrdoob/three.js/blob/r180/examples/webgl_postprocessing_gtao.html), [OutputPass](https://threejs.org/docs/pages/OutputPass.html).

**Efficient high-quality rendering.** Repeated architecture is merged by material and instanced across recycled sections. Shadows update once per complete rendered frame rather than once for every postprocessing scene pass. Reusable obstacle meshes and a fixed particle pool prevent a growing scene over time. These optimizations support a richer default scene without depending on flat shading. Sources: [InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html), [geometry optimization](https://threejs.org/manual/pages/optimize-lots-of-objects.html), [MDN WebGL best practices](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices).

**Frame-independent play.** Rendering is driven by requestAnimationFrame, while gameplay uses a fixed 1/120-second step. Long wall-clock intervals are clamped, and hiding the page or losing focus pauses an active run. This prevents faster displays from changing game speed and prevents unattended background collisions. Sources: [requestAnimationFrame](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame), [game loop anatomy](https://developer.mozilla.org/en-US/docs/Games/Anatomy).

**Audio.** Sound begins only after a player action unlocks the audio context. Short synthesized sounds and an original quiet bass motif avoid large downloads and outside music licenses. Mute is exposed and persisted. Source: [Web Audio best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices).

**Future body tracking.** MediaPipe Pose Landmarker supplies normalized landmarks suitable for deriving body-center movement. Its browser inference can block the main thread, so a future adapter should use a worker, calibration, filtering, confidence thresholds, and action hysteresis. This is a proposed extension; camera tracking is not implemented. Source: [Pose Landmarker web guide](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker/web_js).

**Cloudflare.** Workers can serve the built static assets directly. Durable Objects combine compute and strongly consistent storage and are a suitable later layer for shared challenge state or rooms. This version deliberately does not implement those services before the gameplay is settled. Sources: [Workers Static Assets](https://developers.cloudflare.com/workers/static-assets/), [Durable Objects](https://developers.cloudflare.com/durable-objects/).

## Asset provenance

- Ally logo: provided local Ally website, `public/brand/logo-light.svg`.
- Geist Sans / Pixel Square: Vercel, SIL Open Font License 1.1; full font notice included.
- Concrete pavement, oak wood planks, palm bark, and `syferfontein_6d_clear_puresky` HDRI: Poly Haven CC0 assets from the provided website’s optimized asset pipeline. The game uses its own architectural meshes and character. [Poly Haven license](https://polyhaven.com/license).
- All other geometry, animation, shader modifications, procedural textures, icons, and sounds: authored as source in this repository.

## Further quality work

The present renderer is a premium rasterized web pipeline; it does not claim real-time path tracing or film-render equivalence. Future improvements should be driven by observed gameplay and visual comparisons: more asymmetric architectural sections, authored set-piece transitions, character animation polish, device profiling, and then a measured WebGPU prototype if its specific capabilities justify the migration. Public competitive scores will need server verification rather than trusting the browser.
