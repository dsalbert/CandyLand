# court-trial Specification

## Purpose

Define the optional deterministic court/trial mini-game available from jail, including content-defined approaches, seeded argument rolls, verdicts, events, and the courtroom screen.

## Requirements

### Requirement: Define and validate court/trial content

The content dataset SHALL ship content version `1.7.0` with a `court` balance configuration and at least `rounds` trial approaches. Validation MUST reject invalid rounds, thresholds, percentages, time costs, extra days, approach IDs/fields/chances/points, or an unplayable approach pool with readable issues naming the offending field.

#### Scenario: Shipped court content validates

- **GIVEN** the shipped content dataset
- **WHEN** content validation runs
- **THEN** it reports no issues, `version` is `1.7.0`, and the registry exposes default court settings (`rounds` 3, `persuasionToDismiss` 4, `persuasionToReduce` 2, `argumentTimeCostMinutes` 10, `bailReductionPercent` 50, `bailIncreasePercent` 25, `extraSentenceDays` 1) and three approaches: `calm-testimony` (0.75 chance, +0 reputation bonus, 1 point), `character-witness` (0.45 chance, +0.4 reputation bonus, 1 point), and `procedural-motion` (0.35 chance, +0.1 reputation bonus, 2 points)

#### Scenario: Reject invalid court balance

- **GIVEN** a dataset with nonpositive/noninteger `rounds`, nonpositive or inverted persuasion thresholds, a negative/noninteger `argumentTimeCostMinutes` or `extraSentenceDays`, or a percentage outside `0..100`
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending `balance.court` field

#### Scenario: Reject invalid trial approaches

- **GIVEN** a dataset with duplicate/empty approach IDs, empty names/descriptions, nonfinite or out-of-range `successChance`/`reputationSuccessBonus`, nonpositive/noninteger `persuasionPoints`, fewer approaches than `rounds` (or zero approaches), or total possible persuasion below `persuasionToDismiss`
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending `trialApproaches` entry or field

### Requirement: Request a trial from jail

`REQUEST_TRIAL {}` SHALL be valid only while `jailed` with valid `jail` terms and `jail.trialUsed === false`. It MUST set status to `court`, move `releaseDay`/`bailAmount` into `trial` with `round = 1`, `persuasion = 0`, and empty `usedApproachIds`, clear `jail`, emit `TrialRequested`, and consume no clock time or RNG; invalid requests MUST leave state, clock, RNG, and events unchanged.

#### Scenario: Request trial moves jailed state to court

- **GIVEN** a `jailed` state at clock day 1 minute 480 with `jail = { releaseDay: 2, bailAmount: 100, trialUsed: false }`
- **WHEN** `REQUEST_TRIAL` is dispatched
- **THEN** `status` becomes `court`, `jail` is absent, `trial` is `{ round: 1, persuasion: 0, usedApproachIds: [], releaseDay: 2, bailAmount: 100 }`, clock and RNG are unchanged, and `TrialRequested` with releaseDay 2, bailAmount 100, and rounds 3 is emitted

#### Scenario: Reject unavailable trial requests

- **GIVEN** a non-`jailed` state (`playing`, `policeEncounter`, or `court`), a jailed state missing `jail`, or a jailed state with `jail.trialUsed === true`
- **WHEN** `REQUEST_TRIAL` is dispatched
- **THEN** it rejects with a readable error and state, clock, RNG, and events are unchanged

### Requirement: Play trial argument rounds deterministically

While status is `court`, `PRESENT_ARGUMENT { approachId }` SHALL require a known unused approach and consume exactly one seeded RNG draw against `clamp01(approach.successChance + approach.reputationSuccessBonus * clamp01(reputation / maxReputation))`. Success adds `persuasionPoints`; each valid command advances `court.argumentTimeCostMinutes`, increments round, records the approach, and emits `TrialArgumentPresented`; invalid commands MUST reject unchanged.

#### Scenario: Successful argument adds persuasion

- **GIVEN** a `court` state at round 1 with persuasion 0, reputation 0, and a seed whose first roll is below `calm-testimony`'s `0.75` chance
- **WHEN** `PRESENT_ARGUMENT` is dispatched with `calm-testimony`
- **THEN** persuasion becomes 1, round becomes 2, `calm-testimony` is recorded as used, clock advances by `argumentTimeCostMinutes` (`10`), RNG advances exactly one draw, status remains `court`, and `TrialArgumentPresented` reports success with +1 point and chance `0.75`

#### Scenario: Failed argument adds no persuasion

- **GIVEN** a `court` state at round 1 with reputation 0 and a seed whose first roll is at or above the chosen approach's computed chance
- **WHEN** `PRESENT_ARGUMENT` is dispatched
- **THEN** persuasion is unchanged, round increments, the approach is marked used, clock advances by `argumentTimeCostMinutes`, RNG advances exactly one draw, and `TrialArgumentPresented` reports failure

#### Scenario: Reputation scales argument success chance

- **GIVEN** a `court` state with reputation 50 and `maxReputation` 100
- **WHEN** `character-witness` is presented
- **THEN** the success chance is `0.45 + 0.4 * 0.5 = 0.65` and the single seeded roll is compared against `0.65`

#### Scenario: Reject invalid arguments without consuming RNG

