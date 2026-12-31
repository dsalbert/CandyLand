# Design

## Context

World interactions currently support `spawn`, `npc`, `charity`, and `supplier` map markers. `extractWorldMarkers`/`map-validation` reject any other marker type; `buildDistrictWorld` turns NPC/supplier/charity markers into `InteractionTarget`s; `UIScene.handleInteraction` opens dialogue/supplier/charity screens. `REST_OR_ADVANCE_TIME` already exists as a playing-only core command advancing `restTimeCostMinutes` (60) and automatically participating in day-rollover upkeep, passive heat decay, and autosave. The expanded maps already render benches, fountains, clocks, and landmarks but have no interactive object markers.

## Goals / Non-Goals

**Goals:**

- Add content-defined city objects (`inspect` and `rest`) and `object` Tiled markers validated end-to-end.
- Place interactive object markers on visible benches/fountains/clocks in both districts.
- Reuse existing modal/focus/input precedence and `REST_OR_ADVANCE_TIME` for a meaningful deterministic rest interaction.

**Non-Goals:**

- No new core commands/events or save schema bump (rest uses existing command; inspect is UI-only).
- No new tile art, enterable building interiors, mini-games, object inventory/loot, or RNG outcomes.
- No new global hotkey or input-precedence rule; no dependency/container changes.

## Decisions

### 1. Content model and versioning

Add `CityObjectId = Brand<string, 'CityObjectId'>` and `cityObjectId()` helper. Add:

```ts
export type CityObjectAction = 'inspect' | 'rest';
export interface CityObjectDefinition {
  id: CityObjectId;
  name: string;
  prompt: string;      // e.g. "E: Sit on Plaza Bench"
  description: string;
  action: CityObjectAction;
}
```

`ContentDataset` gains required `cityObjects: CityObjectDefinition[]`; `DistrictDefinition` gains required `cityObjectIds: CityObjectId[]`. Validation rejects duplicate/empty IDs, empty name/prompt/description, unknown action values, duplicate/unknown/foreign object IDs in `district.cityObjectIds`, and object membership duplicated across districts. `ContentRegistry` adds `getCityObject`, `hasCityObject`, `listCityObjects`. Bump `CONTENT_VERSION` to `1.5.0`. No save schema change: new saves record contentVersion `1.5.0`; older saves still load because IDs unchanged and runtime state does not depend on city objects.

Objects:

- Downtown: `downtown-plaza-bench` (Plaza Bench, rest), `downtown-park-bench` (Park Bench, rest), `downtown-plaza-fountain` (Candy Plaza Fountain, inspect), `downtown-plaza-clock` (Plaza Clock, inspect).
- Uptown: `uptown-garden-bench` (Garden Bench, rest), `uptown-pond-bench` (Pond Bench, rest), `uptown-garden-fountain` (Garden Fountain, inspect), `uptown-civic-clock` (Civic Hall Clock, inspect).

Descriptions are concise flavor text (<=160 chars) and prompts follow existing `E: ...` convention.

### 2. Map markers and validation

Extend marker kind union with `'object'` (Tiled `type`/`class` `"object"`), with `contentId` referencing a `CityObjectId`. `validateObjectMarker` accepts `object` markers, requires finite in-bounds x/y, unique `(type, contentId)` within a map, and verifies the object exists and is listed in `district.cityObjectIds`. Existing marker validation remains unchanged. Generator adds markers after the existing four (`id` 5–8) at the bench/fountain/clock tile centers or directly on/adjacent to the visible tile; marker points must have at least one walkable adjacent tile within interaction radius (24 px). Regenerate `public/assets/maps/*.tmj` and `src/content/district-maps.ts`; tests verify marker set/order and reachability.

### 3. World targets and UI interaction

