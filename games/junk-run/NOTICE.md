# Notice

## Code

`tools/district-lib.mjs`, `src/ground.js` and the container layout in `src/district-format.js` port small pieces of
[slop-sanfrancisco](https://github.com/unable12/slop-sanfrancisco) (commit `bdd5d37`): the SFB1 container reader, the
`sf-terrain` and `sf-buildings` field layout, the `GEO.roadGraph` link layout and bilinear height sampling. That code is
used under the MIT License:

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

`src/data/district.bin.gz` is cut by `tools/extract-district.mjs` from slop-sanfrancisco's processed data, which
combines:

- City and County of San Francisco open data (DataSF): street centrelines, curbs and islands, sidewalk widths,
  building footprints with lidar heights, parks. Public Domain Dedication and License (PDDL) / CC0.
- USGS 3D Elevation Program 1 m DEM: a US government work in the public domain.
- © OpenStreetMap contributors: the source road graph checks one-way direction against OSM tags. The district file is
  therefore treated as a Derivative Database under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  It is offered under the ODbL; the extractor and its inputs are named above so it can be rebuilt.

The game shows "© OpenStreetMap contributors" linked to https://www.openstreetmap.org/copyright on screen at all times.
