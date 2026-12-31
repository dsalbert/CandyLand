# save-management Specification

## Purpose

Define versioned save envelopes, fixed save slots, continue selection, corrupt-slot and storage-error isolation, migrations, import/export semantics, and deterministic continuation across loads.

## Requirements
### Requirement: Save envelope has one schema version and content version

Each save SHALL be a `candyland-save` envelope containing `schemaVersion`, `contentVersion`, `saveId`, `slotId`, `savedAt`, `playtimeMs`, and `state`. Versioning MUST exist only on the envelope and never inside game state; loading MUST migrate supported versions and reject unsupported versions without modifying stored data.

#### Scenario: Round-trip an envelope

- **GIVEN** an active game state with a known seed and progress
- **WHEN** the state is serialized into a save envelope and parsed again
- **THEN** the resulting envelope and state are deeply equal and contain a single schema version on the envelope

#### Scenario: Reject an unsupported version

- **GIVEN** a stored envelope whose schema version is newer than supported
- **WHEN** the player attempts to load it
- **THEN** loading fails with a readable error and the stored envelope is unchanged

#### Scenario: Migrate a supported older version

- **GIVEN** a save using an older schema version with a registered migration
- **WHEN** the save is loaded
- **THEN** the migration runs and the converted state loads successfully

### Requirement: Restrict manual saves by game status

Manual saving SHALL be allowed only while status is `playing`. Saves in `policeEncounter` or `arrested` MUST be rejected without modifying any slot. Autosave MUST run only after any valid domain command (for example rest, sale, restock, donation, or a successful bribe) increments `clock.day` while status is `playing`.

#### Scenario: Block manual save during encounter or arrest

- **GIVEN** the game status is `policeEncounter` or `arrested`
- **WHEN** a manual save is requested
- **THEN** the save is rejected and every slot remains unchanged

#### Scenario: Autosave on day rollover

- **GIVEN** the game is `playing` and any valid domain command advances the clock into a new day
- **WHEN** the command completes
- **THEN** the session writes the post-command state to the `autosave` slot without modifying manual slots

#### Scenario: Autosave on a non-rest midnight rollover

- **GIVEN** the game is `playing`, the clock is 23:55 on day 1, and a valid sale, restock purchase, donation, or successful bribe advances the clock past 1440 minutes into day 2
- **WHEN** the command completes
- **THEN** the session writes the day-2 post-command state to the `autosave` slot without modifying manual slots

#### Scenario: No autosave during encounter or arrest

- **GIVEN** the game status is `policeEncounter` or `arrested`
- **WHEN** the session evaluates autosave
- **THEN** no autosave write occurs

### Requirement: Provide fixed slots and continue selection

The save system SHALL provide three manual slots (`slot-1`, `slot-2`, `slot-3`) and one `autosave` slot. Continue MUST select the valid save with the highest `savedAt` across all slots, MUST ignore corrupt or invalid slots, MUST break equal-`savedAt` ties deterministically by slot priority `slot-1` > `slot-2` > `slot-3` > `autosave`, and MUST report that no valid save exists when none are loadable.

#### Scenario: List fixed slots

- **GIVEN** one manual slot is occupied and the others are empty
- **WHEN** save slots are listed
- **THEN** exactly four slot entries are returned, with the occupied slot containing metadata and empty slots marked as not existing

#### Scenario: Continue chooses the latest valid save

- **GIVEN** two valid slots with different saved timestamps and one corrupt slot with the newest timestamp
- **WHEN** Continue selects a save
- **THEN** the valid slot with the highest timestamp is selected

#### Scenario: Continue breaks timestamp ties deterministically

- **GIVEN** `slot-2` and `autosave` both contain valid saves with the same `savedAt` timestamp
- **WHEN** Continue selects a save
- **THEN** `slot-2` is selected because the slot priority is `slot-1` > `slot-2` > `slot-3` > `autosave`

#### Scenario: Continue with no valid saves

- **GIVEN** all slots are empty or corrupt
- **WHEN** Continue selects a save
- **THEN** it reports that no valid save exists

### Requirement: Isolate corrupt slots and report storage failures

Slot listing MUST isolate corrupt or unparseable entries as metadata with a corrupt flag and readable error without failing other slots. Storage unavailability and quota failures MUST surface as typed errors, and a failed write MUST NOT alter existing slot contents. Unavailable storage MUST fail slot-backed operations with typed `unavailable` while active-session export remains available.

#### Scenario: Corrupt slot does not break listing

- **GIVEN** one stored slot contains invalid JSON and another contains a valid save
- **WHEN** slots are listed
- **THEN** the corrupt slot is reported with `corrupt: true` and an error message while the valid slot's metadata is returned normally

#### Scenario: Quota failure preserves existing slot