- `WorldMarkerKind` adds `'object'`; `WorldMarkers` adds `cityObjects: WorldMarker[]`.
- `InteractionTargetType` automatically includes `'object'`; `buildDistrictWorld` resolves each city object and pushes an interaction target `{ id: object.id, type:'object', x, y, prompt: object.prompt }` (no separate sprite; visible art is already in the ground layer).
- `UIScene.handleInteraction` handles `targetType === 'object'`: opens `CityObjectScreen` in a new `cityObject` modal (`ModalKind`), keyed by object id; Escape/cancel closes back to world through existing modal handling.
- `CityObjectScreen` uses `ScreenBase` panel within `640x360` (e.g., `x=88,y=40,width=464,height=280`; add layout frame test). It displays title, `Esc: Close`, wrapped description, and:
  - `inspect`: Close button (`city-object-close`) only.
  - `rest`: clock preview (`Day d HH:MM -> Day d HH:MM (60 min)` via `advanceClock`/`formatGameClock`), Rest button (`city-object-rest`, label `Rest for 60 min`) and Close (`city-object-close`). Rest disabled when `status !== 'playing'` with inline reason.
- Pure selector `selectCityObjectView(state, content, objectId)` returns id/name/description/action/prompt, `restMinutes`, current/preview clock text, `canRest`, `unavailableReason?`, and `validationError?` for missing/unknown object content.
- Rest confirmation in UIScene dispatches `{ type: 'REST_OR_ADVANCE_TIME' }` via `dispatchDomain` (hub/upkeep/autosave/heat decay handled by core), closes the modal on success, calls `syncStatusScreens()`, and emits a readable toast/confirm tone. On failure, the screen stays open showing the inline error and state/clock/RNG remain unchanged. Inspect has no domain dispatch/state change.
- No new hotkeys; existing modal input blocking/suppression applies.

### 4. Testing and docs

- Content tests: dataset contains 8 city objects and district membership, validation rejects duplicates/unknown actions/empty fields/unknown or foreign district IDs/duplicate district membership; content version `1.5.0`.
- Map tests: all maps include `object` markers for their district city objects; marker coordinates in bounds and adjacent walkable tile within 24 px; existing marker coordinates/order preserved; `.tmj` parity and connectivity remain.
- World tests: `extractWorldMarkers` returns cityObjects; `buildDistrictWorld` creates object targets with correct prompts/positions for both districts; interaction controller can activate an object target.
- UI tests: selector inspect/rest views, clock preview, unavailable reason, safe unknown-id error; CityObjectScreen source wiring/ids/layout; `ModalStack` accepts `cityObject`; layout frame test.
- E2E test (listed; live run if Chromium available): inspect a landmark and rest on a bench, assert clock advances 60 minutes, modal closes, state/RNG/heat effect as expected, and autosave/upkeep behavior via core tests. Existing e2e specs unchanged anchors.
- Docs update map/interaction sections, content version, AC24, and host/manual QA notes; environment unchanged (`Dockerfile`/`docker-compose.yml` untouched, Docker skipped).

## Risks / Trade-offs

- **Content version bump `1.4.0 -> 1.5.0` breaks hardcoded assertions/docs** → update active tests/docs/default statements while preserving historical archived-change references; no save schema change/migration needed.
- **Marker placements on solid bench/fountain tiles** → verify at least one walkable neighbor within 24 px and test reachability/activation; markers remain points, not collision changes.
- **Rest dispatch reuses existing command** → no new state/RNG logic; tests cover day-rollover upkeep/autosave/heat decay via existing core behavior plus UI flow.
- **Unknown object IDs in malformed maps/saves** → content/marker validation rejects at startup; selector handles unknown ID defensively for screen tests.
- **No browser/Docker in agent container** → automated selector/world/layout/unit tests and E2E listing pass; live visual/modal QA remains host-side pending.

## Migration Plan

No save schema migration. New saves record contentVersion `1.5.0`; older saves load because state shape/IDs unchanged. Maps/contracts are regenerated deterministically via `npm run generate:maps`. Rollback restores content/map/tests/docs; no persistent data conversion exists.

## Open Questions

None blocking. Future work can add object-specific actions beyond inspect/rest or enterable building interiors with schema/content changes.
