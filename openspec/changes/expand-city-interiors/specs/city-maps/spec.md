# Spec Delta

## MODIFIED Requirements

### Requirement: Expand district map dimensions and bounds

The shipped districts SHALL expand to `downtown` `56×34` tiles (`896×544` px) and `uptown` `64×38` tiles (`1024×608` px) while keeping `16×16` tiles, the embedded `tileset-16` contract, district IDs, spawn points, and all existing marker coordinates/order/content IDs unchanged; new building/NPC/object markers MUST be appended at valid walkable positions with matching `DistrictDefinition.bounds` and full connectivity.

#### Scenario: Shipped maps are 4–5x larger

- **GIVEN** the shipped `downtown.tmj` and `uptown.tmj` maps
- **WHEN** their dimensions and bounds are inspected
- **THEN** downtown is `56×34` (`896×544` px) and uptown is `64×38` (`1024×608` px), both retain `16×16` tiles and the embedded tileset, and each `DistrictDefinition.bounds` matches its map pixel size

#### Scenario: Gameplay anchors survive expansion

- **GIVEN** the expanded maps and updated content bounds
- **WHEN** a new game or travel loads a district
- **THEN** downtown spawn remains `(80, 96)` with its existing `mara`, `candy-wholesaler`, `city-charity`, city-object, and building markers at their prior coordinates/content IDs, uptown spawn remains `(96, 112)` with its existing `jules`, `uptown-supplier`, `uptown-charity`, city-object, and building markers unchanged, and appended markers are in bounds on walkable tiles

### Requirement: Regenerate and verify map contracts from one source

`scripts/generate-district-maps.mjs` (exposed as `npm run generate:maps`) SHALL deterministically generate both shipped district `.tmj` files, all eight interior `.tmj` files, `src/content/district-maps.ts`, and `src/content/building-maps.ts`, and `src/content/dataset.ts` SHALL import/re-export those contracts with matching bounds. Tests MUST assert `.tmj`/dataset layer/marker/tileset parity, validation, dimensions, building/landmark presence, interior map parity, and connectivity.

#### Scenario: Generated files match shipped contracts

- **GIVEN** the repository after running `npm run generate:maps`
- **WHEN** the content tests compare shipped district/interior `.tmj` layers, markers, and tilesets with the dataset map contracts
- **THEN** they are identical and content validation reports no issues

#### Scenario: Expansion is verified without schema or dependency changes

- **GIVEN** the full verification commands
- **WHEN** tests, typechecks, lint, boundary check, and production build run
- **THEN** they pass with content version `1.10.0`, no save schema bump beyond existing `7`, and no dependency or Dockerfile/compose change; host visual map QA and Docker verification remain recorded as pending/skipped where unavailable
