# Spec Delta

## MODIFIED Requirements

### Requirement: Define and validate enterable buildings

The content dataset SHALL define `buildings` and district `buildingIds` at content version `1.10.0`, with eight buildings classified as `venue`, `shop`, or `residence` and validated fields/maps/channel requirements. Validation MUST reject duplicate/empty IDs, invalid kinds, unknown districts/channels, duplicate or foreign district references, invalid bounds/maps/layers/tilesets, and non-walkable spawn/exit or marker points.

#### Scenario: Shipped buildings validate

- **GIVEN** the shipped content dataset with eight buildings and generated interior maps
- **WHEN** content validation runs
- **THEN** validation reports no issues at `contentVersion` `1.10.0`, `ContentRegistry` exposes all buildings with district membership and building kind, there are four `shop`, two `venue`, and two `residence` buildings, and every interior map matches its bounds and walkable points

#### Scenario: Reject invalid building content

- **GIVEN** a dataset with a duplicate building ID, empty field, invalid kind, unknown district or channel requirement, missing interior map, bounds mismatch, solid border/point, or duplicate/cross-district district reference
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending building, district, channel, or map field

### Requirement: Support building map markers and interior maps

District maps SHALL support `building` markers referencing district buildings at their walkable `exteriorPosition`; every building MUST have exactly one marker in its district map. Interior maps MAY contain validated `supplier` markers for shops and MUST otherwise be empty; interiors maintain solid walls/props, walkable reachable spawn/exit/supplier points, and generated `.tmj`/dataset parity.

#### Scenario: Maps include building markers and interiors

- **GIVEN** the generated district and interior maps
- **WHEN** markers and maps are validated/extracted
- **THEN** each district has four building markers at the configured exterior positions on walkable tiles, existing markers kept their coordinates/order/content IDs with new anchors appended, shop interiors have valid supplier markers, venue and residence interiors have empty object layers, and each interior has solid walls/props with walkable reachable spawn/exit/supplier points

#### Scenario: Reject invalid building markers

- **GIVEN** a building marker with missing/unknown/foreign content ID, duplicate marker, out-of-bounds coordinates, mismatched position, solid exterior tile, or a district missing a building marker, or an interior supplier marker that is unknown/duplicate/outside its district interaction list/out of bounds/solid/unreachable, or an interior marker in a venue/residence
- **WHEN** content/map validation runs
- **THEN** validation rejects it with a readable message and no session starts

### Requirement: Enter and exit buildings deterministically

`ENTER_BUILDING { buildingId }` SHALL be a playing-only deterministic command for known current-district buildings when not already inside and any required channel is unlocked; it sets interior location/spawn/up and emits `BuildingEntered`. `EXIT_BUILDING {}` SHALL be playing-only when inside, clearing interior location and returning to the exterior point facing down with `BuildingExited`. Both MUST consume no time/RNG/money and invalid commands reject unchanged.

#### Scenario: Enter and exit a building

- **GIVEN** the player is playing near an ungated building entrance in the matching district
- **WHEN** they activate the building prompt and later exit from inside
- **THEN** entry sets `player.interiorId`, `interiorSpawn`, and facing `up` with `BuildingEntered`; exit clears `interiorId`, sets `exteriorPosition` and facing `down` with `BuildingExited`; clock, RNG, money, heat, inventory, and stats stay unchanged; invalid status/unknown/wrong-district/already-inside/not-inside commands reject unchanged

#### Scenario: Channel-gated building rejects locked entry

- **GIVEN** a residence building requires `home` and `channels.home.unlocked` is false
- **WHEN** `ENTER_BUILDING` is dispatched for that residence
- **THEN** it rejects with `BUILDING_CHANNEL_LOCKED` and a readable reason mentioning the Home lease and Channels screen, leaving state/time/RNG/money/events unchanged; when the channel is unlocked, entry succeeds, and an already-entered residence can still be exited after a later channel lock

#### Scenario: Travel clears interior state

- **GIVEN** the player is inside a building
- **WHEN** a valid `TRAVEL_TO_DISTRICT` succeeds
- **THEN** the destination district spawn/facing/visited/time/RNG rules apply as before and `player.interiorId` is absent

### Requirement: Load, render, and persist building interiors

World scenes SHALL load the matching interior map/collision with exit and validated supplier targets/entities, show the building name in the HUD, and preload all interior maps via relative URLs. Save schema `7` persists `player.interiorId`, validates known/current-district buildings and interior positions, restores invalid positions to building spawn, chains older schemas through `1→7`, and supports content version `1.10.0`; no new migration is introduced by this change.

#### Scenario: Build interior world and HUD

- **GIVEN** the player enters a shop, venue, or residence
- **WHEN** the world and HUD refresh
- **THEN** the interior map loads with collision bounds, the exit prompt appears near `interiorExit`, shop interiors render supplier entities/targets with restock prompts while venue/residence interiors render exit only, the HUD shows the building name, and no new modal or hotkey is introduced

#### Scenario: Save/load and migration preserve interior location

- **GIVEN** a save created while inside a shop or residence, a save while inside an older building, or a legacy schema `4` save outside
- **WHEN** the save is loaded/imported
- **THEN** schema `7` interior state and position restore (or invalid interior positions reset to building spawn with notification), legacy schema `4` chains through `4→5→6→7` with unchanged state/metadata, new saves emit schema `7`/content `1.10.0`, and saved interiors remain structurally valid even when a residence's Home channel is currently locked
