# FIHH9 — Below the Surface

A developer portfolio inside a continuous, vertically explored Three.js ocean.
React, TypeScript, Vite, Three.js, and `three-mesh-bvh` for exact terrain grounding.

Now opens above a tropical island and descends through the actual waterline.
Implementation, final measurements, visual evidence and limits:
[`artifacts/WORLD.md`](artifacts/WORLD.md). The earlier island pass and its older
measurements remain archived in [`artifacts/ISLAND.md`](artifacts/ISLAND.md).
Open [`artifacts/WORLD-REVIEW.html`](artifacts/WORLD-REVIEW.html) for a clickable
desktop/mobile visual review, including the former Y=-43 cutoff.

## Run

```sh
npm install
npm run dev
npm run build
npm run preview
npm run lint
```

## Edit the portfolio

- `src/content.ts`: identity, biography, exact personal interests, current interests, project categories, stack, and opportunities.
- `PROFILE.contact`: deliberately `null` until a real contact route is provided. Set `{ href, label }` to enable a direct CTA. No invented address or social account.
- `src/App.tsx`: semantic chapters and the one verified project, this portfolio. No other repositories or project history were supplied.
- `src/App.css`: locally hosted typography, responsive layouts, editorial UI, accessible controls.

## The descent

`src/dive.ts` defines five chapter depths: surface, reef, deep blue, twilight, abyss.
A single passive native scroll listener maps chapter anchors to a normalized depth.
The Three.js engine damps this target and sets **Y = 10 − progress × 130**.
The real ocean surface is Y=0, so the camera starts ten units above the lagoon
and ends at Y=-120. Waterline lighting blends across a 0.9-unit boundary.
Camera X and Z stay fixed throughout the descent; pointer input only adjusts the gaze.
The depth readout reflects the actual damped camera progress, not an independent slider.
No wheel interception, scroll locking, or competing scroll library.

## Ocean architecture

- `src/ocean.ts`: forward rendering, air/water lighting/fog, GPU-animated particles, lifecycle, conservative adaptive resolution, and development diagnostics. No bloom/composer chain.
- `src/bathymetry.ts`: shared Y=0 waves, noncircular shoreline, sloping submerged ridge, eroded escarpment/valley height fields, and marine exclusion constraints. Rendering and creature boundaries use the same world coordinates.
- `src/island.ts`: one indexed beach-to-foundation mesh extending into the distant seabed, eight curved bark-textured palms, pinnate fronds with individual leaflets, rooted vegetation, coconuts, flowers, birds, branching corals and foliose reef colonies. No depth-based island visibility switch.
- `src/landscape.ts`: four distant coastal massifs, continuous reef valley and side escarpments, grounded kelp/sea-fan gardens, eroded grotto arch and a buried ceremonial causeway. World geometry stays present during descent.
- `src/coast.ts`: procedural sky/cumulus, animated Y=0 lagoon, shoreline foam, Fresnel response, mirrored-camera reflections and a separate transmitted scene/depth buffer. Reflection targets are 1024px desktop / 640px mobile, throttled to approximately 29Hz / 17Hz, only above water. Transmission renders every frame above Y=-35; water then composites distorted scene color with depth-based absorption. Optical camera layers skip underwater-only draws in air reflections and avoid drawing them a second time behind opaque above-water transmission. Both layers remain enabled during the wave crossing. No island mesh is removed or depth-hidden. This is an additional scene pass, not ray-traced Snell-law refraction or volumetric clouds.
- `src/habitat.ts`: eight ecological bands anchored into the persistent escarpments, plus seabed meadows and discoveries. Surface-normal raycast attachment supports coral, sponges, anemones, grass and holdfast-rooted kelp. The seabed has stave-built chests, coins, amphorae, broken colonnade, hull ribs/planks, an anchor and a rock opening. Chapter-based terrain hiding and the old row of repeated background pillars have been removed.
- `src/creatures.ts`: eighteen instanced species-inspired schools (1,428 fish at full desktop density; 857 on mobile), near/far geometry, spatial-hash schooling, slower distant simulation, GPU tail/fin swimming and velocity-derived orientation. Conservative animal spheres stay below the minimum wave height, outside the island and clear of the shared reef terrain. Large animals include two whales on background crossings, manta, turtle, dolphins and jellyfish, with articulated fins/flukes.
- `src/lib/`: seeded terrain noise, procedural leaf veins, local CC0 PBR limestone/sand/wood/corroded-iron/coral-gravel maps. Limestone uses world-space triplanar base/normal/roughness/AO sampling instead of stretched planar UVs.

