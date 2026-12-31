# Design

## Context

`src/content/dataset.ts` currently defines both Tiled map contracts inline as tiny street/sidewalk grids (`20×12` downtown, `24×14` uptown). `public/assets/maps/*.tmj` mirror those contracts and are validated by `validateDistrictMap`; `CollisionLayers` and `WorldScene` already use map dimensions/bounds, so larger maps require no camera or collision algorithm changes. The existing `tileset-16` atlas has 64 tiles including brick walls, windows, doors, storefronts, awnings, signs, roofs, chimneys, marble/gold trim, fountains, park paths, benches, fences, trees, lamps, water, alleys, dumpsters, crate stacks, graffiti, hazard stripes, and neon/candy decorations.

## Goals / Non-Goals

**Goals:**

- Make both districts roughly 4–5× larger by area while keeping `16×16` tiles and the exact embedded-tileset contract.
- Populate maps with readable city blocks: buildings, roads, sidewalks, parks, plazas, alleys, and props.
- Guarantee markers/spawn stay at their existing coordinates on walkable tiles, all markers are reachable, and all walkable tiles form one connected component.
- Make `.tmj` files and dataset map contracts generated from one source to prevent drift.

**Non-Goals:**

- No new tile art/PNG or tileset metadata changes; reuse existing 64 placeholder tiles.
- No new NPCs, items, suppliers, charities, districts, or map object marker types.
- No camera zoom/scroll behavior changes (existing camera already follows the player within district bounds).
- No save schema or content version change; positions remain valid and IDs unchanged.
- No interior/enterable buildings; buildings are visible solid top-down footprints.

## Decisions

### 1. Dimensions and bounds

| District | Old tiles / px | New tiles / px | Area multiple |
| --- | --- | --- | --- |
| `downtown` | `20×12` / `320×192` | `44×26` / `704×416` | `4.77×` |
| `uptown` | `24×14` / `384×224` | `52×30` / `832×480` | `4.64×` |

Spawns, interactive markers, and marker order stay unchanged (`downtown`: spawn `(80,96)`, Mara `(112,96)`, supplier `(160,96)`, charity `(208,96)`; `uptown`: spawn `(96,112)`, Jules `(128,112)`, supplier `(176,112)`, charity `(224,112)`). Existing save positions, travel spawn tests, and E2E movement anchors therefore continue to work.

### 2. Generator and map layout

`scripts/generate-district-maps.mjs` builds both `TiledMapContract` objects deterministically and writes:
- `public/assets/maps/downtown.tmj`
- `public/assets/maps/uptown.tmj`
- `src/content/district-maps.ts` (typed map contract exports imported/re-exported by `src/content/dataset.ts`)

`package.json` exposes `generate:maps`. The generator uses only Node built-ins (`node:fs`, `node:path`) and deterministic arithmetic—no randomness or timestamps—so repeated runs produce identical files.

Layout structure:
- Street base fills the canvas; each district has a road ring/border and a grid of sidewalk blocks (three columns × three rows) separated by two-tile roads.
- Roads get deterministic manholes, drains, puddles, discarded candy, lane arrows, and vertical crosswalk tiles.
- Blocks get deterministic sidewalk detail tiles, then buildings/parks/plazas drawn on top.
- Buildings use multi-row footprints: roof/chimney rows, a facade/window/awning/sign row, and a ground-floor row with doors/storefronts or arched windows/gold trim. Every building footprint tile is solid in the collision layer.
- Downtown focuses on brick/shop/warehouse/civic buildings, a central marble plaza with fountain/clock, a park with pond and trees, and alley yards with dumpsters/crates/graffiti/hazard tiles.
- Uptown focuses on marble/gold buildings, a marble garden fountain plaza, a candy promenade, a pond park, a civic hall with neon/star/clock forecourt, and a service alley.
- Park/plaza props (trees, benches, bushes, flowerbeds, water, fountain, lamps, dumps/crates, clock) are solid where they occupy physical space; paths and building-adjacent sidewalks remain walkable.

Collision safety:
- All marker and spawn tiles are forced to non-solid walkable ground.
- Buildings/props never occupy the main marker walkway rows (`downtown` row 6 / y=96; `uptown` row 7 / y=112) in the starting blocks.
- Existing intentional solid anchors `(1,1)` and `(18,10)` in Downtown and `(1,1)`/`(22,12)` in Uptown stay solid so existing collision tests and behavior remain meaningful.

### 3. Validation, tests, and docs

- `validateContent` already enforces bounds = map dimensions × 16, marker bounds/references, spawn marker match, embedded tileset metadata, layer dimensions, and spawn walkability; larger maps pass with no validator changes.
- New `tests/content/tiled-map.test.ts` assertions:
  - Area multiples are within `4..5×` of old maps.
  - Both maps contain >=30 distinct ground GIDs, shared building/road features, and district-specific landmarks; solid tile counts/ratios are substantial.
  - All walkable tiles and all markers are in one connected component reachable from spawn (BFS over the collision grid).
- Existing tests update only hardcoded old dimensions/bounds/out-of-bounds coordinates; marker coordinate tests remain unchanged.
- `docs/architecture.md` maps/AC23/testing/delivery sections, `README.md`, `NOTES.md`, `AGENTS.md`, and QA checklist update to the new dimensions/buildings and add AC23 for expanded maps.

## Risks / Trade-offs

- **Larger tile arrays (~1,144 and ~1,560 cells per layer)** → JSON files grow to ~28–37 KB; validation/tests remain fast and no runtime streaming changes are needed.
- **Buildings are visual solid footprints, not enterable interiors** → avoids new map object classes/scenes while still adding dense city landmarks; future enterable buildings would extend object markers separately.
- **Larger maps make walk distances longer** → spawn/marker coordinates stay unchanged near the starting area and all walkable tiles remain connected; E2E anchors remain valid.
- **Generated TS/JSON drift** → generator writes both from one layout and tests compare shipped `.tmj` to dataset contracts; `npm run generate:maps` regenerates them.
- **No browser binary/Docker in agent container** → map rendering/visual polish remains host/manual QA; automated validation covers parity, collisions, connectivity, bounds, and build.

## Migration Plan

No save migration: map IDs, spawn points, and state shapes are unchanged; existing saved positions remain inside the expanded bounds and old collision-only points are either still valid or sanitized by existing load fallback. Content version remains `1.4.0` because no content IDs/balance/schema changed. Rollback replaces map files/dataset bounds/tests/docs; no storage migration exists.

## Open Questions

None blocking. Future map expansions can add more blocks, enterable building object markers, or real tileset PNG art without changing this generator structure.
