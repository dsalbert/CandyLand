# Spec Delta

## MODIFIED Requirements

### Requirement: Save envelope has one schema version and content version

Each save SHALL be a `candyland-save` envelope containing `schemaVersion`, `contentVersion`, `saveId`, `slotId`, `savedAt`, `playtimeMs`, and `state`. Versioning MUST exist only on the envelope and never inside game state; loading MUST migrate supported versions and reject unsupported versions without modifying stored data. The current schema version SHALL be `3`, with a content-aware v2→v3 channel backfill migration and v1→v2→v3 support.

#### Scenario: Round-trip an envelope

- **GIVEN** an active game state with a known seed and progress
- **WHEN** the state is serialized into a save envelope and parsed again
- **THEN** the resulting envelope and state are deeply equal and contain a single schema version on the envelope

#### Scenario: Reject an unsupported version

- **GIVEN** a stored envelope whose schema version is newer than supported version `3`
- **WHEN** the player attempts to load it
- **THEN** loading fails with a readable error and the stored envelope is unchanged

#### Scenario: Migrate a supported older version

- **GIVEN** a save using an older schema version with a registered migration
- **WHEN** the save is loaded
- **THEN** the migration runs and the converted state loads successfully

#### Scenario: Migrate a schema v2 save to v3

- **GIVEN** a schema version `2` save whose `channels` map contains only legacy channel entries
- **WHEN** the save is loaded or imported
- **THEN** the migration adds default runtime entries for missing active-content channels, preserves existing entries and progress, sets `schemaVersion` to `3`, leaves stored data untouched until a new save, and passes state validation

#### Scenario: Migrate a schema v1 save through v2 to v3

- **GIVEN** a save using schema version `1` with only `downtown`/`mara`/`street` runtime entries
- **WHEN** the save is loaded or imported
- **THEN** both migrations run, all current channels are present with defaults (`street` unlocked, passive channels locked), and existing progress, RNG, and `contentVersion` are preserved

#### Scenario: Preserve unknown runtime entries for validation rejection

- **GIVEN** a legacy save containing an unknown channel entry not present in active content
- **WHEN** the save is migrated
- **THEN** the unknown entry is preserved and post-migration validation rejects it with a readable error
