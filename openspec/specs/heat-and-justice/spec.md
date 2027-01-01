# heat-and-justice Specification

## Purpose

Define deterministic passive heat decay on action-based time, proactive bribery outside police encounters, and non-terminal jail booking, confiscation, bail, and serving-time rules with their pause-menu and jail UI screens.

## Requirements
### Requirement: Apply deterministic passive heat decay on action-based time

The simulation SHALL decay heat from clock time without RNG. For commands starting/ending in `playing`, subtract `min(heat, decayPoints)`, where `decayPoints` is the change in `floor(absoluteMinutes / heatDecayMinutesPerPoint)` with `absoluteMinutes = (day - 1) * 1440 + minutes`, emitting `HeatDecayed` then `HeatChanged` only when heat drops. Invalid, frame-sync, encounter, and jail paths MUST NOT decay; decay follows upkeep; `heatDecayMinutesPerPoint` MUST be a positive integer default `60`.

#### Scenario: Hour-boundary command decays heat

- **GIVEN** a `playing` state at clock day 1 minute 480 with heat 10 and default `heatDecayMinutesPerPoint` `60`
- **WHEN** a valid 60-minute rest command completes while finishing in `playing`
- **THEN** clock becomes day 1 minute 540, heat becomes 9, RNG is unchanged, and `HeatDecayed` with amount 1 and heat 9 followed by `HeatChanged` are emitted after `ClockAdvanced`

#### Scenario: Decay clamps at zero without RNG

- **GIVEN** a `playing` state with heat 2 and `heatDecayMinutesPerPoint` `10`
- **WHEN** a valid 60-minute rest command completes in `playing`
- **THEN** heat becomes 0 rather than negative, RNG is unchanged, and `HeatDecayed` reports amount 2

#### Scenario: Decay events follow day-rollover upkeep

- **GIVEN** a `playing` state crossing midnight with an unlocked upkeep channel and a heat decay boundary
- **WHEN** a valid command completes in `playing`
- **THEN** `ClockAdvanced`, `UpkeepCharged`/`MoneyChanged`, then `HeatDecayed`/`HeatChanged` are emitted in that order and both effects are applied to state

#### Scenario: Non-playing and invalid paths do not decay

- **GIVEN** a command ending in `policeEncounter` or `jailed`, an invalid command, a frame-sync command, or a jail-release command starting in `jailed`
- **WHEN** it resolves
- **THEN** passive heat decay does not run and no `HeatDecayed` event is emitted

### Requirement: Allow proactive bribery outside encounters

`BRIBE_POLICE` SHALL be valid only while `playing` with `heat >= proactiveBribe.minHeat` and `money >= proactiveBribe.cost`. Valid attempts MUST consume one seeded RNG draw, increment `stats.bribesAttempted`, advance `bribeTimeCostMinutes`; invalid commands MUST leave state, clock, RNG, events unchanged. Success deducts cost and reduces heat by `heatReduction`; failure keeps money and adds `failureHeatIncrease` heat, possibly triggering an encounter. Validation MUST reject invalid config.

#### Scenario: Successful proactive bribe

- **GIVEN** a `playing` state with heat 40, money 100, default proactive bribe settings, and a seed whose first roll succeeds
- **WHEN** `BRIBE_POLICE` is dispatched
- **THEN** money becomes 70, heat becomes 15, clock advances by 5 minutes, `stats.bribesAttempted` becomes 1, status remains `playing`, and `ProactiveBribeAccepted`, `MoneyChanged`, `HeatChanged`, and `ClockAdvanced` are emitted

#### Scenario: Failed proactive bribe keeps money and raises heat

- **GIVEN** a `playing` state with heat 40, money 100, default proactive bribe settings, and a seed whose first roll fails
- **WHEN** `BRIBE_POLICE` is dispatched
- **THEN** money remains 100, heat becomes 60, clock advances by 5 minutes, `stats.bribesAttempted` becomes 1, status remains `playing`, and `ProactiveBribeRejected`, `HeatChanged`, and `ClockAdvanced` are emitted

