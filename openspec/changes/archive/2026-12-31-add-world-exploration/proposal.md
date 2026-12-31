# Proposal

## Why

The simulation core has no visible world yet. CandyLand needs a Tiled-based district that renders with relative asset paths, supports responsive eight-direction movement with normalized diagonals and four-direction facing, shows nearby interaction prompts for the NPC, supplier, and charity point, and reliably commits the player's transform so saves and interactions never use a stale coordinate.

This is the third of four sequential changes replacing `add-vertical-slice`.

## What Changes

- Add the shared pure Tiled `.tmj` contract constants (`tileset-16`: 16×16 tiles, 8×8 embedded tileset, layers `ground`/`collision`/`objects`, object classes `spawn`/`npc`/`charity`/`supplier` with `contentId`) in a Node-safe module, separate from Phaser runtime texture generation.
- Author `public/assets/maps/downtown.tmj` with the required embedded tileset and markers, and generate matching runtime placeholder textures (tileset, player, NPC, supplier, charity).
- Add Boot, Preload, and World scenes using relative asset URLs; load the map, collision layer, entities, and camera follow.
- Implement normalized eight-direction movement, four-direction facing with horizontal priority on diagonals, collision, delta clamping, and held-key clearing on blur/visibility changes.
- Add proximity detection and prompts for the NPC, charity point, and supplier, and an interaction controller that activates the nearest in-range target and notifies the UI/action layer.
- Add `GameStore` selector subscriptions with equality checks, `PhaserEventBridge`, and synchronous `flushPlayerTransform()` before interact, pause, save, and scene shutdown.
- Add map/content validation tests that read `.tmj` via `node:fs` (outside `src/core`) and reject missing layers, external tilesets, bad `contentId`s, or wrong tile metadata.

## Capabilities

### New Capabilities

- `world-exploration`: Tile-based district rendering, movement/collision/facing, camera follow, proximity prompts, context interaction activation, and transform synchronization boundaries.

### Modified Capabilities

None at plan time; `inventory-management`, `candy-sales`, and `risk-and-consequences` from `add-simulation-core` are consumed but not changed by this change.

## Environment Impact

- Uses Phaser 4.3 and Vite already added by `bootstrap-project`; adds only static map/texture/font assets under `public/assets/`.
- No new system packages, services, ports, volumes, or runtime tools are required; no Dockerfile or docker-compose.yml changes are needed. If implementation adds a dependency requiring container support, update both files in the same change.

## Impact

- Creates world scenes, map loader, tileset contract, controllers, `GameStore`, input handling for world movement, and world tests/fixtures.
- Adds the first Tiled map and placeholder asset generation.
- Establishes the interaction activation boundary consumed by `add-canvas-ui-and-saves`.