Animals are procedural models, not scanned assets. Lighting and scattering are artistic real-time approximations, not physically simulated volumetrics. The scene has no external runtime requests. Texture licenses live in `public/textures/LICENSE.md`; font OFL licenses in `public/fonts/`.

## Performance and accessibility

The ocean is lazy-loaded separately from the interface. Shared GPU resources are collected for disposal; inactive fish LOD geometry is also released. Detailed geometry is retained throughout the world; normal frustum culling, instancing and fish LOD still apply. Small devices retain all eighteen schools with fewer instances. A single bounded resolution adjustment is reserved for sustained slow rendering; no automatic fish-density reduction is used. Desktop has one 2048px PCF directional shadow map, updated after 0.4 world units of descent and periodically for swaying palms; mobile disables it. A small prefiltered procedural environment supplements the planar reflection. Pause and hidden-document states stop rendering. Paused scrolling still updates the view. Reduced motion starts paused, including instant navigation. React depth state changes only when the displayed integer changes. Text and navigation remain available without WebGL.

The floating glass navigation hides on scroll movement, resets an 850ms idle timer on each subsequent movement, and returns after the pause. Keyboard focus reveals it even while scrolling. Listeners, animation frames and the idle timer are released on unmount; reduced motion disables its transitions.

Development canvas data attributes expose frame median/p95, draw calls, triangles, geometry/texture counts, geometry-buffer bytes, approximate uncompressed texture bytes (not measured VRAM), quality, attachment counts, whale transforms and actual camera coordinates. GPU execution time is not measured by these counters; render submission timing is CPU-side only.

## Verification

`scripts/verify-browser.mjs` checks real Edge/Chromium desktop, tablet, 390px and 320px layouts, downward and reverse Y movement, invariant X/Z, exact content, pause/resume, project disclosure, errors and failed responses, reduced motion, keyboard navigation, and a missing-WebGL fallback. It saves screenshots and results to `artifacts/`.

Use an external Playwright installation, without adding it to the application:

```sh
node scripts/verify-browser.mjs
node scripts/verify-world.mjs
node scripts/verify-stability.mjs
node scripts/profile-world.mjs rebuilt-world
node scripts/verify-realism.mjs
```

Set `PLAYWRIGHT_MODULE` to an absolute `file:///.../playwright/index.mjs` if needed. `BROWSER_CHANNEL` defaults to `msedge`; `TEST_URL` defaults to `http://127.0.0.1:5173`. Observed headless FPS is a test-machine sample, not a physical-device performance guarantee.

`verify-world.mjs` captures fifteen intermediate depths on desktop/mobile, including Y=-42/-43/-44 around the former island cutoff, then sweeps native scrolling continuously in both directions. It checks mesh identity/visibility, fixed camera X/Z and marine clearance. A 450-second phase sweep of the production creature updater also checks finite matrices and independently queries the rendered island's triangle BVH for animal-sphere overlaps. `inspect-island.mjs` checks whale travel/heading/fluke movement, alternate geometry angles, and exact pixel equivalence with redundant underwater draws included/excluded. `profile-world.mjs` records per-zone requestAnimationFrame timing, render counters, JS heap samples and a separate CPU profile; set `PROFILE_MOBILE=1` for a 390px viewport. These are test-machine observations, not controlled cross-device benchmarks. UI-hidden screenshots are review artifacts only.

`verify-realism.mjs` captures both normal UI and unobstructed world views at all five depths on desktop and 390px mobile. It checks idle-timer resetting, keyboard reveal, fixed camera X/Z, reverse ascent, no horizontal overflow, reduced-motion freezing, attachment diagnostics, console errors and HTTP failures. This and `profile-world.mjs` accept `TEST_URL` for an alternate local preview port. The richer visual pass increases material memory; it is not presented as a performance improvement or as fully photorealistic scanned marine life.

With the production preview running on port 4173, `node scripts/verify-production.mjs` deliberately slows frame scheduling and checks that the built application lowers its actual canvas resolution. This tests the production quality policy, not the machine's native FPS. The seabed also uses subtle emissive anemone colonies and inexpensive local contact-occlusion decals; these are artistic lighting aids rather than real-time ray-traced shadows.
