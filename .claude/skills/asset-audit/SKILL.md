---
name: asset-audit
description: Audit Breezeway Rush assets under public/assets/ against the 3 MB first-load budget, format standards, naming, texture dimensions, licenses, and code references. Finds oversized, orphaned, and missing files. Writes docs/perf/<date>-asset-audit.md. Use after adding or rebuilding assets, or when first-load weight is over budget.
argument-hint: "[models | textures | hdri | all]"
---

# Asset audit

Measure every shipped asset and compare it to the standards. Every number in the report comes from a command that ran. If a measurement could not be taken, the cell is `NOT ASSESSED`, never an estimate. A size table filled from guesses is worse than an empty one, because it looks like evidence.

## Check inputs before reporting

1. List the inputs: the standards, the asset files, the source code that references them, and a measurement run.
2. Mark each `FOUND` or `ABSENT`.
3. A section whose input is absent is `NOT ASSESSED: NO DATA`. Do not infer it from a neighboring artifact.
4. If every input is absent, the verdict is `NOT ASSESSED: NO DATA`, naming what was missing.

A scan that finds no violations because it scanned no files has verified nothing. Say which of the two happened.

## Standards

- Budget. The first load to Play enabled stays under 3 MB transferred, per the table in `CLAUDE.md`. This is the one size budget that always applies.
- Per-file or per-category budgets come from section 8 of `docs/design/art-bible.md` when it exists. Without it, per-file budgets are `NOT ASSESSED: no per-file budget set`. The total still gets checked.
- Formats, from `tools/build-assets.mjs` and `tools/asset-compression.config.mjs`:
  - Models are `.glb` with `EXT_meshopt_compression` marked required. The valet uses the custom `ally-meshopt` command that quantizes positions, normals, joints, and weights but preserves repeating UVs.
  - Valet base color textures are lossless WebP, embedded in the GLB.
  - Material textures are WebP sets at `public/assets/textures/<material>/{diff,nor,arm}.webp`. `arm` packs ambient occlusion, roughness, and metalness.
  - Environment lighting is a Radiance `.hdr` in `public/assets/hdri/`.
- Naming. Lowercase. Material folders use underscores. Model files use hyphens. Texture maps use the three short names above.
- Provenance. Every third-party asset has a license file in `public/` and an entry in the "Asset provenance" section of `RESEARCH.md`.

## Measure

Scan `public/assets/**/*` plus the root of `public/` for fonts and licenses. The file count is "Total assets scanned". If it is zero, the per-file checks are `NOT ASSESSED: no assets under public/assets/`. The missing-asset search still runs.

Commands that produce real numbers:

```sh
find public/assets -type f -exec stat -f '%z %N' {} +
du -sh public/assets/*
sips -g pixelWidth -g pixelHeight public/assets/textures/*/*.webp
head -c 120 public/assets/hdri/*.hdr | strings
npx --yes @gltf-transform/cli@4.5.1 inspect public/assets/models/valet.glb
npx --yes @gltf-transform/cli@4.5.1 inspect public/assets/models/trash-bags.glb
npm run measure
```

- `stat` gives bytes on disk.
- `sips` gives WebP dimensions on macOS. The `file` command does not report WebP dimensions here.
- The HDR header line, such as `-Y 512 +X 1024`, gives its resolution.
- `gltf-transform inspect` lists meshes, primitives, vertex counts, materials, embedded texture dimensions and sizes, animations, and extensions. Use the same pinned version as `tools/build-assets.mjs`.
- `npm run measure` gives `transferKB` and the eight heaviest resources for the real first load. This is the number the budget binds. Bytes on disk are not bytes transferred. Compression and caching change them.
- Run `npm test`. `tests/assets.test.js` checks the GLB contracts: skin, clips, morphs, bag roots, the bin's triangle and logo contract, and compression. A failing contract is a format violation.

## Compliance checks

Size:

- Total first-load transfer against 3 MB. Over is a size violation.
- Each file against its art-bible budget, if one exists.
- Which files load before Play enables. A file that is heavy but loads after Play enables does not count against the first-load budget. Say which side of that line each heavy file sits on.

Format:

- Every GLB lists `EXT_meshopt_compression`.
- No PNG or JPEG textures shipped where WebP is the standard.
- Texture dimensions. WebGL2 accepts non-power-of-two textures, but power-of-two sizes give clean mip chains and are required by KTX2 and Basis if the pipeline moves there. Flag non-power-of-two as a warning.
- Texture resolution against use. A 2048 map on a prop the camera never sees closer than ten meters is a candidate to halve. GPU cost is decoded size, about 4 bytes per pixel plus a third for mips, regardless of the WebP file size.
- Sound is synthesized in `src/game/audio.js`. There are no audio files today. If any appear, check format and size.

Naming: each file against the naming rule. Report the expected name.

Orphaned assets: search `src/` and `index.html` for each file name.

- `src/game/world-kit.js` builds texture paths from a template, `/assets/textures/${name}/diff.webp`. Search for the material folder name too, not only the full path.
- Read the branch around each reference. A file referenced only in a branch that never runs is still an orphan. For example, a material whose `map` is set to `null` never loads its `diff.webp`.
- A file referenced only by a dev tool such as `tools/character-review.js` ships to players but does not belong in `public/`. Flag it.

Missing assets: collect every `/assets/` string in `src/` and confirm the file exists.

Provenance: every third-party file maps to a license file and a `RESEARCH.md` entry.

## Report

Write to `docs/perf/<YYYY-MM-DD>-asset-audit.md`. Create the folder if needed.

```markdown
# Asset audit: <scope>, <date>

## Summary
- Total assets scanned:
- First-load transfer: <KB> of 3 MB budget
- Size violations:
- Format violations:
- Naming violations:
- Orphaned assets:
- Missing assets:
- Provenance gaps:
- Sections not assessed: <none, or each section and why>

## First load
| Resource | KB transferred | Before Play enabled? |

## Size violations
| File | Budget | Actual | Over by |

## Format violations
| File | Expected | Actual |

## Texture dimensions
| File | Width x height | Power of two | Decoded GPU MB |

## Naming violations
| File | Expected name |

## Orphaned assets
| File | Bytes | Evidence | Recommendation |

## Missing assets
| Reference (file:line) | Expected path |

## Recommendations
One per violation, naming the change: target resolution or compression for a size issue, the corrected name, the target format.

## Verdict
```

Pick the verdict by the first rule that matches:

1. NON-COMPLIANT. Any size violation, or any asset code references that does not exist.
2. WARNINGS. Only naming, format, dimension, orphan, or provenance findings.
3. NOT ASSESSED. The audit did not cover its scope: no data, zero assets scanned, or any section not assessed. Name which. It ranks below the two finding verdicts because a measured violation is more actionable than a gap, and above COMPLIANT because a gap is not a pass.
4. COMPLIANT. At least one asset scanned, every section assessed, no findings.

The audit does not modify assets. Fixes go through `tools/build-assets.mjs` so they stay reproducible. Never delete an orphan without reading the code path that would load it.
