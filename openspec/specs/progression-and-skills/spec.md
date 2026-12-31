# progression-and-skills Specification

## Purpose

Define deterministic character progression from successful candy sales, skill learning with action-based time costs, content/state validation for skills, and the pause-menu Skills interface.

## Requirements

### Requirement: Define and validate skill content

The content dataset SHALL define at least two skills using `SkillDefinition` (`id`, `name`, `maxRank`, `saleSuccessBonusPerRank`) and SHALL bump `contentVersion` to `1.2.0`. Content validation MUST reject duplicate or empty skill IDs, empty names, non-integer or less-than-one `maxRank`, non-positive or greater-than-one `saleSuccessBonusPerRank`, and channel unlock requirements that reference an unknown skill or a rank above that skill's `maxRank`.

#### Scenario: Validate shipped skills

- **GIVEN** the shipped content dataset with `contentVersion` `1.2.0`
- **WHEN** content validation runs
- **THEN** validation reports no issues and the registry exposes the configured skill definitions with valid rank and bonus values

#### Scenario: Reject invalid skill definitions

- **GIVEN** a dataset with a duplicate skill ID, empty name, zero `maxRank`, or out-of-range/negative `saleSuccessBonusPerRank`
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending skill field

#### Scenario: Reject unknown or excessive skill unlock requirements

- **GIVEN** a channel unlock requirement that references an unknown skill ID or a rank above the skill's `maxRank`
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the skill requirement

### Requirement: Configure progression and learning balance

`BalanceConfig` SHALL include `xpPerSuccessfulSale` (nonnegative integer, default `20`), `xpPerLevel` (positive integer, default `100`), and `learnSkillTimeCostMinutes` (nonnegative integer, default `15`). Validation MUST reject negative, non-integer, or non-positive values where required, and the shipped defaults MUST drive progression and learning costs.

#### Scenario: Accept shipped progression defaults

- **GIVEN** the shipped dataset
- **WHEN** the content registry is loaded
- **THEN** `xpPerSuccessfulSale` is `20`, `xpPerLevel` is `100`, and `learnSkillTimeCostMinutes` is `15`

#### Scenario: Accept zero-valued allowed settings

- **GIVEN** a dataset with `xpPerSuccessfulSale` `0` and `learnSkillTimeCostMinutes` `0`
- **WHEN** content validation runs
- **THEN** validation reports no progression balance issues for those fields

#### Scenario: Reject invalid progression settings

- **GIVEN** a dataset with negative or fractional `xpPerSuccessfulSale`, zero/negative/fractional `xpPerLevel`, or negative/fractional `learnSkillTimeCostMinutes`
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the invalid balance field

### Requirement: Award XP and level-ups from successful sales

A successful `SELL_CANDY` SHALL award fixed integer `xpPerSuccessfulSale` with no RNG draw, regardless of quantity. At level `L`, advancing to `L + 1` requires `xpPerLevel * L` XP; `player.xp` stores current-level progress. Level-ups MUST increment `level`, grant one `skillPoint`, subtract the threshold, carry remainder, and support multiple level-ups per award. Rejected or invalid sales award no XP or level-ups.

#### Scenario: Successful sale awards XP

- **GIVEN** a playing character at level `1` with `0` XP and a successful sale with `xpPerSuccessfulSale` `20`
- **WHEN** the sale resolves
- **THEN** `player.xp` becomes `20`, `player.level` remains `1`, and an `XpGained` event reports amount `20`, XP `20`, and level `1`

#### Scenario: Level up carries remainder and grants a skill point

- **GIVEN** a character at level `1` with `90` XP and `xpPerLevel` `100`
- **WHEN** a successful sale awards `20` XP
- **THEN** `player.level` becomes `2`, `player.xp` becomes `10`, `player.skillPoints` increases by `1`, and `LevelUp` and `XpGained` events are emitted

#### Scenario: Multiple level-ups from one reward

- **GIVEN** a character at level `1` with `0` XP and an award crossing the level 1 and level 2 thresholds
- **WHEN** XP resolves
- **THEN** the character gains multiple levels and skill points, the remainder is preserved, and one `LevelUp` event is emitted per level gained

#### Scenario: Rejected and invalid sales award no XP

- **GIVEN** a character with a known XP, level, skill points, and RNG state
- **WHEN** a sale is rejected by the roll or fails validation
- **THEN** XP, level, and skill points remain unchanged, no `XpGained` or `LevelUp` event is emitted, no additional RNG draw is consumed for XP, and invalid sales leave RNG unchanged

