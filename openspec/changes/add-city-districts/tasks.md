# Tasks

## 1. Uptown content and Tiled map

- [ ] 1.1 Add `public/assets/maps/uptown.tmj` and its matching dataset map contract in `src/content/dataset.ts` with embedded `tileset-16` metadata, `ground`/`collision`/`objects` layers, a valid 24×14 layout, and `spawn`/`npc`/`supplier`/`charity` markers for `uptown`; verify map-contract tests and `downtown.tmj`/`uptown.tmj` parity checks pass.
- [ ] 1.2 Add `uptown` district definition (bounds/spawn/radius, multipliers `1.25`/`1.2`, demand `0.05`), candy `salted-caramel` (`basePrice 9`, `baseRisk 2`, tags `rich`/`sweet`), NPC `jules` with dialogue tree (`Sell candy`, `Talk`, `Leave`), supplier `uptown-supplier`, charity `uptown-charity`, and bump `CONTENT_VERSION` to `1.1.0`; verify content validation tests pass and the new IDs resolve.
- [ ] 1.3 Extend content/map validation tests for `uptown` rejection cases (missing layers, external tileset, wrong metadata, invalid marker classes, bad `contentId`, marker bounds) and a shipped two-district validation test; verify `npm run test -- tests/content` passes.
- [ ] 1.4 Add `travelTimeCostMinutes` to `BalanceConfig` schema/validation (nonnegative integer default `30`) and balance defaults; verify schema tests reject invalid values and accept the shipped config.

## 2. Deterministic travel command and events

- [ ] 2.1 Add `TRAVEL_TO_DISTRICT` command type/catalog, `DistrictTraveled` event/type catalog, and time-cost mapping; verify typecheck and event/command catalog tests pass.
- [ ] 2.2 Implement the travel transition handler: playing-only, existing destination, non-same-district validation; set district/spawn/facing down, mark visited, advance time by `travelTimeCostMinutes`, emit `DistrictTraveled` + `ClockAdvanced`, consume no RNG; verify unit tests for success, unknown/same district, blocked encounter/arrest, RNG isolation, time, and day rollover.
- [ ] 2.3 Add deterministic replay/autosave integration tests covering travel, travel across midnight/day increment, and invalid travel leaving state/RNG/time unchanged; verify integration tests pass.

## 3. Save schema version 2 migration

- [ ] 3.1 Bump `CURRENT_SCHEMA_VERSION` to `2` and extend the migration registry/SaveManager context so migrations can read the active `ContentRegistry`; verify migration registry tests and typechecks pass.
- [ ] 3.2 Register the default `1 → 2` migration that backfills missing runtime entries for every content district, NPC, and channel while preserving existing state/RNG/progress; verify a real v1 fixture (without `uptown`/`jules`) loads and imports as v2 with unvisited Uptown and default NPC/channel runtime values.
- [ ] 3.3 Update envelope/fixture helpers and existing migration/import/export tests for schema version 2, retaining corrupt/future-version rejection; verify autosave, import target-slot override, saveId preservation, and travel save/load restore all pass.

## 4. Multi-map preload and WorldScene switching

- [ ] 4.1 Replace hardcoded single-map loading with a pure district-map URL helper and preload every configured district map relative to the build; verify helper unit tests and build output contains both `.tmj` assets with relative references.
- [ ] 4.2 Refactor `WorldScene` to build/rebuild the active district map, collision layers, player/NPC/supplier/charity entities, interaction targets, camera bounds, and prompts from state/content; verify pure map/marker/collision tests and typecheck pass.
- [ ] 4.3 Wire world refresh after new game/load/travel so a travel to `uptown` renders Uptown at its spawn point, updates HUD district, and disposes stale listeners/targets; verify store/world helper tests and build pass (live browser visual check noted as host QA if unavailable).
- [ ] 4.4 Update placeholder textures/entity lookup if needed for the new NPC/candy/content and verify existing movement/collision/input/interaction tests continue to pass.

## 5. City Map screen and pause integration

- [ ] 5.1 Add City Map selector/view-model logic (district order, current/visited flags, travel availability, formatted travel time) and unit tests; verify selectors exclude unrelated state and tests pass.
- [ ] 5.2 Build `CityMapScreen` with district rows, current/visited indicators, travel confirm/cancel, focus/keyboard/mouse behavior, and inline error handling using existing widgets/modal stack; verify controller/selector/input tests pass.
- [ ] 5.3 Add `City Map` to the pause menu, wire travel dispatch through `UIScene` (close City Map and Pause only on success, keep open/show error on rejection, Escape returns to Pause), and add travel toast/audio feedback; verify input-precedence/modal tests and unit tests pass.
- [ ] 5.4 Ensure saving/loading inside Uptown persists district/spawn/visited and that HUD/title continue flows show the current district; verify save/reload and UI selector tests pass.

## 6. Integration, documentation, and release verification

- [ ] 6.1 Review/update `docs/architecture.md`, `NOTES.md`, `README.md`, `AGENTS.md`, and `docs/qa/vertical-slice-checklist.md` for the second district, City Map flow, travel cost/time, schema v2 migration, and host/manual QA limits; verify documented commands match `package.json` and docs contain no stale single-district claims.
- [ ] 6.2 Confirm no new dependencies/system requirements were added and that `Dockerfile`/`docker-compose.yml` remain valid/aligned; record Docker-level verification skipped when `docker` is unavailable (static review and Node checks only).
- [ ] 6.3 Run `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, and `npx openspec validate add-city-districts --strict`; verify all succeed and record skipped host/browser manual checks.

## Workflow follow-up

- Archive this change after review and before implementation of later city/features work.
- Keep the content version and save schema migration documented for future content expansions.
