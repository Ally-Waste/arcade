---
name: art-bible
description: Write or fill in the Breezeway Rush art bible at docs/design/art-bible.md. Nine sections cover visual identity, mood per game state, shape language, color, character, environments, UI and HUD look, asset standards tied to the phone budgets, and references. Use before new art, a new community, or a look change, and when asset decisions keep getting argued case by case.
argument-hint: "[section number or name to fill, or blank for every missing section]"
---

# Art bible

The art bible is a constraint document. It narrows future visual decisions in exchange for coherence. Every section should rule something out.

Output is `docs/design/art-bible.md`. Write it directly.

## Gather inputs

- `RESEARCH.md` states the quality target and the genre references.
- `ART_PIPELINE.md` records the character, bin, bag, and community scenery decisions already made, and the asset contracts the tests enforce.
- `CLAUDE.md` holds the performance budgets. They bind section 8.
- `src/game/communities.js` and `src/game/community-vistas.js` define the five communities and their palettes.
- `src/style.css` holds the UI type and color choices.
- Screenshots from `npm run measure` and `npm run measure -- --phone` in `tools/.cache/measure/<label>/`. Judge art at the gameplay camera, in motion, not only in studio renders.

Existing decisions in these files are the starting point. Record them. Do not invent a new direction that contradicts shipped art without saying so.

## Fill only what is missing

If the file exists, find its `## ` headings and any `[To be designed]` markers. A section is complete when it has real content and no marker. Fill only empty or placeholder sections, or the one named in the argument. Leave complete sections untouched.

If the file does not exist, create it with the nine headings below, each holding `[To be designed]`, then replace each marker as you write that section. Keep the headings exactly as listed so later runs can find them.

```markdown
# Art bible: Breezeway Rush

## 1. Visual identity statement
## 2. Mood and atmosphere
## 3. Shape language
## 4. Color system
## 5. Character design direction
## 6. Environment design language
## 7. UI and HUD visual direction
## 8. Asset standards
## 9. Reference direction
```

Sections 1 through 4 are the core. Sections 5 through 9 build on them. Write the core first.

## 1. Visual identity statement

A one-line visual rule that resolves any visual ambiguity. Then two or three supporting principles. Each principle gets a design test in the form "when X is ambiguous, choose Y" and names the player experience it serves.

## 2. Mood and atmosphere

For each game state define the emotional target, lighting character, three to five atmosphere words, and energy level. States here are the title card, running, the community transition, magnet active, a collision, game over, and a new personal best. "Bright and fun" is not enough. Name the color temperature, contrast level, time of day, and at least one visual element that carries the mood. Each state must look distinct from the others.

## 3. Shape language

- Character silhouette. Readable at thumbnail size on a 390px-wide phone. One distinguishing trait for the runner.
- Obstacle silhouettes. A box, a barrier, and furniture must read as jump, slide, and change lanes from shape alone, before color.
- Environment geometry. Which of angular, curved, or organic dominates, and why.
- UI shape grammar. Does the UI echo the world, or is it a distinct layer?
- Hero shapes versus supporting shapes. What draws the eye, what recedes.

Explain what each choice communicates to the player.

## 4. Color system

- Primary palette of five to seven colors, each with its meaning in this world, not just a hex code.
- Semantic colors. What signals danger, reward, and the magnet. Explain why each color carries that meaning here.
- Per-community color temperature rules for the five communities.
- UI palette and where it departs from the world palette.
- Colorblind safety. Name each color pair that could fail for red-green or blue-yellow players and the shape, icon, or sound that backs it up.

The palette must serve the mood targets in section 2 and the shape hierarchy in section 3.

## 5. Character design direction

- The runner's visual archetype and the workwear rules from `ART_PIPELINE.md`.
- Expression and pose style, from stiff to exaggerated.
- How much detail survives at the gameplay camera distance. Detail the camera never resolves is cost with no return on a phone.

## 6. Environment design language

- Architectural style per community and what ties the five together.
- Texture philosophy. PBR with WebP texture sets, and why that fits this game.
- Prop density rules. Scenery stays outside the lanes. Density drops where it would compete with obstacles.
- Environmental storytelling. What details tell the player where they are without text.

The runner's silhouette must read against the environment texture density this section allows.

## 7. UI and HUD visual direction

- Screen-space versus diegetic HUD.
- Typography. Personality, weight, size hierarchy, minimum readable size on phone and at booth distance.
- Iconography style.
- UI animation feel, and its reduced-motion form.
- Any conflict between art direction and readability, and how it was decided. Readability wins on the HUD unless the doc says why not.

Coordinate with `docs/design/hud.md` if it exists. The HUD doc owns layout. This section owns look.

## 8. Asset standards

Ground every number in the repo. Read `tools/build-assets.mjs` and `tools/asset-compression.config.mjs`.

- Formats. Models are GLB with Meshopt compression. Textures are WebP. Environment lighting is a 1k HDR.
- Texture sets follow `public/assets/textures/<material>/{diff,nor,arm}.webp`. State the resolution tier per use, such as ground, props, and character.
- Naming. Lowercase, underscores for multiword material folders, hyphens for model files, matching what ships today.
- Triangle and draw-call budgets per asset category, derived from the CLAUDE.md frame budgets of under 150 draw calls and under 1.5 M triangles.
- First-load weight. The whole first load must stay under 3 MB transferred. Give each category a share.
- The asset contracts in `ART_PIPELINE.md`: skin, named clips, Blink morph, ground at y=0, forward -Z. `tests/assets.test.js` checks them.

Where an art preference and a technical limit disagree, record both, the trade-off chosen, and who chose it. Unresolved asset standards are where production cost comes from.

## 9. Reference direction

Three to five references: games, films, art styles, or artists. For each, name the specific element to take, such as a technique, a color choice, or a composition rule. Name what to avoid so the result does not read as a copy. No two references should point the same way. `RESEARCH.md` already rules out copying any existing runner's artwork. Keep that line.

## Close

After writing, list the sections not written this run and why. A run that stopped after section 4 must not read like a finished bible.
