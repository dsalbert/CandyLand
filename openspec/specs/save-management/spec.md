# save-management Specification

## Purpose

Define versioned save envelopes, fixed save slots, continue selection, corrupt-slot and storage-error isolation, migrations, import/export semantics, and deterministic continuation across loads.

## Requirements
### Requirement: Save envelope has one schema version and content version

Each save SHALL be a `candyland-save` envelope containing `schemaVersion`, `contentVersion`, `saveId`, `slotId`, `savedAt`, `playtimeMs`, and `state`. Versioning MUST exist only on the envelope and never inside game state; loading MUST migrate supported versions and reject unsupported versions without modifying stored data. The current schema version SHALL be `6` with full chain support `1→6` including a `5→6` trial migration; new saves use content version `1.7.0`.

#### Scenario: Round-trip an envelope

- **GIVEN** an active game state with a known seed and progress
- **WHEN** the state is serialized into a save envelope and parsed again
- **THEN** the resulting envelope and state are deeply equal and contain a single schema version on the envelope

#### Scenario: Reject an unsupported version

- **GIVEN** a stored envelope whose schema version is newer than supported version `6`
- **WHEN** the player attempts to load it
- **THEN** loading fails with a readable error and the stored envelope is unchanged

#### Scenario: Migrate a supported older version

- **GIVEN** a save using an older schema version with a registered migration
- **WHEN** the save is loaded
- **THEN** the migration runs and the converted state loads successfully

#### Scenario: Migrate a schema v5 save to v6

- **GIVEN** a schema version `5` save with status `jailed` and `jail = { releaseDay: 2, bailAmount: 100 }`, and another schema version `5` save with status `playing`
- **WHEN** the saves are loaded or imported
- **THEN** `schemaVersion` becomes `6`, the jailed save gains `jail.trialUsed = false`, the playing save gains no `trial` or `jail` field, both preserve progress/RNG/contentVersion/envelope metadata, stored data is untouched until a new save, and validation passes

#### Scenario: Migrate a schema v2 save to v3

- **GIVEN** a schema version `2` save whose `channels` map contains only legacy channel entries
- **WHEN** the save is loaded or imported
- **THEN** the v2→v3 channel backfill adds default runtime entries for missing active-content channels, the v3→v4 migration preserves playing/policeEncounter state without adding `jail`, the 4→5 and 5→6 migrations preserve state and add no trial fields, `schemaVersion` becomes `6`, existing progress/RNG/contentVersion are preserved, stored data is untouched until a new save, and validation passes

#### Scenario: Migrate a schema v1 save through v2 to v3

- **GIVEN** a save using schema version `1` with only `downtown`/`mara`/`street` runtime entries
- **WHEN** the save is loaded or imported
- **THEN** the full migration chain runs through `5→6`, all current channels are present with defaults (`street` unlocked, passive channels locked), `schemaVersion` becomes `6`, no `jail` or `trial` field is added for a non-jailed status, and existing progress, RNG, and `contentVersion` are preserved

#### Scenario: Preserve unknown runtime entries for validation rejection

- **GIVEN** a legacy save containing an unknown channel or building entry not present in active content
- **WHEN** the save is migrated
- **THEN** the unknown entry is preserved and post-migration validation rejects it with a readable error

#### Scenario: Migrate a schema v3 save to v4

- **GIVEN** a schema version `3` save with status `playing` or `policeEncounter`, no `jail` field, and existing progress/RNG
- **WHEN** the save is loaded or imported
- **THEN** migration sets `schemaVersion` to `6` through the full chain, preserves state/progress/RNG/envelope metadata, adds no `jail` or `trial` field, leaves stored data untouched until a new save, and passes validation

#### Scenario: Migrate a legacy schema v3 arrested save to v4 jailed

