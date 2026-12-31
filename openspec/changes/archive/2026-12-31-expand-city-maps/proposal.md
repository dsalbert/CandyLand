# Proposal

## Why

Both playable districts are currently tiny: `downtown` is only `20×12` tiles (`320×192` px) and `uptown` is `24×14` tiles (`384×224` px), barely larger than the `320×180` logical world camera. Players can see most of a district immediately, buildings exist only as a few scattered tiles, and the city feels empty rather than like a place to explore. The existing `tileset-16` placeholder atlas already contains brick walls, windows, doors, storefronts, awnings, signs, roofs, chimneys, parks, water, plazas, and alley props, but the shipped maps do not use them.

## What Changes

- Grow `downtown` from `20×12` to `44×26` tiles (`704×416` px, `4.77×` area) and `uptown` from `24×14` to `52×30` tiles (`832×480` px, `4.64×` area), keeping `16×16` tiles and the embedded `tileset-16` contract unchanged.
- Add a deterministic map generator (`scripts/generate-district-maps.mjs`) that builds both district layouts and writes matching `public/assets/maps/downtown.tmj`, `public/assets/maps/uptown.tmj`, and `src/content/district-maps.ts` map contracts. Add an npm script `generate:maps`.
- Fill both districts with visible city fabric:
  - Blocks of sidewalk separated by two-tile roads, intersections, lane arrows, crosswalks, manholes, drains, puddles, and discarded candy.
  - Multi-tile buildings with roofs/chimneys, brick or marble walls, windows, arched windows, doors, storefronts, awnings, signs, banners, and neon details; building footprints are solid collision tiles.
  - Downtown landmarks: shop row around spawn, central marble plaza with fountain and clock, warehouse/alley yards with dumpsters/crates/graffiti, neighborhood park with pond, trees, benches, flowerbeds, and civic hall forecourt.
  - Uptown landmarks: marble/gold storefront row, marble garden plaza with fountain, candy promenade, park with ponds and paths, civic/judicial hall with neon/clock forecourt, and market/service alley.
- Keep existing gameplay anchors unchanged for save/QA compatibility: `downtown` spawn `(80, 96)` with Mara `(112, 96)`, Candy Wholesaler `(160, 96)`, City Charity `(208, 96)`; `uptown` spawn `(96, 112)` with Jules `(128, 112)`, Uptown Supplier `(176, 112)`, Uptown Charity `(224, 112)`. All markers and every walkable tile remain reachable from spawn.
- Update district bounds in `src/content/dataset.ts` to match the new map dimensions and add map content/connectivity tests. No new content IDs, balance values, save schema, or content version bump are needed because map geometry is map-contract data whose IDs and state shape are unchanged.
- Update `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, and `docs/qa/vertical-slice-checklist.md` (including AC23) for the larger city maps.

## Capabilities

### New Capabilities

- `city-maps`: expanded district map dimensions, buildings/landmarks/roads/parks/plazas/alleys tile content, solid collision footprints with full walkable connectivity, and regenerable map-contract parity.

### Modified Capabilities

None (existing world-exploration, content validation, and save contracts are preserved; existing acceptance criteria remain valid).

## Impact

- **Maps/content:** `public/assets/maps/downtown.tmj`, `public/assets/maps/uptown.tmj`, new `src/content/district-maps.ts`, `src/content/dataset.ts` (bounds/imports), `scripts/generate-district-maps.mjs`, `package.json` (`generate:maps` script).
- **Tests:** `tests/content/tiled-map.test.ts` (new dimensions, buildings/landmarks, 4–5× area, full connectivity/reachability), `tests/content/content-validation.test.ts`, `tests/game/district-world.test.ts` (bounds/collision), and affected map expectation updates.
- **Docs:** `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, `docs/qa/vertical-slice-checklist.md`.
- **Environment Impact:** No new npm packages, system libraries, services, ports, volumes, tmpfs mounts, or environment variables. `Dockerfile` and `docker-compose.yml` remain unchanged; Docker-level verification is skipped in the agent container because the `docker` CLI is unavailable. Host visual/manual map QA remains pending where no browser binary is available.