- **GIVEN** an occupied slot and a storage adapter that rejects writes with a quota error
- **WHEN** a save write fails
- **THEN** the quota error is surfaced and the previously stored slot remains readable and unchanged

#### Scenario: Unavailable storage is reported

- **GIVEN** browser storage is unavailable
- **WHEN** the save system lists or writes slots
- **THEN** a typed unavailable error is surfaced without crashing the session

#### Scenario: Unavailable storage disables slot operations but allows active-session export

- **GIVEN** browser storage is unavailable and an active game session exists in memory
- **WHEN** the player attempts slot-backed list, save, load, delete, import, or export operations
- **THEN** each fails with a typed `unavailable` error, stored data is untouched, and exporting the active in-memory session still produces valid `candyland-save` JSON

### Requirement: Overwrite and delete slot semantics

Overwriting an occupied manual slot SHALL replace its envelope and generate a new `saveId` with updated metadata. Deleting a slot MUST mark it empty and MUST NOT affect other slots.

#### Scenario: Overwrite an occupied slot

- **GIVEN** a manual slot contains a save
- **WHEN** a new save is written to that slot after confirmation
- **THEN** the slot contains the new state, a new `saveId`, and updated `savedAt`

#### Scenario: Delete one slot

- **GIVEN** two occupied slots
- **WHEN** one slot is deleted
- **THEN** the deleted slot is empty and the other slot remains unchanged

### Requirement: Validate import and override target slot

Importing JSON SHALL validate the envelope, apply supported migrations, validate content references and state invariants before writing, and MUST NOT overwrite existing saves on invalid input. On valid import, the selected targeting manual slot MUST override `envelope.slotId` while preserving `saveId`; importing into `autosave` MUST be rejected.

#### Scenario: Valid import targets the selected slot

- **GIVEN** a valid save exported from `slot-1`
- **WHEN** the player imports it into `slot-3`
- **THEN** the stored envelope has `slotId` `slot-3`, preserves the original `saveId`, and is loadable

#### Scenario: Reject invalid import without overwriting

- **GIVEN** an occupied target slot
- **WHEN** the player imports malformed JSON, a missing-field envelope, or an unsupported version
- **THEN** an error is shown and the occupied slot remains unchanged

#### Scenario: Reject import with missing content

- **GIVEN** an otherwise valid save referencing a district or item that does not exist in current content
- **WHEN** the player imports it
- **THEN** the import is rejected with a readable error and no slot is overwritten

#### Scenario: Reject import into autosave

- **GIVEN** a valid save file
- **WHEN** the player selects `autosave` as the import target
- **THEN** the import is rejected without modifying any slot

### Requirement: Restore state and sanitize loaded positions

Loading SHALL restore district, player position and facing, money, heat, reputation, inventory, clock, flags, stats, status, and RNG state. A loaded position outside district bounds or overlapping a solid tile MUST fall back to the district spawn point with a notification. Loading SHALL reject unknown content IDs without modifying the active session.

#### Scenario: Reload after browser refresh

- **GIVEN** the player saved progress while playing and storage was refreshed
- **WHEN** the player loads that slot
- **THEN** all saved state including RNG is restored

#### Scenario: Out-of-bounds position falls back to spawn

- **GIVEN** a save contains a player position outside the district bounds or inside a solid tile
- **WHEN** the save loads
- **THEN** the player is placed at the district spawn point and a notification is emitted

#### Scenario: Unknown content rejects load

- **GIVEN** a save references an item or district not present in the active content registry
- **WHEN** loading is attempted
- **THEN** loading is rejected with a readable error and the current session is not modified

### Requirement: Export save envelope data

Exporting a slot SHALL produce JSON containing the same envelope data stored for that slot. Serialization failures MUST be reported as readable errors and MUST NOT corrupt stored data. Slot-backed export requires readable storage; exporting the active in-memory session SHALL produce a `candyland-save` envelope from current state using generated metadata with `slot-1` as fallback `slotId` and MUST NOT require storage access.

#### Scenario: Export an occupied slot

- **GIVEN** an occupied save slot
- **WHEN** the slot is exported
- **THEN** the output parses as a `candyland-save` envelope equal to the stored envelope

#### Scenario: Export the active session without storage

- **GIVEN** an active in-memory session and unavailable storage
- **WHEN** the active session is exported
- **THEN** valid `candyland-save` JSON is produced and no storage read is attempted

### Requirement: Persist playtime as envelope metadata

A save envelope SHALL track accumulated active visible playtime in `playtimeMs`. Loading MUST carry the saved total forward, and playtime MUST NOT affect deterministic simulation state or events.

#### Scenario: Playtime accumulates across load and save

- **GIVEN** a loaded save with 5000 ms of playtime
- **WHEN** the player plays 2000 ms while active and visible and saves again
- **THEN** the new envelope records 7000 ms and simulation state is unaffected by the accumulation