- **GIVEN** a schema version `3` save with status `arrested`, a known clock/money/heat/inventory, and active content jail balance defaults
- **WHEN** the save is loaded or imported
- **THEN** migration converts status to `jailed`, adds deterministic `jail` terms (`releaseDay = clock.day + sentenceDays`, `bailAmount = bailCost`), applies booking money/candy confiscation and heat clamp, the 5→6 migration adds `trialUsed: false`, `schemaVersion` becomes `6`, preserves RNG/contentVersion/envelope metadata, leaves stored data untouched until a new save, and passes validation

#### Scenario: Migrate older schema saves through v6

- **GIVEN** a schema version `1`, `2`, `3`, or `4` save, including a legacy `arrested` state without interior or trial fields
- **WHEN** the save is loaded or imported
- **THEN** the full migration chain runs through `5→6`, `schemaVersion` becomes `6`, legacy booking and interior migrations remain intact, non-jailed states gain no `trial`/`jail` fields, `trialUsed` is `false` for migrated jailed states, and existing progress, RNG, and `contentVersion` are preserved

#### Scenario: Validate court and trial state invariants

- **GIVEN** a loaded state where `status` is `court` without `trial`, a non-court state with `trial`, `status` is `jailed` with a missing/non-boolean `trialUsed`, or `trial` has a non-integer/invalid round, persuasion, used-approach ID, release day, or bail amount
- **WHEN** the save is loaded or imported
- **THEN** validation rejects it with a readable error without modifying the active session or stored data

### Requirement: Restrict manual saves by game status

Manual saving SHALL be allowed only while status is `playing`. Saves in `policeEncounter`, `jailed`, or `court` MUST be rejected without modifying any slot. Autosave MUST run only after any valid domain command that increments `clock.day` and ends with status `playing` (for example rest, sale, restock, donation, successful bribe, a dismissed trial, or a jail release that advances time).

#### Scenario: Block manual save during encounter or arrest

- **GIVEN** the game status is `policeEncounter`, `jailed`, or `court`
- **WHEN** a manual save is requested
- **THEN** the save is rejected and every slot remains unchanged

#### Scenario: Autosave on day rollover

- **GIVEN** the game is `playing` and any valid domain command advances the clock into a new day while ending in `playing`
- **WHEN** the command completes
- **THEN** the session writes the post-command state to the `autosave` slot without modifying manual slots

#### Scenario: Autosave on a non-rest midnight rollover

- **GIVEN** the game is `playing`, the clock is 23:55 on day 1, and a valid sale, restock purchase, donation, or successful bribe advances the clock past 1440 minutes into day 2 while ending in `playing`
- **WHEN** the command completes
- **THEN** the session writes the day-2 post-command state to the `autosave` slot without modifying manual slots

#### Scenario: No autosave during encounter or arrest

- **GIVEN** the game status is `policeEncounter`, `jailed`, or `court`, or a `PRESENT_ARGUMENT` verdict returns the player to `jailed`
- **WHEN** the session evaluates autosave
- **THEN** no autosave write occurs

#### Scenario: Autosave after jail release day rollover

- **GIVEN** a `court` state whose final-round `PRESENT_ARGUMENT` reaches a dismissal and advances the clock into a later day with an unlocked upkeep channel, or a `jailed` state released by `SERVE_JAIL_TIME`/`PAY_BAIL` into a later day ending in `playing`
- **WHEN** the command completes
- **THEN** day-rollover upkeep applies, the post-command state is written to the `autosave` slot without modifying manual slots, and RNG is unchanged by upkeep/autosave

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

### Requirement: Present save and load screen

The game SHALL provide a save/load screen listing the three manual slots and the autosave slot with metadata including saved time and a progress summary where available. It MUST show empty and corrupt slot states and expose Save, Load, Delete, Export, and Import actions appropriate to each slot. The `autosave` row MUST disable or hide Save and Import while keeping Load, Delete, and Export available subject to storage.

#### Scenario: View occupied and empty slots

- **GIVEN** one slot contains a save and another is empty
- **WHEN** the player opens the save/load screen
- **THEN** the occupied slot shows its summary and the empty slot is available for a new save

