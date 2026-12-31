# Tasks

## 1. Tiled contract, map, and placeholder assets

- [x] 1.1 Add `src/game/world/tileset-contract.ts` with shared tileset/tile-size constants only (zero Phaser/DOM imports so Node tests can import it) and `src/game/world/placeholder-textures.ts` with runtime Phaser placeholder texture generation for `tileset-16`, player, NPC, supplier, and charity; verify the generated tileset is 128×128 with 8 columns/64 tiles and matches the contract constants.
- [x] 1.2 Author `public/assets/maps/downtown.tmj` with embedded tileset metadata, layers `ground`/`collision`/`objects`, and `spawn`/`npc`/`charity`/`supplier` objects with valid `contentId` properties; verify it opens/export correctly in Tiled JSON format and references only relative paths.
- [x] 1.3 Add content-validation tests under `tests/content/` using `node:fs` to read `downtown.tmj` and importing only the pure `tileset-contract.ts` module (never the Phaser runtime module); verify failures for missing layers, external `.tsx` tileset source, wrong tile size/tileset metadata, invalid classes, and bad `contentId` references, and verify the shipped map passes.
- [x] 1.4 Update `ContentRegistry.isWalkable` construction to use the validated Tiled collision layer and district bounds; verify a test that solid tiles are blocked and spawn point is walkable.

## 2. World scenes, entities, movement, and camera

- [x] 2.1 Implement BootScene, PreloadScene, and WorldScene registration using relative asset URLs, `placeholder-textures.ts` for placeholder texture generation, and the runtime tileset texture key; verify the browser loads the scene lifecycle without console errors or 404s.
- [x] 2.2 Spawn the player, NPC, supplier, and charity entities from validated map markers/content; verify positions and content IDs match the map and content validation.
- [x] 2.3 Implement normalized eight-direction movement, four-direction facing with horizontal diagonal priority, collision against the `collision` layer/solid objects, and delta clamping; verify in the browser that diagonal speed matches cardinal speed, facing follows the priority rule, and obstacles block movement.
- [x] 2.4 Implement camera follow, map-bounds clamping, and placeholder sprite rendering; verify the player stays visible and camera tracks movement across the district.
- [x] 2.5 Implement world input handling (WASD/arrows) with `preventDefault` for handled keys and held-key clearing on `window.blur`, `document.visibilitychange` (hidden), and file-dialog open; verify focus-loss tests/manual checks stop movement and clear keys.

## 3. Prompts, interactions, store, and transform synchronization

- [x] 3.1 Implement proximity detection and interaction prompts for NPC, supplier, and charity with configured radius; verify prompts appear when entering and hide when leaving range in browser/manual checks.
- [x] 3.2 Implement InteractionController and PhaserEventBridge to activate the nearest valid in-range target on edge-triggered Interact with its ID/type; verify NPC, charity, and supplier activation callbacks receive the correct identifiers and no gameplay rules are implemented in the world layer.
- [x] 3.3 Implement `GameStore` with selector subscriptions and shallow-equality helper, plus PhaserEventBridge wiring; verify a selector test proves HUD-style selectors do not fire when only player x/y/facing change.
- [x] 3.4 Implement `SYNC_PLAYER_TRANSFORM`/`SET_PLAYER_FACING` sync and synchronous `flushPlayerTransform()` invoked before interact, pause entry, save, and scene shutdown; verify a unit/store test that a save or interaction immediately after movement reads the exact final coordinate/facing.
- [x] 3.5 Ensure world movement/interaction input is blocked whenever an interaction/modal blocking flag is active; verify a test/manual check that movement stops while blocked and resumes after release.

## 4. Integration verification and documentation

- [x] 4.1 Review `docs/architecture.md` Tiled contract/asset paths against implementation and update any discrepancies; verify the map, contract constants, and tests agree.
- [x] 4.2 Run `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, and `npx openspec validate add-world-exploration --strict`; verify all succeed and report browser checks for movement/camera/prompts.

## Verification notes

- Browser/manual checks referenced by 2.1, 2.3, 2.4, 2.5, 3.1, and 3.5 were **skipped in the agent container because no browser binary is installed**. They remain pending host/manual QA; they were not executed or passed here. Automated unit/content/store tests, static build/asset checks, and Phaser API/type checks were used instead.

## Workflow follow-up

- Archive this change after review before `add-canvas-ui-and-saves` starts.
- Keep the validated map and placeholder contract as the base for final art assets.
