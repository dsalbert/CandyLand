# Design

## Context

See `proposal.md` for motivation. Planned after `add-more-npcs` (content `1.8.0`, schema `7`) and `add-living-city` (content `1.9.0`), the current content has two districts with static maps (`downtown` `44×26`, `uptown` `52×30`), four enterable buildings with empty decorative interiors, and existing supplier restock, inventory, Home channel lease/upkeep, deterministic map generation, and `player.interiorId` save persistence. `validateInteriorMap` currently requires interior `objects` layers to be empty; `buildInteriorWorld` only creates an exit target. The new feature expands maps/buildings and makes interiors functional without adding a new economy, rental command, or save schema.

## Goals / Non-Goals

**Goals:**
- Expand both district maps while preserving existing spawns, marker coordinates/order/content IDs, previous walkable cells, and living-city route anchors.
- Add building kinds (`venue`, `shop`, `residence`), interior supplier markers, four new buildings (two shops, two residences), two new shop-exclusive candies, and generated/expanded interiors.
- Use existing supplier/restock and Home lease/upkeep rules for shop and residence gameplay; add readable locked-residence rejection and persist interior location with existing schema `7`.

**Non-Goals:**
- New rental commands/currencies/leases, new shop/economy commands, interior NPCs, interior city objects/rest beds, new UI modal kinds/hotkeys/precedence rules, or save schema changes.
- Additional districts, new image assets/tilesets, real networking, or changing existing Home unlock/upkeep/price/capacity values.

## Decisions

### Building kinds and content (content `1.10.0`)

- Add `BuildingKind = 'venue' | 'shop' | 'residence'` and required `kind` plus optional `requiredChannelId` on `BuildingDefinition`. Existing buildings: `downtown-sweet-spot` and `uptown-confectionery` become `shop`; `downtown-civic-hall` and `uptown-marble-gallery` remain `venue`. New buildings: `downtown-corner-store` (`shop`), `uptown-candy-atelier` (`shop`), `downtown-rosewood-loft` (`residence`, `requiredChannelId: 'home'`), `uptown-sugar-heights` (`residence`, `requiredChannelId: 'home'`). Residences require a known channel and reject `requiredChannelId` on non-residences; all validate maps/fields/points as before.
- Add candies `berry-bonbon` (`basePrice` 8, `baseRisk` 2, tags `fruity`/`sour`) and `peppermint-bark` (`basePrice` 10, `baseRisk` 2, tags `sweet`/`rich`) plus shop-counter suppliers in district `interactionIds`: `sweet-spot-counter` (`sour-strawberry`, cost 2, maxStock 30), `corner-store-clerk` (`berry-bonbon`, cost 3, maxStock 25), `confectionery-counter` (`salted-caramel`, cost 3, maxStock 20), and `atelier-clerk` (`peppermint-bark`, cost 4, maxStock 20). Existing generic item/supplier validation covers fields; shop-specific validation ensures ownership/marker rules.
- Interior maps gain validated `supplier` markers: allow `objects` entries of type/class `supplier` only, with nonempty `contentId` in the building's district `interactionIds`, known supplier, unique per interior, in-bounds/walkable, and reachable from `interiorSpawn` via walkable tiles; `shop` requires at least one, `venue`/`residence` require zero. Existing interior spawn/exit/bounds/walkability/tileset rules stay enforced. `buildInteriorWorld` will return supplier entities/targets (using existing supplier entity textures and `E: Restock from <name>` prompts) alongside the exit target; `WorldScene` renders them and UIScene activates the existing supplier restock screen. No new command/event/modal/hotkey is added; `BUY_CANDY_STOCK` already supports arbitrary known suppliers/candies.

### Map expansion and generated interiors

- Extend the generator canvas from `downtown` `44×26` to `56×34` (`896×544` px) and `uptown` `52×30` to `64×38` (`1024×608` px) by appending right/bottom bands rather than rescaling or shifting existing cells, preserving all prior tile/collision coordinates, spawns, marker IDs/order/coords/content IDs, and living-city route anchors. Add new blocks/roads/sidewalks and append `building` markers for the four new buildings at walkable exterior positions; extend collision/connectivity tests and marker preservation assertions. Existing map dimensions/deltas are `3×` in tile count vs old maps; content bounds must match `width × 16`/`height × 16`.
- Generate four new interior maps (`down-town-corner-store-interior`, `up-town-candy-atelier-interior`, `down-town-rosewood-loft-interior`, `up-town-sugar-heights-interior`) with `ground`/`collision`/`objects` layers, embedded `tileset-16`, solid walls/furniture (counters/shelves for shops, bed/table/rug/decor for residences), walkable spawn/exit, and supplier markers for shop counters. Update existing Sweet Spot/Confectionery interiors (keeping their existing bounds and spawn/exit coordinates) to include walkable supplier markers and interior furniture; existing venue/residence interiors remain marker-free. All interior `.tmj` files and `src/content/building-maps.ts` are generated deterministically; `PreloadScene` already queues all content buildings and will include all eight maps.
- Stores/shops remain usable with existing `BUY_CANDY_STOCK` rules; new candies can be sold through existing street-sale preview/outcome formulas using existing tags. No inventory schema change is needed because `inventory` is a partial item map and generic validation uses active content.

