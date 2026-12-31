# Design

## Context

The city district maps already draw multi-tile buildings with solid footprints and door tiles, but `WorldScene` only knows districts from `GameState.player.districtId`; there are no interior maps, no building markers, and no persisted sub-location state. City objects established the pattern for content-defined map markers and world interaction targets, while `TRAVEL_TO_DISTRICT` established deterministic location-changing core commands with no RNG. The save format is at schema `4` with content-aware migrations chained through `1 -> 2 -> 3 -> 4`.

## Goals / Non-Goals

**Goals:**

- Make selected city buildings enterable via visible door prompts and generated walkable interior maps.
- Keep interior location deterministic, serializable, save/load-safe, and validated against content.
- Reuse existing map/tileset validation, collision, interaction, HUD, and modal/input rules.
- Allow four distinct interiors (two per district) with generated `.tmj`/TypeScript parity.

**Non-Goals:**

- No interior NPCs, shops, mini-games, loot, or new sale/charity/supplier interactions inside buildings.
- No time cost, RNG, police risk, or money change for entering/exiting.
- No new pixel art or tilesets; interiors reuse existing `tileset-16` GIDs for floors/walls/furniture.
- No new global hotkeys, modal screens, dependencies, or Docker changes.

## Decisions

### 1. Content model and maps

Add `BuildingId = Brand<string, 'BuildingId'>` and `buildingId()` helper. Add:

```ts
export interface BuildingDefinition {
  id: BuildingId;
  name: string;
  districtId: DistrictId;
  /** Walkable tile-center interaction point in front of the door; also exit return point. */
  exteriorPosition: { x: number; y: number };
  prompt: string;
  description: string;
  interiorTilemapKey: string;
  interiorBounds: { widthPx: number; heightPx: number };
  interiorSpawn: { x: number; y: number };
  interiorExit: { x: number; y: number };
  exitPrompt: string;
}
```

`ContentDataset` gains `buildings: BuildingDefinition[]`; `DistrictDefinition` gains `buildingIds: BuildingId[]`. `ContentRegistry` gains `getBuilding`, `hasBuilding`, `listBuildings`, and `isWalkableInBuilding(buildingId, x, y)`. `CONTENT_VERSION` bumps to `1.6.0`.

Shipped buildings:

| Building ID | Name | District | Exterior point | Interior map key | Size (px) |
| --- | --- | --- | --- | --- | --- |
| `downtown-sweet-spot` | Sweet Spot Candy Shop | `downtown` | `(104, 88)` | `sweet-spot-candy-shop-interior` | `160×112` |
| `downtown-civic-hall` | Downtown Civic Hall | `downtown` | `(600, 360)` | `downtown-civic-hall-interior` | `192×128` |
| `uptown-confectionery` | Uptown Confectionery | `uptown` | `(488, 264)` | `uptown-confectionery-interior` | `160×128` |
| `uptown-marble-gallery` | Uptown Marble Gallery | `uptown` | `(72, 424)` | `uptown-marble-gallery-interior` | `192×112` |

Interiors are generated from one deterministic generator layout: solid border walls, walkable inset floor, decorative solid props away from the door lane, a solid exit door tile on the bottom wall, `interiorExit` on the walkable tile inside the door, and `interiorSpawn` two tiles north of that (so the exit prompt appears as the player approaches the door). Interior maps are stored as `.tmj` files alongside district maps and re-exported from generated `src/content/building-maps.ts` (`buildingMapContracts`); `dataset.maps` merges district and interior contracts.

### 2. Markers and validation

`objects` markers accept a new `building` class/type with `contentId` referencing a `BuildingId` listed in the district's `buildingIds`. A building marker must be at the building's `exteriorPosition` and on a walkable exterior tile; every building must have exactly one marker in its district map. Interior maps use the same `ground`/`collision`/`objects` layer order and embedded tileset contract with an empty `objects` array; validation checks bounds matching `interiorBounds`, `interiorSpawn` and `interiorExit` inside bounds and on walkable collision tiles, and rejects unknown building/district references, duplicates, malformed fields, or missing maps.

### 3. State, commands, events, and schema v5

`PlayerState` gains optional `interiorId?: BuildingId`; `districtId` always names the exterior city district (so price/risk modifiers and City Map semantics stay stable). `GameState` otherwise keeps its shape. Loaded-state validation requires `interiorId`, when present, to name a known building whose `districtId` matches `player.districtId`; `sanitizeLoadedPosition` checks walkability against the active interior map and resets invalid interior positions to `building.interiorSpawn` with `POSITION_RESET`.

New deterministic domain commands:

