# Spec Delta

## ADDED Requirements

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