#### Scenario: Failed proactive bribe reaches the threshold

- **GIVEN** a `playing` state with heat 85, enough money, and a seed whose first roll fails
- **WHEN** `BRIBE_POLICE` is dispatched
- **THEN** heat clamps to 100, status becomes `policeEncounter`, a deterministic encounter id is created, `ClockAdvanced` precedes `PoliceEncounterStarted`, and no passive decay is applied

#### Scenario: Reject invalid proactive bribes and configuration

- **GIVEN** a non-playing status, heat below `minHeat`, money below `cost`, or an invalid proactive-bribe/decay/jail balance value such as zero cost, `successChance` above 1, `minHeat` 0, or negative confiscation percent
- **WHEN** `BRIBE_POLICE` is dispatched or content validation runs
- **THEN** the command is rejected with state, clock, RNG, and events unchanged, or validation reports a readable issue naming the offending field

### Requirement: Book and resolve jail with bail and confiscation

Failed encounter bribery and `ACCEPT_ARREST` SHALL enter `jailed`, clear the encounter, store bail/release-day terms with `trialUsed = false`, confiscate floor percentages of money and candy, and clamp heat to `jail.heatAfterBooking`. Only `PAY_BAIL`, `SERVE_JAIL_TIME`, and `REQUEST_TRIAL` SHALL be valid while `jailed`; bail and serving clear jail and return to `playing`, while trial enters `court`. Other commands MUST reject unchanged, and loaded states MUST validate `jail`.

#### Scenario: Accept arrest books jail with confiscation

- **GIVEN** a police encounter at clock day 1 minute 480 with money 100, heat 100, and 10 candies under default jail settings
- **WHEN** `ACCEPT_ARREST` is dispatched
- **THEN** status becomes `jailed`, `jail` is `{ releaseDay: 2, bailAmount: 100, trialUsed: false }`, money becomes 75, candies become 5, heat becomes 25, the encounter id is cleared, RNG and clock are unchanged, and `PlayerArrested`, `JailBooked`, `MoneyChanged`, `InventoryChanged`, and `HeatChanged` are emitted

#### Scenario: Failed encounter bribe books jail after time advances

- **GIVEN** a `playing` encounter at clock day 1 minute 1438 with money 30, heat 100, 10 candies, default jail settings, and a seed whose bribe roll fails
- **WHEN** `OFFER_BRIBE` is dispatched
- **THEN** clock advances to day 2 minute 3, money becomes 23, candies become 5, heat becomes 25, status becomes `jailed`, `jail` has `releaseDay` 3, `bailAmount` 100, and `trialUsed: false`, and `BribeRejected`, `PlayerArrested`, `JailBooked`, booking cost events, and `ClockAdvanced` are emitted

#### Scenario: Pay bail releases from jail

- **GIVEN** a `jailed` state with `bailAmount` 100, money 150, clock day 1 minute 480, and default `bailTimeCostMinutes` 10
- **WHEN** `PAY_BAIL` is dispatched
- **THEN** money becomes 50, clock becomes day 1 minute 490, status becomes `playing`, `jail` is absent, RNG is unchanged, and `BailPaid`, `MoneyChanged`, and `ClockAdvanced` are emitted

#### Scenario: Serve jail time releases at the release day

- **GIVEN** a `jailed` state at clock day 1 minute 480 with `releaseDay` 2, money 75, and an unlocked `$10/day` home channel
- **WHEN** `SERVE_JAIL_TIME` is dispatched
- **THEN** clock becomes day 2 minute 480, status becomes `playing`, `jail` is absent, money becomes 65 from day-rollover upkeep, RNG is unchanged, and `JailTimeServed`, `ClockAdvanced`, `UpkeepCharged`, and `MoneyChanged` are emitted

#### Scenario: Request trial is valid once per booking

