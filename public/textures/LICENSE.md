# Environmental texture credits

The following 1024 × 1024 photographic scans are by Poly Haven contributors,
distributed under **CC0 1.0 Universal** (public domain):

- `sand-diff.webp`, `sand-nor_gl.webp`: [Sand 01](https://polyhaven.com/a/sand_01)
- `rock-diff.webp`, `rock-nor_gl.webp`: [Aerial Rocks 02](https://polyhaven.com/a/aerial_rocks_02)

Converted from the original JPEG scans to WebP for delivery (85% color / 94% normal).

Source: https://polyhaven.com • License: https://polyhaven.com/license

Additional Poly Haven CC0 scans used by the material upgrade:

- `limestone-*`: [Rock Pitted Mossy](https://polyhaven.com/a/rock_pitted_mossy), 2K base colour and OpenGL normal, 1K packed AO/roughness/metallic.
  `*-mobile.webp` variants are downsampled to 1K from these same scans.
- `wood-*`: [Weathered Brown Planks](https://polyhaven.com/a/weathered_brown_planks), 1K.
- `iron-*`: [Rusty Metal](https://polyhaven.com/a/rusty_metal), 1K.
- `coral-*`: [Coral Gravel](https://polyhaven.com/a/coral_gravel), 1K. Used for mineral microstructure beneath the colony pigment; this is not a scan of living coral.
- `sand-arm.webp`: packed AO/roughness/metallic from Sand 01, 1K.
- `palm-diff.webp`, `palm-nor_gl.webp`, `palm-arm.webp`: [Palm Tree Bark](https://polyhaven.com/a/palm_tree_bark), 1K. CC0 photographic bark maps; original URLs are retained in `island-sources.json`. Reproduce with `node scripts/prepare-island-assets.mjs` (requires Pillow).

`material-sources.json` retains the exact original download URLs and map roles.
`scripts/prepare-materials.mjs` reproduces these downloads and optimized WebP
conversions with Node and Pillow. No remote material service is used at runtime.
No displacement maps are shipped: terrain and rock relief are geometry; fine
surface detail uses normal maps. Biological leaf veins are procedural.

All geometry, animation, leaf textures, and water shaders are constructed in source.
