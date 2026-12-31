# Proposal

## Why

The expanded city maps render many detailed buildings, but their doors are currently pure collision scenery. The player can talk to NPCs, use suppliers, donate, inspect landmarks, and rest, yet cannot enter any building. Adding enterable buildings with generated interior maps and persisted enter/exit state gives the city a meaningful exploration layer without adding combat or new NPC systems.

## What Changes

- Add `BuildingId` branding and `BuildingDefinition` content (`name`, `districtId`, `exteriorPosition`, `prompt`, `description`, `interiorTilemapKey`, `interiorBounds`, `interiorSpawn`, `interiorExit`, `exitPrompt`) plus `district.buildingIds` membership.
- Add four enterable buildings (two per district), each with a deterministic generated interior `.tmj` map and `src/content/building-maps.ts` contracts:
  - Downtown: `downtown-sweet-spot` (Sweet Spot Candy Shop) and `downtown-civic-hall` (Downtown Civic Hall).
  - Uptown: `uptown-confectionery` (Uptown Confectionery) and `uptown-marble-gallery` (Uptown Marble Gallery).
- Extend Tiled `objects` marker contract with `building` markers at walkable sidewalk tiles in front of the corresponding doors; validate building/district/map membership, marker position match, exterior walkability, interior bounds/spawn/exit walkability, and interior layers/tileset.
- Bump `CONTENT_VERSION` to `1.6.0`.
- Add `PlayerState.interiorId?: BuildingId` (`districtId` remains the exterior district), save schema version `5`, and content-aware/no-op `migrateV4ToV5` so older saves load outside buildings; `validateGameState`/`sanitizeLoadedPosition` validate/restore building membership and interior positions.
- Add deterministic playing-only `ENTER_BUILDING { buildingId }` / `EXIT_BUILDING {}` commands and `BuildingEntered` / `BuildingExited` events. Entry sets interior position/spawn facing up; exit returns to the building's walkable exterior point facing down; both consume no time, RNG, or money. `TRAVEL_TO_DISTRICT` clears any active interior.
- Add `buildInteriorWorld` and interior loading in `WorldScene` (interior map/collision/targets/camera bounds, no new sprites), building/exit targets in the world interaction controller, `UIScene` entry/exit dispatch/toasts/audio, HUD building name while inside, and preload of every interior map via relative URLs.
- Add content/map/world/core/migration/selector/UI tests and a Playwright spec for entering/exiting a building, plus docs/QA/AC25.
- No new dependencies or Docker/Compose changes.

## Capabilities

### New Capabilities

- `building-interiors`: enterable building content/interior map validation, `building` markers, deterministic enter/exit transitions, interior world loading, persisted interior location, and regression-safe save migration.

### Modified Capabilities

None (existing city maps, NPCs, travel pricing, modal precedence, and content IDs remain unchanged; schema v5 adds an optional interior location that old saves omit).

## Impact

- **Core/content:** `types/ids.ts`, `content/content-schemas.ts`, `content/ContentRegistry.ts`, `content/validate-content.ts`, `content/map-validation.ts`, `state/GameState.ts`, `state/SaveEnvelope.ts`, `commands/Command.ts`, `commands/command-catalog.ts`, `events/GameEvent.ts`, `events/event-catalog.ts`, `engine/transition.ts`, `engine/validate-loaded-state.ts`, `systems/building-system.ts`, `systems/travel-system.ts`, `save/migrations/migration-registry.ts`, `src/content/dataset.ts`, `src/content/content-version.ts`, generated `src/content/district-maps.ts` / `src/content/building-maps.ts` and `public/assets/maps/*.tmj`, `scripts/generate-district-maps.mjs`.
- **Game/UI:** `src/game/world/map-markers.ts`, `src/game/world/district-world.ts`, `src/game/world/interior-world.ts`, `src/game/world/MapLoader.ts`, `src/game/world/InteractionController.ts`, `src/game/scenes/PreloadScene.ts`, `src/game/scenes/WorldScene.ts`, `src/game/scenes/UIScene.ts`, `src/ui/selectors/risk-selectors.ts`.
- **Tests/docs:** content/map/render/world/core/migration/selector/UI tests plus Playwright `buildings.spec.ts`; `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, `docs/qa/vertical-slice-checklist.md`, `docs/qa/browser-automation.md`.
- **Environment Impact:** No new packages, system libraries, services, ports, volumes, tmpfs mounts, or environment variables. `Dockerfile` and `docker-compose.yml` remain unchanged; Docker and live browser QA remain skipped/pending where unavailable.
