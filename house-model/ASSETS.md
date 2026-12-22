# Assets

Everything the app shows that is a photo, scan, texture, model or library, where it came from, and its license.
**Every item in the app allows commercial use. None of them cost money.**

## Photos and scans

All from Poly Haven, license **CC0** (public domain: commercial use allowed, no credit required).
Poly Haven states this in its own terms: "3D assets themselves are published under the CC0 license" and
"CC0 assets carry no attribution requirement whatsoever"
(github.com/Poly-Haven/Public-API, `ToS.md`, read 22 Dec 2026).

| Files | Used for | Original | Changes |
|---|---|---|---|
| `public/photo/stone-arrowhead.webp`, `stone-arrowhead-n.webp` | Arrowhead stone walls | [Castle Wall Varriation](https://polyhaven.com/a/castle_wall_varriation) | re-laid into a larger pattern that hides the repeat, recolored to a warm gray (`tools/bake-stone.py`) |
| `public/photo/slate.webp`, `slate-n.webp` | Arrowhead roof | [Grey Roof 01](https://polyhaven.com/a/grey_roof_01) | recompressed |
| `public/photo/drive.webp`, `drive-n.webp` | driveway | [Gravel Concrete](https://polyhaven.com/a/gravel_concrete) | resized |
| `public/photo/sky-golden.webp` | sky at golden hour | [Kloppenheim 06 (Pure Sky)](https://polyhaven.com/a/kloppenheim_06_puresky) | cropped, converted |
| `public/nature/bark-color.jpg`, `bark-normal.jpg` | tree bark | [Bark Brown 02](https://polyhaven.com/a/bark_brown_02) | resized |

## Models

| Files | Used for | Source | License |
|---|---|---|---|
| `public/nature/oak-*.bin`, `ash-a.bin` | trunk, branch and leaf positions of the oaks and ash | generated with [EZ-Tree](https://github.com/dgreenheck/ez-tree) 1.1.0 by Daniel Greenheck (`tools/bake-trees.cjs`) | MIT: commercial use allowed, keep the notice below |

There are no downloaded furniture, plant or building models. The house, furniture, shrubs, flowers, grass and
cedars are built by this project's own code.

## Made for this project

| Files | How |
|---|---|
| `public/nature/oak.webp`, `ash.webp`, `cedar.webp` | leaf pictures drawn from scratch by `tools/draw-leaves.py` |
| wood, siding, brick, fabric, tile, water, terrain | drawn by code while the page loads (`src/app/materials.js`, `shaders.js`) |

## Code libraries

| Library | License |
|---|---|
| [three.js](https://github.com/mrdoob/three.js) 0.170 (3D engine) | MIT |
| [Vite](https://github.com/vitejs/vite) 6 (build tool, not part of the app) | MIT |

Text uses the fonts already on the viewer's computer. No font files are included.

## Replaced or left out

| Item | Why |
|---|---|
| EZ-Tree's oak, ash and pine leaf pictures | the package is MIT, but nothing says who made the pictures. Replaced with our own drawings |
| EZ-Tree's copy of the bark photos | replaced with the original from Poly Haven |
| The owner's reference pictures in `references/` | supplied by the owner for comparison only. Origin unknown, so they are never shown in the app and are not uploaded to GitHub |

## Notice required by the MIT license

EZ-Tree: Copyright (c) 2024 Daniel Greenheck. three.js: Copyright © 2010-2024 three.js authors.
Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice and
this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED
"AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