### Residence lease reuse and entry gating

- Reuse existing `home` channel economics (`UNLOCK_CHANNEL` cost `$120`, `$10/day` upkeep, `+10` capacity) as the apartment lease; no new rental command/currency/modal/state field is introduced. `ENTER_BUILDING` checks `building.requiredChannelId`: if set and `state.channels[id]?.unlocked !== true`, reject before cloning state with `BUILDING_CHANNEL_LOCKED` and message `Unlock the Home channel in Channels to rent this residence.` (using configured channel name for generic IDs). Existing world error toast via `UIScene.enterBuilding` shows the actionable message; existing `Channels` screen remains the rental UI.
- Residence entry when unlocked follows existing deterministic behavior (no time/RNG/money change, sets `interiorId`/spawn/facing up, emits `BuildingEntered`); exit remains allowed even if Home later locks. Loaded-state validation continues to validate known/current-district buildings and interior positions; it does not reject an interior simply because the channel is currently locked, since a saved lease can lapse via upkeep after entering. Travel clears interior as before. No new save fields; schema stays `7`, content version `1.10.0`.

### Environment and boundaries

- **Environment Impact:** No new npm/system packages, services, ports, volumes, environment variables, image assets, or test tooling. Generated `.tmj`/TS map files use the existing tileset and generator; `Dockerfile` and `docker-compose.yml` require no changes. Docker-level verification remains skipped locally because the `docker` CLI is unavailable; live browser/visual QA remains host-side when no Chromium binary is installed.
- **Core boundary and determinism:** Content types/validation remain in `src/core` (map validation extended to accept validated interior supplier markers; building/channel checks; no DOM/Phaser imports). `buildInteriorWorld`/`WorldScene` changes stay in game/world; no new seeded RNG draws or commands/events are introduced. Existing command determinism, save schema `7` chain, and content validation remain intact; new content only adds known items/buildings/suppliers/maps.

## Risks / Trade-offs

- [Map expansion breaks existing save coordinates, marker anchors, or living-city routes] → Append canvas regions without shifting old cells and preserve all existing markers/routes; add flood-fill/reachability and route-anchor tests plus regression tests for old spawn/markers.
- [Interior supplier markers accidentally allowed in venues/residences or referencing foreign suppliers] → Centralize interior marker validation with building kind + district ownership rules and test invalid/valid cases.
- [Shop interaction regressions in `WorldScene`/`UIScene`] → Reuse existing supplier activation/screen and target types, render supplier entities only in interior worlds, and test enter/approach/restock/exit/travel cleanup.
- [Home channel lock/upkeep interactions confuse residence entry or corrupt saves] → Gate only `ENTER_BUILDING`, keep exit/travel/validation independent of current channel state, and test locked/unlocked/lapsed-lease/save-load scenarios.
- [Map sizes/interiors create generator parity or build-size issues] → Extend deterministic generator with parity tests; no new binary assets, so build size impact is limited to map JSON/contracts; verify build and map tests.
- [Schema stays `7` but old saves have no new items/buildings] → New content IDs are additive; partial inventory/maps remain valid, loaded validation only checks existing state against active content, and content version `1.10.0` is emitted on new saves.

## Migration Plan

1. Extend building kinds, interior marker validation, shop/residence content, new candies/suppliers, and generator outputs for expanded districts/interiors; regenerate maps and update content/map tests/docs.
2. Add interior supplier world entities/targets and residence channel-gated `ENTER_BUILDING` behavior with core/world/UI error-path tests and docs.
3. Update factories/E2E/QA coverage for expanded markers, shop restock inside interiors, residence access, save/load inside interiors, schema `7`/content `1.10.0`, and docs/AC29; run full verification before archive.
4. No schema migration is introduced; existing schema `7` saves load unchanged and old interior IDs remain valid. Rollback is a revert of content/map/world changes; saves made inside newly added buildings would reference content absent after rollback and must be rejected/handled by their validation, so pre-release rollback is simple and post-release rollback requires discarding/migrating such saves.

## Open Questions

None.
