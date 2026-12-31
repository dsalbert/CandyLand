# city-objects Specification

## Purpose

Define interactive city objects placed in district maps, with content validation, map markers, world prompts, and inspect/rest modal interactions using existing deterministic time and modal rules.

## Requirements

### Requirement: Define and validate interactive city objects

The content dataset SHALL define `cityObjects` (`id`, `name`, `prompt`, `description`, `action: 'inspect' | 'rest'`) and district `cityObjectIds` at content version `1.5.0`. Validation MUST reject duplicate/empty IDs, empty names/prompts/descriptions, invalid actions, unknown/duplicate district object references, and duplicate membership across districts.

#### Scenario: Shipped city objects validate

- **GIVEN** the shipped content dataset with `cityObjects` and district `cityObjectIds`
- **WHEN** content validation runs
- **THEN** validation reports no issues, the registry exposes all eight city objects with valid actions/descriptions/prompts, and Downtown/Uptown list their four objects

#### Scenario: Reject invalid city object content

- **GIVEN** a dataset with a duplicate object ID, empty name/prompt/description, unknown action, unknown district reference, duplicate reference, or object listed in two districts
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending city object/district field

### Requirement: Support interactive object map markers

Tiled `objects` layers SHALL accept an `object` marker class/type whose `contentId` references a `CityObjectId` in the map's district. Markers MUST be finite, in-bounds, unique per map, and reference known district objects; generator output and `.tmj`/dataset contracts MUST match.

#### Scenario: Maps include interactive object markers

- **GIVEN** the generated `downtown.tmj` and `uptown.tmj` maps
- **WHEN** markers are extracted and validated
- **THEN** each map contains its four `object` markers with the correct content IDs in addition to the unchanged spawn/NPC/supplier/charity markers, and each marker has a walkable adjacent tile within interaction radius

#### Scenario: Reject invalid object markers

- **GIVEN** an object marker with an unknown content ID, an object from another district, duplicate marker, missing contentId, or out-of-bounds coordinates
- **WHEN** map/content validation runs
- **THEN** validation rejects it with a readable message and does not start a session

### Requirement: Present inspect and rest interactions for city objects

World markers SHALL create interaction targets for city objects using content prompts, and activating one MUST open a `cityObject` modal showing its description. `inspect` shows Close only; `rest` previews `restTimeCostMinutes` and dispatches `REST_OR_ADVANCE_TIME`. Escape closes back to the world with no new hotkey; success closes, failure stays open inline, and no RNG is consumed.

#### Scenario: Inspect a landmark

- **GIVEN** the player is near a fountain/clock landmark in range
- **WHEN** they interact and open its object screen
- **THEN** the object prompt is shown in-world, the modal shows its name/description and Close action, and closing returns to the world without changing state, clock, or RNG

#### Scenario: Rest on a bench

- **GIVEN** the player is playing near a `rest` bench with heat above zero and the clock at a decay boundary
- **WHEN** they confirm Rest in the object modal
- **THEN** `REST_OR_ADVANCE_TIME` advances the clock by `restTimeCostMinutes` (`60`), applies normal passive decay/upkeep/autosave rules, consumes no RNG, closes the modal on success, and returns world control

#### Scenario: Rest failure keeps the modal open

- **GIVEN** a non-playing status or an invalid/unknown object state
- **WHEN** Rest is attempted
- **THEN** Rest is disabled or rejected with a readable inline message, the modal stays open, and state/clock/RNG/events remain unchanged

#### Scenario: Object interactions fit input and layout rules

- **GIVEN** the `cityObject` modal is open at `640x360`
- **WHEN** the player presses P/I/Tab/Escape or inspects the layout
- **THEN** contextual shortcuts are ignored, Escape closes only the object modal, no new global hotkey is introduced, and the panel/controls fit without overlap
