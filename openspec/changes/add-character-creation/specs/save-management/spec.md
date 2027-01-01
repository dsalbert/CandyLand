# Spec Delta

## MODIFIED Requirements

### Requirement: Save envelope has one schema version and content version

Each save SHALL be a `candyland-save` envelope containing `schemaVersion`, `contentVersion`, `saveId`, `slotId`, `savedAt`, `playtimeMs`, and `state`. Versioning MUST exist only on the envelope and never inside game state; loading MUST migrate supported versions and reject unsupported versions without modifying stored data. The current schema version SHALL be `8` with full chain `1→8` including `6→7` NPC runtime and `7→8` outfit backfills; new saves use content version `1.11.0`.

#### Scenario: Round-trip an envelope

- **GIVEN** an active game state with a known seed and progress
- **WHEN** the state is serialized into a save envelope and parsed again
- **THEN** the resulting envelope and state are deeply equal and contain a single schema version on the envelope

#### Scenario: Reject an unsupported version

- **GIVEN** a stored envelope whose schema version is newer than supported version `8`
- **WHEN** the player attempts to load it
- **THEN** loading fails with a readable error and the stored envelope is unchanged

#### Scenario: Migrate a supported older version

- **GIVEN** a save using an older schema version with a registered migration
- **WHEN** the save is loaded
- **THEN** the migration runs and the converted state loads successfully

#### Scenario: Migrate a schema v7 save to v8

- **GIVEN** a schema version `7` save in `playing`, `jailed`, or `court` status with existing `player.stats` and no `player.outfitId`
- **WHEN** the save is loaded or imported
- **THEN** `schemaVersion` becomes `8`, `player.outfitId` becomes the active content default outfit (`street-urchin`), stored stats/status/progress/RNG/contentVersion/envelope metadata are preserved, unknown entries remain for validation rejection, stored data is untouched until a new save, and validation passes

#### Scenario: Migrate a schema v6 save to v7

- **GIVEN** a schema version `6` save with legacy `mara`/`jules` NPC runtime entries, existing progress/RNG, and a `playing`, `jailed`, or `court` status
- **WHEN** the save is loaded or imported
- **THEN** the chain runs through `6→7` NPC runtime backfill and `7→8` outfit backfill, `schemaVersion` becomes `8`, default `{ relationship: 0, interactions: 0 }` entries are added for the six missing active-content NPCs and the default outfit is added, existing NPC entries/status/progress/RNG/contentVersion/envelope metadata are preserved, stored data is untouched until a new save, and validation passes

#### Scenario: Migrate a schema v5 save to v6

- **GIVEN** a schema version `5` save with status `jailed` and `jail = { releaseDay: 2, bailAmount: 100 }`, and another schema version `5` save with status `playing`
- **WHEN** the saves are loaded or imported
- **THEN** the chain runs through `6→7→8`, `schemaVersion` becomes `8`, the jailed save gains `jail.trialUsed = false`, the playing save gains no `trial` or `jail` field, missing NPC runtime entries and default outfit are backfilled, progress/RNG/contentVersion/envelope metadata are preserved, stored data is untouched until a new save, and validation passes

#### Scenario: Migrate a schema v2 save to v3

- **GIVEN** a schema version `2` save whose `channels` map contains only legacy channel entries
- **WHEN** the save is loaded or imported
- **THEN** the v2→v3 channel backfill adds default runtime entries for missing active-content channels, the v3→v4 migration preserves playing/policeEncounter state without adding `jail`, `4→5` and `5→6` preserve state and add no trial fields, `6→7` backfills missing NPC entries, `7→8` adds the default outfit, `schemaVersion` becomes `8`, existing progress/RNG/contentVersion are preserved, stored data is untouched until a new save, and validation passes

#### Scenario: Migrate a schema v1 save through v2 to v3

- **GIVEN** a save using schema version `1` with only `downtown`/`mara`/`street` runtime entries
- **WHEN** the save is loaded or imported
- **THEN** the full migration chain runs through `6→7→8`, all current channels and eight NPCs are present with defaults (`street` unlocked, passive channels locked, new NPCs at relationship/interactions 0), `player.outfitId` becomes `street-urchin`, `schemaVersion` becomes `8`, no `jail` or `trial` field is added for a non-jailed status, and existing progress, RNG, stats, and `contentVersion` are preserved

#### Scenario: Preserve unknown runtime entries for validation rejection

- **GIVEN** a legacy save containing an unknown channel, NPC, or building entry not present in active content
- **WHEN** the save is migrated
- **THEN** the unknown entry is preserved and post-migration validation rejects it with a readable error

#### Scenario: Migrate a schema v3 save to v4

- **GIVEN** a schema version `3` save with status `playing` or `policeEncounter`, no `jail` field, and existing progress/RNG
- **WHEN** the save is loaded or imported
- **THEN** migration sets `schemaVersion` to `8` through the full chain, preserves state/progress/RNG/envelope metadata, adds no `jail` or `trial` field, backfills missing NPC runtime entries and default outfit, leaves stored data untouched until a new save, and passes validation

#### Scenario: Migrate a legacy schema v3 arrested save to v4 jailed

- **GIVEN** a schema version `3` save with status `arrested`, a known clock/money/heat/inventory, and active content jail balance defaults
- **WHEN** the save is loaded or imported
- **THEN** migration converts status to `jailed`, adds deterministic `jail` terms (`releaseDay = clock.day + sentenceDays`, `bailAmount = bailCost`), applies booking money/candy confiscation and heat clamp, `5→6` adds `trialUsed: false`, `6→7` backfills NPC runtime entries, `7→8` adds the default outfit, `schemaVersion` becomes `8`, and RNG/contentVersion/envelope metadata are preserved with stored data untouched until a new save and validation passing

#### Scenario: Migrate older schema saves through v6

- **GIVEN** a schema version `1`, `2`, `3`, `4`, `5`, `6`, or `7` save, including a legacy `arrested` state without interior or trial fields
- **WHEN** the save is loaded or imported
- **THEN** the full migration chain runs through `6→7→8`, `schemaVersion` becomes `8`, legacy booking and interior migrations remain intact, non-jailed states gain no `trial`/`jail` fields, `trialUsed` is `false` for migrated jailed states, all NPC runtime entries exist and `player.outfitId` is backfilled with the default outfit, and existing progress, RNG, stats, and `contentVersion` are preserved

#### Scenario: Validate court and trial state invariants

- **GIVEN** a loaded state where `status` is `court` without `trial`, a non-court state with `trial`, `status` is `jailed` with a missing/non-boolean `trialUsed`, or `trial` has a non-integer/invalid round, persuasion, used-approach ID, release day, or bail amount
- **WHEN** the save is loaded or imported
- **THEN** validation rejects it with a readable error without modifying the active session or stored data

#### Scenario: Validate NPC runtime state invariants

- **GIVEN** a loaded state missing a runtime entry for a known active-content NPC, containing an unknown NPC entry, or having non-integer/out-of-range `relationship` or `interactions`
- **WHEN** the save is loaded or imported
- **THEN** validation rejects it with a readable error without modifying the active session or stored data

#### Scenario: Validate character outfit state invariants

- **GIVEN** a loaded state whose `player.outfitId` is missing, non-string, empty, or references an unknown outfit not present in active content
- **WHEN** the save is loaded or imported
- **THEN** validation rejects it with a readable error without modifying the active session or stored data
