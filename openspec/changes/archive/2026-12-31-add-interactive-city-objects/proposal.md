# Proposal

## Why

The expanded city maps now contain benches, fountains, clocks, buildings, parks, plazas, and alleys, but the player can only interact with NPCs, suppliers, and charities. Benches and landmarks are pure scenery, so exploration of the larger city has no discoverable object interactions. Adding map object markers and content-defined city objects makes the city environment interactive while reusing existing deterministic rules (`REST_OR_ADVANCE_TIME` for bench resting and modal inspection for landmarks).

## What Changes

- Add `CityObjectId` branding and `CityObjectDefinition` content (`id`, `name`, `prompt`, `description`, `action: 'inspect' | 'rest'`) with `cityObjects` in `ContentDataset`, `ContentRegistry` getters/listers, validation, and `DistrictDefinition.cityObjectIds`.
- Bump `CONTENT_VERSION` to `1.5.0` (new content objects; no save schema bump).
- Add eight city objects across the two districts:
  - Downtown: `downtown-plaza-bench` (`rest`), `downtown-park-bench` (`rest`), `downtown-plaza-fountain` (`inspect`), `downtown-plaza-clock` (`inspect`).
  - Uptown: `uptown-garden-bench` (`rest`), `uptown-pond-bench` (`rest`), `uptown-garden-fountain` (`inspect`), `uptown-civic-clock` (`inspect`).
- Extend the Tiled `objects` marker contract to accept `object` markers with `contentId` referencing a city object; validate known IDs, district membership, duplicates, bounds, and map/marker reachability. Update the deterministic map generator (`npm run generate:maps`) and regenerate both `.tmj` maps/dataset contracts with object markers placed at visible benches/fountains/clocks.
- Extend world marker extraction (`WorldMarkers.cityObjects`), district-world target construction (`type: 'object'`, prompt from content), and `UIScene` interaction routing for `object` targets.
- Add pure `src/ui/selectors/city-object-selectors.ts` and `CityObjectScreen` (`cityObject` modal):
  - `inspect` objects show their description and a Close action.
  - `rest` objects show the description plus a clock preview for `restTimeCostMinutes` (`60` min by default), dispatch existing `REST_OR_ADVANCE_TIME` through `GameStore`/`GameSession` (no new core command, no RNG; triggers existing day-rollover upkeep/autosave and passive heat decay), close on success, show inline errors and stay open on failure.
  - Escape/cancel closes the modal back to the world; no new global hotkey or input-precedence rule.
- Add content validation, map marker/world/selector/screen/e2e-list tests and update docs/QA (including AC24). No dependencies or Docker/Compose changes.

## Capabilities

### New Capabilities

- `city-objects`: content-defined interactive city objects, `object` map markers, district membership/validation, world prompts/targets, inspect/rest modal interactions, and rest time/gameplay integration.

### Modified Capabilities

None (save schema, content IDs/balance rules, movement, and modal precedence remain unchanged; content version only bumps for the new definitions).

## Impact

- **Core/content:** `types/ids.ts`, `content/content-schemas.ts`, `content/ContentRegistry.ts`, `content/validate-content.ts`, `content/map-validation.ts`, `src/content/dataset.ts`, `src/content/content-version.ts`, generated `src/content/district-maps.ts` and `public/assets/maps/*.tmj`, `scripts/generate-district-maps.mjs`.
- **Game/UI:** `src/game/world/map-markers.ts`, `src/game/world/district-world.ts`, `src/ui/ModalStack.ts`, `src/ui/selectors/city-object-selectors.ts`, `src/ui/screens/CityObjectScreen.ts`, `src/game/scenes/UIScene.ts`.
- **Tests/docs:** content/map/validation/world/selector/screen/E2E-list tests; `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, `docs/qa/vertical-slice-checklist.md`, `docs/qa/browser-automation.md`.
- **Environment Impact:** No new npm packages, system libraries, services, ports, volumes, tmpfs mounts, or environment variables. `Dockerfile` and `docker-compose.yml` remain unchanged; Docker-level and live visual/browser QA remain skipped/pending where unavailable.