- **GIVEN** a `jailed` state with valid `jail` terms and `trialUsed: false`
- **WHEN** `REQUEST_TRIAL` is dispatched
- **THEN** status becomes `court`, `jail` is replaced by `trial` with the original release day and bail amount, RNG/clock are unchanged, and `TrialRequested` is emitted; a second request after returning to jail with `trialUsed: true` rejects unchanged

#### Scenario: Reject unaffordable bail and blocked jail actions

- **GIVEN** a `jailed` state with money below `bailAmount`
- **WHEN** `PAY_BAIL`, `SELL_CANDY`, `BUY_CANDY_STOCK`, `DONATE_CHARITY`, `UNLOCK_CHANNEL`, `RUN_PASSIVE_SALE`, `BRIBE_POLICE`, `OFFER_BRIBE`, `ACCEPT_ARREST`, `PRESENT_ARGUMENT`, or a frame-sync command is dispatched
- **THEN** every command is rejected with state, clock, RNG, and events unchanged

#### Scenario: Loaded jail state invariants are validated

- **GIVEN** a loaded state where `status` is `jailed` without `jail`, a non-jailed state with `jail`, or a jailed state with non-integer `releaseDay`/`bailAmount`, `releaseDay` below `clock.day`, or missing/non-boolean `trialUsed`
- **WHEN** loaded-state validation runs
- **THEN** validation reports a readable error and the save is rejected without modifying the active session

### Requirement: Present proactive bribe and jail screens

The pause menu SHALL add a `Bribe` entry opening a blocking `bribe` modal with balance, eligibility, errors, and Offer Bribe dispatching `BRIBE_POLICE`; Escape closes only Bribe to Pause with no new hotkey. While `jailed` or `court`, a non-dismissible screen MUST show bail/trial info and actions and block world actions/saving: Jail offers Pay Bail, Serve Time, Request Trial, Load Game, and New Game; Court offers Present Argument. A jailed verdict restores Jail.

#### Scenario: Open Bribe from pause and succeed

- **GIVEN** the pause menu is open while `playing` with heat 40, money 100, and a success seed
- **WHEN** the player selects `Bribe`, confirms Offer Bribe, and later presses Escape
- **THEN** `BRIBE_POLICE` is dispatched, the screen refreshes in place with money 70 and heat 15, no new hotkey is introduced, and Escape closes only Bribe back to Pause

#### Scenario: Bribe validation error stays open

- **GIVEN** the Bribe screen is open with heat 0 or money below cost
- **WHEN** the player views or attempts Offer Bribe
- **THEN** availability/readable inline reason is shown, the action is disabled or rejects with state unchanged, and the screen remains open

#### Scenario: Bribe failure triggering encounter replaces modal

- **GIVEN** the Bribe screen is open with heat 90, enough money, and a failing seed
- **WHEN** the player confirms Offer Bribe
- **THEN** heat becomes 100, status becomes `policeEncounter`, and the modal stack is cleared and replaced by the police encounter screen

#### Scenario: Jail screen blocks gameplay with bail and recovery

- **GIVEN** the game status is `jailed`
- **WHEN** the jail screen is shown
- **THEN** it displays the run summary, bail cost and eligibility, release day, Pay Bail, Serve Time, Request Trial, Load Game, and New Game, blocks world actions and saving, disables Pay Bail when unaffordable while keeping Serve Time available, and Escape does not dismiss it

#### Scenario: Pay bail or serve time closes the jail screen

- **GIVEN** the jail screen is open and the player can afford bail
- **WHEN** the player confirms Pay Bail or Serve Time successfully
- **THEN** `PAY_BAIL` or `SERVE_JAIL_TIME` resolves, status becomes `playing`, the jail screen closes, and world control returns

#### Scenario: Request trial replaces the jail screen

- **GIVEN** the jail screen is open with `trialUsed: false`
- **WHEN** the player selects Request Trial
- **THEN** `REQUEST_TRIAL` resolves to `court`, the jail modal is replaced by the non-dismissible Court screen, and when `trialUsed` is `true` Request Trial is disabled with a readable reason and state is unchanged
