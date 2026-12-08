# Third-party assets

| Asset | Source | Licence |
| --- | --- | --- |
| `models/CarConcept.glb` | Khronos glTF Sample Assets, "Car Concept" (https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) | CC BY 4.0. © 2022 Eric Chadwick, Darmstadt Graphics Group GmbH and contributors as listed in that folder. Interior meshes removed and parts merged at load time. |
| `tex/Facade*`, `tex/Asphalt012*`, `tex/PavingStones070*`, `tex/Bricks059*`, `tex/Plaster001*` | ambientCG (https://ambientcg.com) | CC0 1.0 |
| `tex/Grass004_Color.jpg`, `tex/Grass004_NormalGL.jpg` (the lawns) | ambientCG, "Grass 004" (https://ambientcg.com/view?id=Grass004), the 1K JPG set recompressed | CC0 1.0 |
| `hdri/potsdamer_platz_1k.hdr` | Poly Haven (https://polyhaven.com/a/potsdamer_platz) | CC0 1.0 |
| `models/ph/*` (furniture, appliances, tyres, bags, boxes) | Poly Haven (https://polyhaven.com/models), textures reduced to 512 px | CC0 1.0 |
| `models/built/*`, `tex/leaves.png` (buildings, pickup, wheel, trailers, trees, and the hatchback, saloon and van in `car_*.glb`) | Made for this project by the Blender scripts in `tools/blender/` | Ours |
| `models/built/person_*.glb` (residents) | Generated with MPFB, the MakeHuman add-on for Blender (https://static.makehumancommunity.org/mpfb.html), using skins, clothes, shoes and hair from the MakeHuman system assets pack (https://files.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip); built by `tools/blender/build_people.py`, textures reduced to 512 px | CC0 1.0 |

Everything else in the 3D town is drawn in code when the page loads and has no outside source: neon signs and billboards (invented businesses; Ally Waste's own board uses `/ally-logo.svg`), the far skyline, the moon, shop interiors, grass tufts, flowers, glow, puddles.