- **GIVEN** a state that is not in `court`, a `court` state without `trial`, an unknown approach ID, an approach already in `usedApproachIds`, or a malformed command
- **WHEN** `PRESENT_ARGUMENT` is dispatched
- **THEN** it rejects with a readable error and state, clock, RNG, and events are unchanged

### Requirement: Resolve trial verdicts deterministically

On the final round, `PRESENT_ARGUMENT` SHALL resolve a verdict: `dismissed` at `persuasion >= persuasionToDismiss` (release to `playing`); `reduced` at `>= persuasionToReduce` (return to `jailed`, bail reduced by floor percent); `upheld` at `>= 1` (original terms); `contempt` at `0` (add `extraSentenceDays`, bail increased by ceil percent). Jailed verdicts MUST set `trialUsed = true` and clamp `releaseDay` to `max(originalReleaseDay, clock.day)` before contempt days.

#### Scenario: High persuasion dismisses the case

- **GIVEN** a `court` state on the final round whose successful argument reaches persuasion 4 with default thresholds
- **WHEN** `PRESENT_ARGUMENT` resolves
- **THEN** status becomes `playing`, `trial` is absent, `jail` remains absent, `TrialVerdictReached` reports `dismissed`, and the verdict message is readable

#### Scenario: Mid persuasion reduces bail

- **GIVEN** a `court` state on the final round reaching persuasion 2 or 3 with `bailAmount` 100 and default `bailReductionPercent` 50
- **WHEN** `PRESENT_ARGUMENT` resolves
- **THEN** status becomes `jailed` with `jail = { releaseDay: original releaseDay, bailAmount: 50, trialUsed: true }`, `trial` is absent, and `TrialVerdictReached` reports `reduced` with the updated terms

#### Scenario: Low persuasion upholds original terms

- **GIVEN** a `court` state on the final round reaching persuasion 1 with original `jail` terms
- **WHEN** `PRESENT_ARGUMENT` resolves
- **THEN** status becomes `jailed` with the original `releaseDay`/`bailAmount` and `trialUsed: true`, and `TrialVerdictReached` reports `upheld`

#### Scenario: Zero persuasion is contempt

- **GIVEN** a `court` state on the final round reaching persuasion 0 with `releaseDay` 2, `bailAmount` 100, `extraSentenceDays` 1, and `bailIncreasePercent` 25
- **WHEN** `PRESENT_ARGUMENT` resolves
- **THEN** status becomes `jailed` with `releaseDay` 3, `bailAmount` 125, and `trialUsed: true`, and `TrialVerdictReached` reports `contempt`

#### Scenario: Jailed verdict clamps a release day that elapsed during trial

- **GIVEN** a `court` state whose original `releaseDay` is 2, the final `PRESENT_ARGUMENT` advances the clock to day 3, and the verdict is `upheld`
- **WHEN** `PRESENT_ARGUMENT` resolves
- **THEN** status becomes `jailed` with `releaseDay` 3, original `bailAmount`, and `trialUsed: true`, and the returned jail state satisfies loaded-state validation

#### Scenario: Final argument event order and time rules

- **GIVEN** a final-round `PRESENT_ARGUMENT` that resolves a verdict
- **WHEN** the command completes
- **THEN** events are `TrialArgumentPresented`, then `TrialVerdictReached`, then `ClockAdvanced`; a dismissed verdict that crosses midnight applies day-rollover upkeep and can autosave because it ends in `playing`, while jailed verdicts skip upkeep/autosave; passive heat decay never runs for a command that started in `court`

### Requirement: Present the court screen and trial request UI

While `status === 'court'`, a non-dismissible `court` modal SHALL show round progress, persuasion and verdict thresholds, reputation, all arguments with computed success chances and points, and a Present Argument action dispatching `PRESENT_ARGUMENT`. It MUST return to the world on dismissal or Jail on re-jailing, block world/saving/Escape/P/I/Tab, and add no hotkey. Jail SHALL offer Request Trial dispatching `REQUEST_TRIAL`, disabled with a readable reason when unavailable.

#### Scenario: Court screen displays trial state and blocks input

- **GIVEN** the game enters `court` with round 1, reputation 25, and the shipped approaches
- **WHEN** the Court screen opens
- **THEN** it shows `Round 1 / 3`, persuasion `0`, thresholds `2`/`4`, reputation `25`, each approach's computed success percentage and points, and `Present Argument`; Escape, P, I, Tab, and saving are blocked while the modal remains open

#### Scenario: Presenting arguments refreshes and closes on verdict

- **GIVEN** the Court screen is open and the player selects an available approach and confirms Present Argument
- **WHEN** `PRESENT_ARGUMENT` succeeds or fails
- **THEN** the screen refreshes round/persuasion/remaining arguments and shows the result message with confirm/error audio and toast; on a final-round dismissal the modal closes to the world, and on a final-round jailed verdict it is replaced by the Jail screen

#### Scenario: Jail screen offers Request Trial with unavailable reason

- **GIVEN** the Jail screen is open for a jailed state
- **WHEN** `jail.trialUsed` is `false`, or `true`
- **THEN** `Request Trial` is enabled and dispatches `REQUEST_TRIAL` in the first case; in the second case it is disabled with a readable reason and leaves state unchanged
