# Spec Delta

## MODIFIED Requirements

### Requirement: Save envelope has one schema version and content version

Each save SHALL be a `candyland-save` envelope containing `schemaVersion`, `contentVersion`, `saveId`, `slotId`, `savedAt`, `playtimeMs`, and `state`. Versioning MUST exist only on the envelope and never inside game state; loading MUST migrate supported versions and reject unsupported versions without modifying stored data. The current schema version SHALL be `4`, with a content-aware v3→v4 jail/status migration and v1→v2→v3→v4 support; new saves use content version `1.4.0`.

#### Scenario: Round-trip an envelope

- **GIVEN** an active game state with a known seed and progress
- **WHEN** the state is serialized into a save envelope and parsed again
- **THEN** the resulting envelope and state are deeply equal and contain a single schema version on the envelope

#### Scenario: Reject an unsupported version

- **GIVEN** a stored envelope whose schema version is newer than supported version `4`
- **WHEN** the player attempts to load it
- **THEN** loading fails with a readable error and the stored envelope is unchanged

#### Scenario: Migrate a supported older version

- **GIVEN** a save using an older schema version with a registered migration
- **WHEN** the save is loaded
- **THEN** the migration runs and the converted state loads successfully

#### Scenario: Migrate a schema v2 save to v3

- **GIVEN** a schema version `2` save whose `channels` map contains only legacy channel entries
- **WHEN** the save is loaded or imported
- **THEN** the v2→v3 channel backfill adds default runtime entries for missing active-content channels, the v3→v4 migration preserves the playing/policeEncounter state without adding `jail`, `schemaVersion` becomes `4`, existing progress/RNG/contentVersion are preserved, stored data is untouched until a new save, and validation passes

#### Scenario: Migrate a schema v1 save through v2 to v3

- **GIVEN** a save using schema version `1` with only `downtown`/`mara`/`street` runtime entries
- **WHEN** the save is loaded or imported
- **THEN** the full migration chain runs, all current channels are present with defaults (`street` unlocked, passive channels locked), `schemaVersion` becomes `4`, no `jail` field is added for a non-jailed status, and existing progress, RNG, and `contentVersion` are preserved

#### Scenario: Preserve unknown runtime entries for validation rejection

- **GIVEN** a legacy save containing an unknown channel entry not present in active content
- **WHEN** the save is migrated
- **THEN** the unknown entry is preserved and post-migration validation rejects it with a readable error

#### Scenario: Migrate a schema v3 save to v4

- **GIVEN** a schema version `3` save with status `playing` or `policeEncounter`, no `jail` field, and existing progress/RNG
- **WHEN** the save is loaded or imported
- **THEN** migration sets `schemaVersion` to `4`, preserves state/progress/RNG/envelope metadata, adds no `jail` field, leaves stored data untouched until a new save, and passes validation

#### Scenario: Migrate a legacy schema v3 arrested save to v4 jailed

- **GIVEN** a schema version `3` save with status `arrested`, a known clock/money/heat/inventory, and active content jail balance defaults
- **WHEN** the save is loaded or imported
- **THEN** migration converts status to `jailed`, adds deterministic `jail` terms (`releaseDay = clock.day + sentenceDays`, `bailAmount = bailCost`), applies booking money/candy confiscation and heat clamp, preserves RNG/contentVersion/envelope metadata, leaves stored data untouched until a new save, and passes validation

### Requirement: Restrict manual saves by game status

Manual saving SHALL be allowed only while status is `playing`. Saves in `policeEncounter` or `jailed` MUST be rejected without modifying any slot. Autosave MUST run only after any valid domain command that increments `clock.day` and ends with status `playing` (for example rest, sale, restock, donation, successful bribe, or a jail release that advances time).

#### Scenario: Block manual save during encounter or arrest

- **GIVEN** the game status is `policeEncounter` or `jailed`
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

- **GIVEN** the game status is `policeEncounter` or `jailed`
- **WHEN** the session evaluates autosave
- **THEN** no autosave write occurs

#### Scenario: Autosave after jail release day rollover

- **GIVEN** the game is `jailed` with a release day after the current day and an unlocked upkeep channel
- **WHEN** `SERVE_JAIL_TIME` or `PAY_BAIL` advances the clock into a later day and ends in `playing`
- **THEN** day-rollover upkeep applies, the post-release state is written to the `autosave` slot without modifying manual slots, and RNG is unchanged
