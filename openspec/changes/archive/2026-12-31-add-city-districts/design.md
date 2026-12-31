# Design

## Context

See `proposal.md` — Why. The vertical slice currently has one district (`downtown`), one 20×12 Tiled map, one NPC (`mara`), one supplier, one charity, and one candy. `GameState` already stores `districts`, `npcs`, and `channels` runtime maps keyed by content IDs, and `WorldScene` currently hardcodes a single map key/URL. Save schema version 1 stores those runtime maps and `SaveManager` already supports migrations, but no default migration is registered. This change builds on those contracts without adding new runtime dependencies.

## Goals / Non-Goals

**Goals:**

- Add a second district with its own Tiled map, content, economy/risk identity, and interactions.
- Make travel a pure deterministic command with time cost and no RNG, and make the world scene switch maps cleanly.
- Expose travel through a pause-menu City Map screen using existing modal/input machinery.
- Preserve existing saves through a real version 1 → 2 migration that uses current content definitions to backfill runtime state.

**Non-Goals:**

- No third district, free-roaming city overworld, tile-by-tile travel, or animated transition cutscene.
- No district-specific heat, fast-travel unlocks, travel costs/fees, or random travel encounters.
- No new sales channels, skills, quests, or mobile controls.
- No new npm/system/browser tooling dependencies.

## Decisions

### 1. Uptown content and map contract

Add `uptown` as a second district with `contentVersion` `1.1.0`. Its map is `public/assets/maps/uptown.tmj` (validated against the same embedded-tileset contract, layers `ground`/`collision`/`objects`, and marker classes); its dataset map contract in `src/content/dataset.ts` must stay byte-for-byte equivalent in structure to the `.tmj`. Use a distinct map size (24×14 tiles, bounds 384×224 px) and spawn point, with `priceMultiplier` `1.25`, `riskMultiplier` `1.2`, and `demandBonus` `0.05` to give it a higher-margin/higher-risk identity.

Add content needed to make it meaningful: a new candy `Salted Caramel` (`basePrice: 9`, `baseRisk: 2`, tags `['rich', 'sweet']`), NPC `Jules` with a dialogue tree containing `Sell candy`, `Talk`, and `Leave` choices, supplier `uptown-supplier` selling Salted Caramel, and charity `uptown-charity`. Reuse the existing `street` channel and `OPEN_STREET_SALE` action with Uptown's NPC. Both maps must remain independently valid and validated at startup; no runtime loader may import `placeholder-textures` in Node tests.

**Alternative considered:** Reuse Downtown's map geometry with different coordinates. Rejected because each district should have a distinct authored space and because it would not exercise independent map switching and marker validation.

### 2. Deterministic `TRAVEL_TO_DISTRICT` command

Add `TRAVEL_TO_DISTRICT` with `{ districtId }` to the command catalog, transition switch, and time-cost mapping. Validation requires `status === 'playing'`, an existing destination district, and a destination different from `state.player.districtId`; failures return `commandError` with unchanged state/RNG/clock. Valid travel clones state, sets `player.districtId` to the target, positions at the district spawn point facing `down`, marks `districts[target].visited = true`, advances time by new `balance.travelTimeCostMinutes` (default `30`, integer `>= 0`; schema-validation enforced), and emits `DistrictTraveled` followed by `ClockAdvanced`. Travel consumes no RNG, money, heat, or reputation. Existing day-rollover autosave eligibility runs automatically because the command advances the clock.

`DistrictTraveled` carries `fromDistrictId` and `toDistrictId` (with optional spawn/clock data if useful for UI) and is added to the event catalog. The existing status gate rejects travel during `policeEncounter`/`arrested`; transition's `KNOWN_COMMAND_TYPES` and time system must both include the command so invalid travel never consumes time or RNG.

**Alternative considered:** Model travel as a session operation. Rejected because travel changes deterministic game state and must replay/save identically like other actions.

### 3. Multi-map loading and WorldScene rebuild

`PreloadScene` will queue every district map from `content.listDistricts()` using a pure helper that maps `tilemapKey` to relative URL `assets/maps/<tilemapKey>.tmj` (no leading slash). `MapLoader` keeps generic `queueWorldMap`/`createWorldMap` keyed by tilemap key; the hardcoded Downtown key/URL constants are retained only for compatibility/tests if needed, not used as the sole world map.

`WorldScene` extracts district construction into a `loadDistrict()` path that destroys/releases prior map layers, collision objects, entity images, prompt targets, and interaction controller subscriptions before creating the destination district's map, marker entities, collision layers, player controller, interaction controller, camera bounds, and prompt bridge state. `UIScene` calls a world refresh after new/load/travel; `WorldScene` also syncs on scene resume. Map switching must not leak store/bridge listeners or leave stale modals; `UIScene` closes the City Map and Pause modals only after a successful travel response and then calls `syncFromState`.

