# city-maps Specification

## Purpose

Define larger playable city district maps populated with buildings, roads, parks, plazas, alleys, and props while preserving walkable marker anchors, collision correctness, and dataset/TMJ parity.

## Requirements

### Requirement: Expand district map dimensions and bounds

The shipped districts SHALL grow by 4–5× in tile area while keeping `16×16` tiles, the embedded `tileset-16` contract, district IDs, spawn points, marker coordinates/order, and marker content IDs unchanged. `downtown` MUST be `44×26` tiles (`704×416` px, `4.77×` area) and `uptown` MUST be `52×30` tiles (`832×480` px, `4.64×` area), with matching `DistrictDefinition.bounds`.

#### Scenario: Shipped maps are 4–5x larger

- **GIVEN** the shipped `downtown.tmj` and `uptown.tmj` maps
- **WHEN** their dimensions and areas are compared with the former `20×12` and `24×14` maps
- **THEN** downtown is `44×26` (`4.77×` area) and uptown is `52×30` (`4.64×` area), both within the 4–5× target

#### Scenario: Gameplay anchors survive expansion

- **GIVEN** the expanded maps and updated content bounds
- **WHEN** a new game or travel loads a district
- **THEN** downtown spawn remains `(80, 96)` with Mara, Candy Wholesaler, and City Charity at `(112, 96)`, `(160, 96)`, `(208, 96)`, and uptown spawn remains `(96, 112)` with Jules, Uptown Supplier, and Uptown Charity at `(128, 112)`, `(176, 112)`, `(224, 112)`

### Requirement: Populate maps with buildings and city landmarks

Both districts SHALL contain visible multi-tile buildings, roads, sidewalks, parks, plazas, alleys, and props using the existing tileset. Building and prop footprints MUST be solid where appropriate, and walkable paths, markers, and spawn MUST remain open. Content validation MUST still enforce tileset metadata, dimensions, marker references/bounds, spawn match, and spawn walkability.

#### Scenario: Buildings and landmarks are present

- **GIVEN** the generated ground tile layer for each district
- **WHEN** tile variety and feature presence are inspected
- **THEN** each map has at least 30 distinct ground tile GIDs including road/sidewalk/building tiles, and each has its documented landmarks (downtown plaza/park/alleys/civic forecourt; uptown marble plaza/candy promenade/pond park/civic hall/service alley)

#### Scenario: Building footprints block movement while paths stay open

- **GIVEN** the expanded collision layer
- **WHEN** the player attempts to walk through a building or solid prop footprint
- **THEN** the collision grid marks those tiles solid while spawn, markers, and sidewalk/road/park paths remain walkable

#### Scenario: Maps remain one connected walkable space

- **GIVEN** the collision layer for either expanded district
- **WHEN** a flood fill starts at the spawn tile
- **THEN** every non-solid tile and every marker tile is reachable from spawn, with no isolated walkable pockets

### Requirement: Regenerate and verify map contracts from one source

`scripts/generate-district-maps.mjs` (exposed as `npm run generate:maps`) SHALL deterministically generate both shipped `.tmj` files and `src/content/district-maps.ts`, and `src/content/dataset.ts` SHALL import/re-export those contracts with matching bounds. Tests MUST assert `.tmj`/dataset layer/marker/tileset parity, validation, area growth, building/landmark presence, and connectivity.

#### Scenario: Generated files match shipped contracts

- **GIVEN** the repository after running `npm run generate:maps`
- **WHEN** the content tests compare shipped `.tmj` layers, markers, and tilesets with the dataset map contracts
- **THEN** they are identical and content validation reports no issues

#### Scenario: Expansion is verified without schema or dependency changes

- **GIVEN** the full verification commands
- **WHEN** tests, typechecks, lint, boundary check, and production build run
- **THEN** they pass with no save schema bump, content-version change, dependency change, or Dockerfile/compose change; host visual map QA and Docker verification remain recorded as pending/skipped where unavailable
