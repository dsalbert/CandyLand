# Proposal

## Why

The vertical slice proves every core loop in one district, but CandyLand is designed around exploring a small two-district city. Adding a second district now exercises district-aware content, world-map switching, travel time/autosave, and save migration while the codebase and save format are still small.

## What Changes

- Add a second playable district, `uptown`, with its own embedded-tileset Tiled map (`public/assets/maps/uptown.tmj`), collision geometry, spawn point, distinct price/risk modifiers, and markers for a new NPC, supplier, and charity.
- Add new vertical-slice content: the `Salted Caramel` candy, NPC `Jules` with a dialogue tree (`Sell candy`, `Talk`, `Leave`), `uptown-supplier`, and `uptown-charity`; bump the content dataset version to `1.1.0`.
- Add the `TRAVEL_TO_DISTRICT` domain command with district validation, blocked travel outside `playing`, spawn placement, target `visited` flag, configured travel time cost, deterministic `DistrictTraveled` event, and no RNG consumption.
- Add `travelTimeCostMinutes` to the balance configuration and validation.
- Refactor map loading and the world scene to support multiple district maps, preload every configured district map using relative paths, and rebuild the map, entities, collision targets, and camera when the player changes districts.
- Add a City Map screen accessible from the pause menu listing every district with current-location and visited state; selecting a non-current district dispatches travel and returns to the world in the destination district.
- Bump the save schema from version `1` to `2` and register a content-aware migration that backfills runtime state for newly added districts, NPCs, and channels so existing saves load after content expansion.
- Update HUD/dialogue/world selectors and event feedback for travel, add unit/content/integration tests, sync docs/QA checklist, and leave live browser checks as host/manual QA.

## Capabilities

### New Capabilities

- `city-districts`: second-district content and Tiled map support, deterministic district travel, multi-map world scene switching, the City Map pause screen, and content-expansion save migration.

### Modified Capabilities

None. Existing capabilities remain compatible; the new requirements are additive and captured under `city-districts`.

## Impact

- **Core:** command/event catalogs, transition engine, time-cost lookup, balance/content schemas and validation, save schema version/migrations, initial-state/runtime-map backfill, and loaded-state validation.
- **Content/assets:** new `uptown` map contract and `.tmj`, new candy/NPC/dialogue/supplier/charity/district definitions, content version bump, and duplicate-safe map validation tests.
- **Game/UI:** Preload/World scene multi-map loading and rebuild behavior, pause menu City Map entry, new City Map screen/selector, travel dispatch/feedback, and HUD district updates.
- **Tests/docs:** content validation, travel command determinism/time/autosave, map switching helpers, city-map UI/selector, v1→v2 migration/import/export tests, QA checklist and architecture/README/NOTES/AGENTS updates.
- **Acceptance criteria:** extends AC1/AC2/AC3/AC4/AC12/AC14/AC16/AC17 coverage to a second district and adds city-map travel verification; AC1–AC18 remain passing.
- **Environment Impact:** No new npm/runtime/system dependencies or container configuration are expected. If implementation discovers a tooling need, update `Dockerfile` and `docker-compose.yml` in the same change. Docker and browser-level verification remain skipped in the agent container per `AGENTS.md`.
