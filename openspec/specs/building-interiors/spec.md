# building-interiors Specification

## Purpose

Define enterable city buildings with content-validated definition/interior-map contracts, walkable exterior door markers, deterministic enter/exit transitions, persisted interior location, and save migration.

## Requirements

### Requirement: Define and validate enterable buildings

The content dataset SHALL define `buildings` and district `buildingIds` at content version `1.6.0`. Validation MUST reject duplicate/empty IDs, empty names/prompts/descriptions/exit prompts, unknown districts, unknown/duplicate/foreign district references, nonpositive bounds, nonfinite points, missing interior maps, invalid interior layers/tileset, bounds mismatch, and non-walkable spawn/exit points.

#### Scenario: Shipped buildings validate

- **GIVEN** the shipped content dataset with four buildings and generated interior maps
- **WHEN** content validation runs
- **THEN** validation reports no issues, `ContentRegistry` exposes all buildings with district membership, and each building's interior map matches its bounds and walkable points

#### Scenario: Reject invalid building content

- **GIVEN** a dataset with a duplicate building ID, empty field, unknown district, missing interior map, bounds mismatch, solid border/point, or duplicate/cross-district district reference
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending building/district/map field

### Requirement: Support building map markers and interior maps

District maps SHALL support `building` markers referencing district buildings at their walkable `exteriorPosition`; every building MUST have exactly one marker in its district map. Generated `.tmj` files and dataset contracts MUST remain in parity.

#### Scenario: Maps include building markers and interiors

- **GIVEN** the generated district and interior maps
- **WHEN** markers and maps are validated/extracted
- **THEN** each district has its two building markers at the configured exterior positions on walkable tiles, existing markers are unchanged, and each interior map has solid walls/props, walkable spawn/exit tiles, and no object markers

#### Scenario: Reject invalid building markers

- **GIVEN** a building marker with missing/unknown/foreign content ID, duplicate marker, out-of-bounds coordinates, mismatched position, solid exterior tile, or a district missing a building marker
- **WHEN** content/map validation runs
- **THEN** validation rejects it with a readable message and no session starts

### Requirement: Enter and exit buildings deterministically

`ENTER_BUILDING { buildingId }` SHALL be a playing-only deterministic command for known current-district buildings when not already inside; it sets interior location/spawn/up and emits `BuildingEntered`. `EXIT_BUILDING {}` SHALL be playing-only when inside, clearing interior location and returning to the exterior point facing down with `BuildingExited`. Both MUST consume no time/RNG/money and reject invalid commands unchanged.

#### Scenario: Enter and exit a building

- **GIVEN** the player is playing near a building entrance in the matching district
- **WHEN** they activate the building prompt and later exit from inside
- **THEN** entry sets `player.interiorId`, `interiorSpawn`, and facing `up` with `BuildingEntered`; exit clears `interiorId`, sets `exteriorPosition` and facing `down` with `BuildingExited`; clock, RNG, money, heat, inventory, and stats stay unchanged; invalid status/unknown/wrong-district/already-inside/not-inside commands reject unchanged

#### Scenario: Travel clears interior state

- **GIVEN** the player is inside a building
- **WHEN** a valid `TRAVEL_TO_DISTRICT` succeeds
- **THEN** the destination district spawn/facing/visited/time/RNG rules apply as before and `player.interiorId` is absent

### Requirement: Load, render, and persist building interiors

World scenes SHALL load the matching interior map/collision/exit target when inside and show the building name in the HUD; preload SHALL include all interior maps. Save schema `5` SHALL persist `player.interiorId`, validate known/current-district buildings, restore invalid interior positions to the building spawn, migrate schema `4` saves to schema `5` without altering state, and chain older schemas through `1 -> 2 -> 3 -> 4 -> 5`.

#### Scenario: Build interior world and HUD

- **GIVEN** the player enters a shipped building
- **WHEN** the world and HUD refresh
- **THEN** the interior map loads with its collision bounds, the exit prompt appears near `interiorExit`, the HUD shows the building name, and no new entity sprites/modal/hotkey are introduced

#### Scenario: Save/load and migration preserve interior location

- **GIVEN** a save created while inside a building or a legacy schema `4` save outside
- **WHEN** the save is loaded/imported
- **THEN** the interior state and position restore (or invalid interior positions reset to building spawn with notification), legacy schema `4` saves migrate to schema `5` with unchanged state/metadata, schema `1..3` chain to `5`, and new saves emit schema `5`/content `1.6.0`
