# Spec Delta

## MODIFIED Requirements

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