- `ENTER_BUILDING { buildingId }`: playing-only, known building in the current district, player not already inside; sets `interiorId`, `x/y = interiorSpawn`, `facing = 'up'`; emits `BuildingEntered { buildingId, districtId }`.
- `EXIT_BUILDING {}`: playing-only, player must be inside; clears `interiorId`, sets `x/y = exteriorPosition`, `facing = 'down'`; emits `BuildingExited { buildingId, districtId }`.

Neither command advances time, consumes RNG, changes money/heat/inventory, or autosaves. Invalid status/unknown/wrong-district/already-inside/not-inside commands reject unchanged. `TRAVEL_TO_DISTRICT` clears `interiorId` on success and relocates to the target district spawn as before.

Save schema bumps `CURRENT_SCHEMA_VERSION = 5`; `migrateV4ToV5` preserves all existing state and envelope metadata and sets `schemaVersion = 5` (schema 4 states have no `interiorId`, so they load outside). Schema v1/v2/v3 saves chain through `1 -> 2 -> 3 -> 4 -> 5`. New saves emit schema `5` / content `1.6.0`.

### 4. World, HUD, and UI wiring

- `extractWorldMarkers` adds `buildings`; `buildDistrictWorld` appends `building` interaction targets with `content.prompt` and no entity sprites.
- Pure `buildInteriorWorld(content, buildingId)` returns the building, interior map contract, collision layers, and a single `exit` target at `interiorExit` with `exitPrompt`.
- `WorldScene` tracks both `activeDistrictId` and `activeInteriorId`; it builds either a district world or an interior world, loads the matching map key, sets camera bounds to district or interior bounds, and reloads when either location field changes on enter, exit, travel, new game, or load.
- `PreloadScene` queues every district and interior map from the content registry via relative `assets/maps/<tilemapKey>.tmj` URLs.
- `UIScene` routes `building` targets to `ENTER_BUILDING` and `exit` targets to `EXIT_BUILDING`, surfaces dispatch errors as toasts, and handles `BuildingEntered`/`BuildingExited` with info toasts and confirm/cancel tones. No modal is involved, so existing input precedence, movement blocking, and suppression remain unchanged.
- HUD `selectHudStatus` displays the building name while `player.interiorId` is set (falling back to district name), while save-slot summaries continue to identify the exterior district.

### 5. Tests and docs

- Content/map tests: building definitions/membership/validation rejections, marker validation (unknown/foreign/duplicate/missing/mismatch/out-of-bounds/walkability), interior map contract/parity/connectivity, generated `.tmj`/dataset parity.
- Core tests: `ENTER_BUILDING`/`EXIT_BUILDING` success/validation/event/no-time/no-RNG/no-state-mutation, travel clearing interior, HUD building name, loaded-state validation/sanitization, schema v4→v5 migration and v1/v2/v3 chains.
- World/UI tests: building/exit world targets, map URL/preload queue for interiors, interior walkability, source wiring for WorldScene/UIScene, interaction controller activation, minimal layout unaffected.
- E2E: fixture near Sweet Spot door → `E: Enter Sweet Spot Candy Shop` → Enter advances to interior map/prompt `E: Exit to Downtown`, HUD shows building name, state `interiorId` set at interior spawn facing up, P/I/Tab pause behavior still applies, save/load inside restores interior, Exit returns to exterior point facing down with no clock/RNG change.
- Docs: update README/NOTES/AGENTS/architecture/QA/browser automation, add AC25 and record Docker/browser skips.

## Risks / Trade-offs

- **Schema v5 touches many hardcoded version assertions** → update current schema assertions/migrations/E2E helpers and keep historical archived docs untouched; add explicit v4→v5 tests and v1→v5 chain tests.
- **Marker/definition coordinate drift** → validate marker position equals `exteriorPosition`, exterior tile walkable, interior spawn/exit walkable, and test generator `.tmj`/dataset parity.
- **WorldScene reload loops on interior state changes** → compare both district and interior IDs; reload only when location changes; suppress prompt duplication; clear prompts on disposal.
- **Interiors initially sparse** → give each room distinct floor/walls/props and exit/entry flow; future NPCs/objects can extend the interior contract without changing persistence.
- **No browser/Docker in container** → automated world/selector/core/UI/E2E-list checks cover wiring; live visual/browser QA remains host-side pending.

## Migration Plan

Existing schema `1..4` saves migrate on load/import (`4 -> 5` no-op on state, preserving metadata/contentVersion/progress/RNG) and validate outside buildings. New saves use schema `5` / content `1.6.0`. Stored data is untouched until a new save; rollback requires restoring schema/content/docs/implementation; no irreversible conversion.

## Open Questions

None blocking. Future work could add interior NPCs/suppliers/objects, time/loot on entry, or additional building types using the same deterministic interior contract.
