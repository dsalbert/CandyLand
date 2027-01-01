# Proposal

## Why

The current districts have only four enterable buildings, and all four interiors are decorative spaces with an exit target and no indoor gameplay. Expanding the district maps and adding functional shops and rentable residences makes the city denser and gives interiors a purpose while reusing existing deterministic supplier, inventory, home-channel lease/upkeep, interior persistence, and map-generation systems.

## What Changes

- Expand the generated `downtown` map from `44×26` (`704×416` px) to `56×34` (`896×544` px) and `uptown` from `52×30` (`832×480` px) to `64×38` (`1024×608` px), preserving district IDs, spawn points, existing marker coordinates/order/content IDs, walkability, and full spawn/marker connectivity.
- Add content version `1.10.0` with building kinds (`venue`, `shop`, `residence`), channel-gated residence access, and four new enterable buildings—two shops (`downtown-corner-store`, `uptown-candy-atelier`) and two rentable residences (`downtown-rosewood-loft`, `uptown-sugar-heights`)—for eight enterable buildings and eight generated interiors total.
- Extend interior map contracts to allow validated `supplier` markers inside shops while keeping venue/residence interiors free of supplier markers. Reclassify existing `downtown-sweet-spot` and `uptown-confectionery` as shops with interior supplier counters, and add two shop-exclusive candies (`berry-bonbon`, `peppermint-bark`) with corresponding suppliers.
- Reuse the existing `BUY_CANDY_STOCK` supplier screen/command in shop interiors; no new economy command is introduced.
- Make residences usable as the player's living spaces by linking them to the existing `home` sales channel lease: `home` costs `$120`, charges `$10/day` upkeep, grants `+10` capacity, and now also permits entering residence buildings. Locked residence entry rejects with a readable `BUILDING_CHANNEL_LOCKED` error and changes nothing; no second rental command or currency is added.
- Keep save schema at `7` (no new persisted fields; `player.interiorId` already persists interior location); new saves use content version `1.10.0`. Update tests/docs/QA and add acceptance criterion AC29.

## Capabilities

### New Capabilities

- `city-shops`: Functional shop buildings with validated interior supplier markers/entities, interior restock interactions using existing supplier rules, and shop-exclusive candy/supplier content.
- `city-housing`: Rentable residence buildings gated by the existing `home` channel lease, with walkable generated apartment interiors and persistent interior location.

### Modified Capabilities

- `building-interiors`: Building kinds, interior `supplier` marker contracts, residence channel-gated entry semantics, interior supplier rendering/targets, and schema/content-version validation.
- `city-maps`: Expanded district map dimensions, preserved existing anchors/marker order, and new building markers/footprints with full connectivity.
- `save-management`: Content version becomes `1.10.0` while schema remains `7`; no new migration is required.

## Impact

- **Content/core:** building kinds/required-channel validation, interior map marker validation/entities, new candies/suppliers/buildings, generated district and interior map contracts, `ENTER_BUILDING` channel-gate error path, loaded-state validation compatibility, content version `1.10.0`.
- **Game/UI/world:** `buildInteriorWorld` supplier entities/targets, `WorldScene` interior rendering/interactions, existing supplier restock screen reuse, readable locked-residence toast via existing error path, no new screens/hotkeys/precedence rules.
- **Maps/assets:** deterministic generator expansion of district maps and creation of four new interiors plus updated shop interior maps; existing marker/element contracts and relative asset URLs preserved.
- **Tests/docs:** content/map/core/world/integration/replay/UI/Playwright coverage, architecture/README/NOTES/AGENTS/QA/browser-automation updates, AC29.
- **Acceptance criteria:** introduces AC29 for expanded interiors, shops, and rentable residences.
- **Environment Impact:** No new npm packages, system libraries, external assets, services, ports, volumes, environment variables, or test tooling are required; `Dockerfile` and `docker-compose.yml` require no changes. Live browser/visual QA and Docker-level verification remain host-side checks recorded as pending/skipped when unavailable in the agent container.