#### Scenario: Corrupt slot is shown as an error entry

- **GIVEN** one stored slot contains corrupt data
- **WHEN** the player opens the save/load screen
- **THEN** that slot shows a readable error/corrupt indicator while other slots remain usable

#### Scenario: Autosave row omits Save and Import

- **GIVEN** the `autosave` slot contains a save
- **WHEN** the player views its row on the save/load screen
- **THEN** Save and Import are disabled or hidden while Load, Delete, and Export remain available

### Requirement: Confirm overwrite and delete actions

Saving to an occupied manual slot SHALL require explicit overwrite confirmation, and deleting a save slot SHALL require explicit confirmation. Canceling either confirmation MUST leave the stored slot unchanged.

#### Scenario: Cancel overwrite confirmation

- **GIVEN** a manual slot already contains a save
- **WHEN** the player chooses Save to that slot and cancels the overwrite prompt
- **THEN** the existing save remains unchanged

#### Scenario: Confirm overwrite

- **GIVEN** a manual slot contains a save and the player confirms overwrite
- **WHEN** the save completes
- **THEN** the slot contains the new state and updated metadata

#### Scenario: Delete with confirmation

- **GIVEN** an occupied slot and a confirmation prompt
- **WHEN** the player confirms deletion
- **THEN** the slot becomes empty and other slots are unaffected

### Requirement: Import and export through browser UI

The save/load screen SHALL export a selected slot as a downloadable JSON file and import a JSON file into a selected manual slot. Import MUST open the system file picker synchronously from the direct user gesture, clear the picker value so re-importing the same file works, restore focus afterward, and MUST show a readable error without overwriting existing saves on invalid input.

#### Scenario: Export a save

- **GIVEN** an occupied save slot exists
- **WHEN** the player chooses Export for that slot
- **THEN** the browser downloads a JSON file containing the complete save envelope

#### Scenario: Import into a selected manual slot

- **GIVEN** a valid CandyLand save JSON file and an empty manual target slot
- **WHEN** the player imports the file into that slot
- **THEN** the save appears in the target slot and can be loaded

#### Scenario: Re-import the same file

- **GIVEN** the player already imported a file once
- **WHEN** they import the same file again
- **THEN** the picker reports the change and the import is processed rather than ignored

#### Scenario: Reject invalid import without overwriting

- **GIVEN** an occupied target slot
- **WHEN** the selected file is malformed JSON, missing required fields, or uses an unsupported version
- **THEN** a readable error is shown and the occupied slot remains unchanged

#### Scenario: Cancel the file picker

- **GIVEN** the file picker is opened from the import action
- **WHEN** the player cancels the file dialog
- **THEN** focus returns to the save/load screen and no slot changes

### Requirement: Present storage and corrupt-slot errors

The save/load screen SHALL present readable errors for unavailable storage and quota failures and MUST keep the UI usable with existing saves intact. When storage is unavailable, slot-backed actions MUST be disabled with a readable warning and MUST NOT claim persistence, while active-session export remains available without storage. Corrupt slots MUST not be loadable and MUST remain eligible for deletion or overwrite confirmation.

#### Scenario: Storage quota failure is shown

- **GIVEN** browser storage rejects a save write due to quota
- **WHEN** the player attempts to save
- **THEN** a readable error is shown, existing saves remain unchanged, and the player can continue using the UI

#### Scenario: Storage unavailable is shown

- **GIVEN** browser storage is unavailable
- **WHEN** the player opens the save/load screen
- **THEN** a readable warning explains the unavailable storage and slot-backed Save, Load, Delete, Export, and Import actions are disabled

#### Scenario: Active-session export works without storage

- **GIVEN** storage is unavailable and a game session is active in memory
- **WHEN** the player chooses Export Current Session
- **THEN** a JSON download of the current in-memory `candyland-save` envelope is produced without reading or writing storage