### Requirement: Learn skills deterministically

The `LEARN_SKILL` command (`{ skillId }`) SHALL be valid only while `playing`, for a known skill below `maxRank`, and with at least one skill point. On success it MUST spend one skill point, increment rank, advance the clock by `learnSkillTimeCostMinutes` with day rollover, consume no RNG, and emit `SkillLearned` then `ClockAdvanced`. Invalid commands MUST leave state, clock, rank, skill points, and RNG unchanged.

#### Scenario: Learn a skill rank

- **GIVEN** a playing character with one skill point, a known skill at rank `0`, and clock day `1`, minutes `480`
- **WHEN** `LEARN_SKILL` targets that skill
- **THEN** skill points become `0`, the skill rank becomes `1`, the clock advances by `learnSkillTimeCostMinutes`, RNG is unchanged, and `SkillLearned` plus `ClockAdvanced` are emitted

#### Scenario: Reject invalid skill learning

- **GIVEN** an unknown skill, a maxed skill, zero skill points, or a non-playing status
- **WHEN** `LEARN_SKILL` is dispatched
- **THEN** the command is rejected and state, clock, rank, skill points, and RNG are unchanged with no events

#### Scenario: Skill learning rolls over days

- **GIVEN** a valid `LEARN_SKILL` near midnight
- **WHEN** the learning time crosses 1440 minutes
- **THEN** the clock rolls to the next day and existing day-rollover autosave eligibility applies

### Requirement: Learned skills increase sale success bonus

Learned skill ranks SHALL contribute `rank * saleSuccessBonusPerRank` to sale success chance and sale previews via the existing skill bonus calculation. Learning a skill MUST immediately increase the preview success chance for matching sales, subject to configured min/max clamping.

#### Scenario: Preview bonus increases after learning

- **GIVEN** a playing character eligible to learn a skill granting a success bonus per rank
- **WHEN** the skill is learned and a sale preview is computed
- **THEN** the preview `skillBonus` includes the new rank's bonus and the success chance increases within bounds

### Requirement: Provide Skills view-model and pause-menu screen

The UI SHALL expose pure selectors for level, XP progress, skill points, learning time cost, and skill rows (rank/max, bonus, learn availability/reason). A pause-menu `Skills` button MUST open a `skills` modal listing skills, allowing learn attempts with inline errors, refreshing after success, staying open on error, and returning to Pause on cancel/Escape within `640×360`.

#### Scenario: Select progression view

- **GIVEN** a state with level, XP, skill points, and learned skill ranks
- **WHEN** the skills selector runs with content
- **THEN** it returns the level, XP-to-next-level, progress fraction, skill points, learn time, and rows with rank/max, bonuses, and learn availability or reason

#### Scenario: Learn a skill from the pause menu

- **GIVEN** the pause menu is open and the player has a skill point
- **WHEN** the player opens Skills, selects a learnable skill, and confirms Learn
- **THEN** `LEARN_SKILL` is dispatched, the row and header values update after success, and success feedback is shown without adding a new global hotkey

#### Scenario: Keep the Skills screen open on error

- **GIVEN** the Skills screen is open and `LEARN_SKILL` fails validation
- **WHEN** learning is attempted
- **THEN** a readable inline error is shown, the screen stays open, and state/clock/RNG are unchanged

### Requirement: Persist and replay progression deterministically

Progression state (`level`, `xp`, `skillPoints`, `skills`), clock changes, and emitted events SHALL serialize through the existing schema version `2` save envelope without a schema bump and SHALL validate on load/import. Identical seeds and command sequences including sales and skill learning MUST produce identical state and events, and saved progression MUST restore after load.

#### Scenario: Save and load learned progress

- **GIVEN** a character that leveled up and learned a skill
- **WHEN** the game is saved and loaded
- **THEN** level, XP, skill points, skill ranks, clock, and RNG are restored

#### Scenario: Deterministic replay with learning

- **GIVEN** two sessions with the same seed and a command sequence including successful sales and `LEARN_SKILL`
- **WHEN** both sequences run and one session is saved/loaded mid-sequence
- **THEN** final state, progression, and events are deep-equal and invalid learning commands consume no RNG

#### Scenario: Reject invalid progression state on load

- **GIVEN** a saved envelope with an unknown skill ID or a skill rank above `maxRank`
- **WHEN** load or import is attempted
- **THEN** it is rejected with a readable validation error and existing state/slots are unchanged