**Alternative considered:** Restart `WorldScene` on every travel. Rejected because restarting scenes risks duplicate UIScene lifecycle/bridge listeners and loses the shared input/world-input state held by the context.

### 4. City Map screen through the pause menu

Add a `City Map` button to `PauseMenuScreen` and a `CityMapScreen` modal pushed on top of Pause. It lists districts from `ContentRegistry` with current-location and visited indicators, uses existing Button/ListView/Modal focus patterns, disables the current district for travel, and shows the configured travel time. Confirming travel dispatches `TRAVEL_TO_DISTRICT` through `GameStore`/`GameSession`; on success the screen closes and clears pause so world input resumes; on validation error it shows a readable inline/toast error and stays open. Escape/cancel closes only the City Map back to Pause. No new global hotkey or input-precedence rule is needed, so existing `P`/`I`/`Tab` precedence tests remain intact.

**Alternative considered:** Add an `M` world shortcut. Rejected to keep input precedence simple and make travel a deliberate menu action while modal behavior is already tested.

### 5. Save schema version 2 with content-aware migration

Bump `CURRENT_SCHEMA_VERSION` from `1` to `2`. Extend migration functions to receive an optional/required `MigrationContext` containing the current `ContentRegistry`, passed by `SaveManager` from its injected content. Register the default `1 → 2` migration that starts from the cloned envelope and, for each current content district/NPC/channel missing in the corresponding runtime map, inserts default runtime state (`districts[id].visited = false`, `npcs[id] = { relationship: 0, interactions: 0 }`, `channels[id] = { unlocked: definition.unlockedByDefault, salesCompleted: 0 }`). Existing entries remain untouched and unknown IDs are not removed silently; post-migration `validateGameState` still rejects unknown/orphan entries and missing required runtime state. Update `validateLoadedState`, tests, and fixture envelopes that hardcode schema version `1` to use the current version or explicit legacy fixtures.

`SaveEnvelope` remains the only owner of `schemaVersion`; `GameState` is unchanged. `listSlots` metadata must still report old/new schema versions and migrations must apply on load and import (and import keeps target slot override/saveId preservation). Existing `exportSlot` behavior preserves raw legacy envelope data; active-session export emits current schema version.

**Alternative considered:** Mutate/fill missing runtime maps at world load without versioning. Rejected because spec requires versioned migrations and unknown/incompatible content to remain rejectable.

### 6. Verification and environment

Add core tests for travel validation/time/RNG/events/rollover, replay determinism including travel, content and both maps validation, save migration from a real v1 fixture (missing Uptown/Jules runtime state), import migration and future-version rejection, and world/UI selectors for City Map/travel state. Pure scene-independent helpers should be unit-tested; live browser rendering remains host/manual QA because no browser binary exists in the agent container. No dependency/scaffold changes are expected, so `Dockerfile`/`docker-compose.yml` should remain unchanged; verify static config review and record Docker-level verification as skipped if the `docker` CLI is unavailable.

## Risks / Trade-offs

- **Existing saves fail after content expansion** → Content-aware v1→v2 migration backfills runtime maps and tests load/import from legacy fixtures.
- **Map switching leaks Phaser objects/listeners** → Centralize rebuild/dispose in `WorldScene.loadDistrict`, unsubscribe old controllers, and test pure map/marker helpers in Node.
- **WorldScene hardcodes Downtown** → Remove hardcoded map assumptions from Preload/World/MapLoader paths and validate all content maps; check built output contains both `.tmj` assets.
- **New content breaks balance/tests** → Keep all numbers in dataset/balance, assert travel/sale formulas and economic sanity for both desserts, and update fixtures explicitly.
- **UI modal stack returns to wrong screen after travel** → Close City Map/Pause only after successful dispatch and test focus/stack transitions with existing modal/input tests.
- **No browser in container** → Run all headless/static checks and mark live visual/subpath checks as pending host QA in the QA checklist.

## Migration Plan

Schema version 2 is deployed with the updated content version. Existing version 1 saves are migrated on load/import by the registered content-aware migration; new saves write version 2. Rollback reverts the change and schema version (version 2 saves are not readable by older builds, so rollback should preserve backups/exported JSON). No server-side data or deployment migration exists.

## Open Questions

- Exact Uptown map layout/art beyond the placeholder contract can be tuned during implementation without changing the capability contract.
- Whether future city-map travel gains a hotkey or animated transition is deferred; the pause-menu screen is sufficient for this change.
