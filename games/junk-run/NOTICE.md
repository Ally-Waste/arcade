# Notice

## Code

`tools/district-lib.mjs`, `tools/extract-art.mjs`, `src/ground.js` and the container layout in `src/district-format.js`
port small pieces of [slop-sanfrancisco](https://github.com/unable12/slop-sanfrancisco) (commit `bdd5d37`): the SFB1
container reader, the `sf-terrain`, `sf-buildings` and `sf-groundmask` field layouts, the `GEO.roadGraph` link layout
and bilinear height sampling.

The city's look is ported from the same project's rendering code: `src/sf/` (TSL materials, the San Francisco
building massing, fronts and facades, the light rig, sky and post stack, the ground, trees, landmark models and the
Bay Bridge, and the traffic's cars, Muni bus and cable car in `src/sf/vehicle-models.js`) and `src/lighting.js`. The
traffic's driving (`src/traffic.js`) follows the source's js/traffic.js and js/sf-transit.js in outline (lanes on
the road graph, the Intelligent Driver Model, cable cars at the cable's speed with dwells) and is rewritten for this
game. Each ported file names the source file it comes from at its top. slop-sanfrancisco
is itself derived from [slop-newyork](https://github.com/mrdoob/slop-newyork) by Mr.doob. That code is used under the
MIT License:

```
MIT License

Copyright (c) 2026 Mr.doob
Copyright (c) 2026 Kamil (@unable0_) — San Francisco contributions

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Data

`src/data/district.bin.gz` and `src/data/art.bin.gz` are cut by `tools/extract-district.mjs` and
`tools/extract-art.mjs` from slop-sanfrancisco's processed data, which combines:

- City and County of San Francisco open data (DataSF): street centrelines, curbs and islands, sidewalk widths,
  building footprints with lidar heights, land use, the Tall Building Inventory, street trees, parks. Public Domain
  Dedication and License (PDDL) / CC0.
- USGS 3D Elevation Program 1 m DEM: a US government work in the public domain.
- © OpenStreetMap contributors: the source road graph checks one-way direction against OSM tags, and the art file
  carries OSM landmark parts, piers, water outlines and the Bay Bridge's parts. Both files are therefore treated as
  Derivative Databases under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). They
  are offered under the ODbL; the extractors and their inputs are named above so they can be rebuilt.

The game shows "© OpenStreetMap contributors" linked to https://www.openstreetmap.org/copyright on screen at all times.

## Original art

The truck model (`src/truck-model.js`), the junk models (`src/junk-models.js`), the transfer station
(`src/station.js`), the hit effects (`src/impact-fx.js`), the street furniture (`src/furniture.js`) and the
stand-in city in `src/city.js`, `src/landmarks.js` and `src/scenery.js` are original to this project. The truck carries the Ally Waste mark from `public/ally-logo.svg`; no maker's marks.

three.js (MIT) is a dependency; Junk Run uses version 0.186.1, installed as `three-junk`.
