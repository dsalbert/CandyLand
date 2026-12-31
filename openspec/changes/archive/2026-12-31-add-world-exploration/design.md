# Design

## Context

See `proposal.md` — Why. This change implements `docs/architecture.md` §§6.4 (Tiled contract), 9.1–9.2, and 9.4–9.5 for the world layer, building on `bootstrap-project` and `add-simulation-core`. It does not build the full canvas UI toolkit or screens; interaction activation hands off target IDs/events to the UI layer added later.

## Goals / Non-Goals

**Goals:**

- Make the Tiled map contract and runtime placeholder texture contract mechanically identical.
- Provide reliable movement, collision, facing, camera, and prompts in one district.
- Ensure world interactions and saves never read a stale player transform.
- Keep selector subscriptions from re-rendering HUD elements while walking.

**Non-Goals:**

- No canvas menu widgets, dialogue panel, sale/supplier/charity/police/save screens, or audio (next change).
- No second district, NPC pathfinding, or patrol simulation.
- No battle/physics engine; Phaser handles movement against Tiled collision geometry.

## Decisions

### 1. Tiled map and placeholder tileset contract

`src/game/world/tileset-contract.ts` exports only pure constants with zero Phaser/DOM imports so both runtime code and Node content tests can import it safely: `TILESET_KEY = 'tileset-16'`, `TILE_SIZE = 16`, `TILESET_COLUMNS = 8`, `TILESET_TILE_COUNT = 64`, `TILESET_MARGIN = 0`, `TILESET_SPACING = 0`, and `TILESET_IMAGE_SIZE = 128`. `src/game/world/placeholder-textures.ts` contains the Phaser runtime texture generation for the 128×128 placeholder tileset under key `tileset-16` plus player/NPC/supplier/charity placeholder textures, invoked by `BootScene`; Node content tests never import it. `public/assets/maps/downtown.tmj` must contain an embedded tileset (`source` absent) matching the contract constants, layers `ground`, `collision`, `objects`, and objects with classes `spawn`, `npc`, `charity`, `supplier` and property `contentId`. `MapLoader` calls `addTilesetImage('tileset-16', 'tileset-16')`. Loading the map uses relative paths (`assets/maps/downtown.tmj`), never leading slashes.

**Alternative considered:** Generate a map programmatically at runtime. Rejected because Tiled is the authoring pipeline and the contract must be validated before the UI exists.

### 2. Movement, facing, and input safety

Player movement uses WASD/arrows with velocity normalized when both axes are held (`1 / √2` per axis). Facing is four-direction: any horizontal input takes priority over vertical for facing; otherwise vertical. Collision comes from the `collision` tile layer and solid objects. Frame delta is clamped. Held keys clear on `window.blur`, `visibilitychange` hidden, and file-dialog open so keys do not stick. Movement input is disabled while an interaction/modal blocking flag is set.

**Alternative considered:** Grid-locked movement. Rejected for the slice to keep the SNES-like feel; collision still uses tile geometry.

### 3. Interaction activation and transform flush

`InteractionController` identifies the nearest in-range target (NPC, charity, supplier) and exposes its prompt. On Interact (edge-triggered), it calls `GameStore.flushPlayerTransform()` synchronously and activates the target's configured interaction through the interaction controller/event bridge, which emits an activation event/state consumed by the UI layer. The world layer never implements sale, restock, charity, or dialogue rules itself.

`GameStore` supports `select(selector, listener, equals)` subscriptions with shallow equality. `SYNC_PLAYER_TRANSFORM` commits position/facing without emitting domain events or consuming RNG/time; HUD selectors do not include coordinates, so walking does not re-render HUD panels. `flushPlayerTransform()` is also invoked by the save/session flow added later, pause entry, and scene shutdown.

### 4. Scene and asset structure

BootScene creates placeholder textures via `placeholder-textures.ts`; PreloadScene loads the map and tileset assets with relative URLs in this change (bitmap font and audio assets are added later in `add-canvas-ui-and-saves`); WorldScene renders map layers/entities, camera, collision, and prompts; UIScene registration remains ready for the next change. `PhaserEventBridge` forwards core events and interaction activations.

## Risks / Trade-offs

- **Placeholder texture/map mismatch** → Shared contract constants and Node `node:fs` tests validate `.tmj` metadata against them.
- **Node tests importing Phaser runtime code** → Pure constants stay in `tileset-contract.ts`; runtime texture generation lives in `placeholder-textures.ts` and is never imported by tests.
- **Stale transform before save/interact** → Synchronous `flushPlayerTransform()` at explicit boundaries; tested in store/world tests.
- **Selector churn while walking** → Selector equality and HUD selectors that exclude coordinates; test listener invocation counts.
- **Blur/alt-tab stuck keys** → Clear keys on blur/visibility/file dialog; manual verification.
- **Tiled object class export differences** → Loader accepts Tiled class/type normalization (`obj.type ?? obj.class`) while validation requires one of the four classes.

## Migration Plan

No persisted data changes beyond player position now being actively committed through the existing core command. No rollback needs beyond reverting the world scene/map files.

## Open Questions

- Final tile art/theme assets and licenses (placeholders are acceptable for this slice).
