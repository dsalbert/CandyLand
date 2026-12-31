# simulation-core Specification

## Purpose

Define deterministic simulation invariants, action-based game time, seeded randomness, deterministic identifiers, and startup content validation shared by all CandyLand gameplay rules.

## Requirements
### Requirement: Advance game time only through actions

The simulation SHALL start at day 1, 08:00 (480 minutes) and advance clock minutes only when a valid domain action with a configured cost executes. Time MUST roll over into the next day at 1440 minutes; invalid commands and frame-synchronization updates MUST NOT change the clock.

#### Scenario: Initialize the clock

- **GIVEN** a new game is created from default content
- **WHEN** the initial state is inspected
- **THEN** the clock is day 1, 480 minutes (formatted `Day 1 08:00`)

#### Scenario: Roll over into the next day

- **GIVEN** the clock is day 1 at 1430 minutes (23:50)
- **WHEN** a valid rest action advances time by 60 minutes
- **THEN** the clock becomes day 2 at 50 minutes (00:50)

#### Scenario: Rejected command does not advance time

- **GIVEN** the clock is at a known day and minute value
- **WHEN** a command fails validation
- **THEN** the clock remains unchanged

#### Scenario: Frame synchronization does not advance time

- **GIVEN** an active game
- **WHEN** a player transform or facing synchronization update is applied
- **THEN** the clock and RNG state remain unchanged

### Requirement: Deterministic seeded random outcomes

The simulation SHALL derive every random gameplay outcome from a persisted seeded `mulberry32` RNG state seeded by deterministic hashing of the game seed. Identical seeds and valid command sequences MUST produce identical state and events, and only valid probability-roll commands MAY consume RNG draws.

#### Scenario: Replay identical runs

- **GIVEN** two games use the same seed, content, and initial state
- **WHEN** both process the same sequence of valid commands
- **THEN** both produce strictly equal final game state and equal event lists

#### Scenario: Invalid command does not consume randomness

- **GIVEN** a game with a known RNG state
- **WHEN** an invalid command is rejected
- **THEN** the RNG state and the next random value remain unchanged

#### Scenario: Resume randomness after load

- **GIVEN** a saved game with a persisted RNG state
- **WHEN** it is loaded and receives the same subsequent commands as an uninterrupted game
- **THEN** the resulting random outcomes match the uninterrupted game

### Requirement: Deterministic simulation identifiers

The simulation SHALL generate game and police encounter identifiers deterministically from the seed or persisted counters. Identical seeds and command sequences MUST produce identical identifiers, and encounter identifiers MUST advance through the persisted encounter sequence.

#### Scenario: Same seed produces the same game identifier

- **GIVEN** two new games are created with the same seed
- **WHEN** their initial states are compared
- **THEN** both have the same deterministic game identifier

#### Scenario: Encounter identifiers increment deterministically

- **GIVEN** a run reaches the heat threshold for the first time
- **WHEN** the police encounter starts
- **THEN** its identifier is `encounter-1`; a subsequent threshold crossing in the same run uses `encounter-2`

### Requirement: Validate content before starting a session

The simulation SHALL validate content definitions, numeric ranges, dialogue trees and actions, balance settings, shared `InteractionId` uniqueness across charities and suppliers combined, and map marker references before creating a session, and MUST reject invalid content with a readable list of issues instead of starting a game.

#### Scenario: Missing content reference fails validation

- **GIVEN** a district references an NPC identifier that does not exist
- **WHEN** content validation runs
- **THEN** validation fails and the error names the missing NPC identifier

#### Scenario: Duplicate interaction ID across charity and supplier fails validation

- **GIVEN** a charity and a supplier share the same `InteractionId`
- **WHEN** content validation runs
- **THEN** validation fails with a readable duplicate `InteractionId` error

#### Scenario: Invalid bribe configuration fails validation

- **GIVEN** the balance configuration sets the bribe heat reduction to zero
- **WHEN** content validation runs
- **THEN** validation fails with a readable message about the bribe heat reduction

#### Scenario: Valid content passes validation

- **GIVEN** the complete vertical-slice content dataset
- **WHEN** content validation runs
- **THEN** validation reports no issues and exposes a content version
