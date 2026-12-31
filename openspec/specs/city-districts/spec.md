# city-districts Specification

## Purpose

Add a second city district with distinct content and map assets, deterministic district travel from a pause-menu City Map screen, world-map switching, and save migration so existing saves continue after district expansion.

## Requirements
### Requirement: Provide a second district with distinct content

The content dataset SHALL include a second district, `uptown`, with a valid embedded-tileset Tiled map, collision geometry, spawn point, and NPC/supplier/charity markers, using relative asset paths and a bumped content version.

#### Scenario: Validate the shipped two-district dataset

- **WHEN** content validation runs with the shipped dataset and map contracts
- **THEN** both `downtown` and `uptown` maps pass layer, tileset, marker-class, and `contentId` validation with no issues

#### Scenario: Include distinct Uptown content

- **WHEN** the `uptown` district is inspected
- **THEN** it has its own price/risk modifiers, a new NPC dialogue tree, a new candy and supplier, and a distinct charity interaction

#### Scenario: Reject an invalid second map

- **WHEN** the `uptown` map has missing layers, an external tileset source, wrong tileset metadata, or an unknown marker `contentId`
- **THEN** validation fails with readable issues naming the `uptown` map problem

### Requirement: Travel between districts deterministically

The simulation SHALL provide a `TRAVEL_TO_DISTRICT` command that validates the destination, moves the player to its spawn point facing down, marks the destination visited, advances the configured travel time, and consumes no RNG draw.

#### Scenario: Successful travel to Uptown

- **GIVEN** the player is playing in `downtown`
- **WHEN** the player dispatches `TRAVEL_TO_DISTRICT` for `uptown`
- **THEN** the player is in `uptown` at its spawn point facing down, `districts.uptown.visited` is true, the clock advances by `travelTimeCostMinutes`, and `DistrictTraveled` plus `ClockAdvanced` events are emitted

#### Scenario: Travel advances time and rolls over days

- **GIVEN** the clock is late on day 1 and travel cost crosses 1440 minutes
- **WHEN** valid travel resolves
- **THEN** the clock rolls into the next day and existing day-rollover autosave eligibility applies

#### Scenario: Invalid travel changes nothing

- **GIVEN** the player requests an unknown district, their current district, or travel while an encounter or arrest blocks play
- **WHEN** the command is validated
- **THEN** the command is rejected with state, clock, RNG, and visited flags unchanged

#### Scenario: Travel consumes no randomness

- **GIVEN** a known RNG state before travel
- **WHEN** valid travel resolves
- **THEN** the RNG state is unchanged and identical seeds/commands produce identical state and events

### Requirement: Render and switch the active district map

The world layer SHALL preload every configured district map using relative URLs and render the player's current district, rebuilding map layers, collision, markers, entities, prompts, and camera bounds when travel changes districts.

#### Scenario: Enter Uptown after travel

- **GIVEN** the player travels from `downtown` to `uptown`
- **WHEN** the world refreshes for the destination district
- **THEN** the `uptown` map, player, NPC, supplier, and charity markers appear at their configured positions and HUD district name matches `Uptown`

#### Scenario: Use Uptown interactions

- **GIVEN** the player is in `uptown` near its markers
- **WHEN** the player approaches and interacts
- **THEN** the prompt and interaction activate the Uptown NPC, supplier, or charity identifiers without changing gameplay rules in the world layer

#### Scenario: Load maps from a nested deployment path

- **GIVEN** the production build is served under a nested subpath
- **WHEN** both district maps load
- **THEN** all map requests resolve relatively with no missing-file errors

### Requirement: Provide a City Map screen from pause

The game SHALL provide a City Map screen opened from the pause menu that lists all districts, identifies the current district, shows visited state, allows selecting a non-current district to travel, and supports cancel/close without changing state.

#### Scenario: Open and read the City Map

- **GIVEN** the player is in a session in `downtown`
- **WHEN** the player selects City Map from the pause menu
- **THEN** the City Map lists `Downtown` as current and `Uptown` as available with its visited state

#### Scenario: Travel from the City Map

- **GIVEN** the City Map is open and `uptown` is not the current district
- **WHEN** the player confirms travel to `uptown`
- **THEN** `TRAVEL_TO_DISTRICT` is dispatched, the pause/city-map modals close after success, and the world shows Uptown

#### Scenario: Cancel City Map or reject current district

- **GIVEN** the City Map is open
- **WHEN** the player cancels or selects the current district
- **THEN** the current district cannot be traveled to, state and time are unchanged, and Escape returns to the pause menu

### Requirement: Migrate version 1 saves for district expansion

The save schema SHALL advance to version 2, and loading or importing a valid version 1 save SHALL backfill runtime district, NPC, and channel state for newly added content without changing existing progress, RNG, or envelope ownership.

#### Scenario: Load a version 1 save after adding Uptown

- **GIVEN** a valid schema version 1 save created with only Downtown
- **WHEN** the save is loaded or imported with the two-district content
- **THEN** migration sets schema version 2, preserves all existing state/RNG/progress, and adds `uptown` as unvisited plus runtime state for new NPCs/channels

#### Scenario: Persist travel and restore it

- **GIVEN** the player travels to Uptown and saves
- **WHEN** the save is loaded later
- **THEN** the player is restored in Uptown at their saved position and facing with visited flags and clock intact

#### Scenario: Reject corrupt or future saves

- **GIVEN** a schema version 2 save missing required runtime state, or a version newer than 2
- **WHEN** load or import is attempted
- **THEN** it is rejected with a readable error and existing storage/active session is unchanged
