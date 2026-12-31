# sales-channels Specification

## Purpose

Define unlockable passive candy sales channels with deterministic order resolution, daily upkeep, capacity bonuses, and the pause-menu Channels interface.

## Requirements
### Requirement: Define and validate passive sales channels

The dataset SHALL define active `street` plus passive `internet`, `home`, and `car` channels in deterministic order and bump `contentVersion` to `1.3.0`. Validation MUST reject invalid mode, negative or non-integer upkeep/capacity/passive-order time, locked channels without unlock requirements, and active channels with upkeep or capacity bonus.

#### Scenario: Shipped channel set validates

- **GIVEN** the shipped content dataset with `contentVersion` `1.3.0`
- **WHEN** validation runs
- **THEN** validation reports no issues and the registry exposes `street`, `internet`, `home`, and `car` with their configured mode, unlock requirements, multipliers, upkeep, and capacity bonus

#### Scenario: Reject invalid passive channel configuration

- **GIVEN** a dataset with a locked channel missing unlock requirements, an active channel with upkeep or capacity bonus, or invalid upkeep/capacity/passive-order-time values
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending field

### Requirement: Unlock channels with configured requirements

`UNLOCK_CHANNEL` (`{ channelId }`) SHALL be valid only while `playing` for a known locked channel whose requirements are met. Success MUST apply all money/item costs, set the channel unlocked, consume no RNG or time, and emit `ChannelUnlocked` plus cost events. Invalid commands MUST leave state, clock, and RNG unchanged.

#### Scenario: Unlock a passive channel

- **GIVEN** a playing character with enough money and a locked channel requiring money
- **WHEN** `UNLOCK_CHANNEL` targets that channel
- **THEN** the money cost is deducted, `channels[channelId].unlocked` becomes true, no clock time or RNG is consumed, and `ChannelUnlocked` plus `MoneyChanged` are emitted

#### Scenario: Reject unmet or duplicate unlock

- **GIVEN** a channel that is already unlocked or whose money/item/skill requirements are unmet, or a non-playing status
- **WHEN** `UNLOCK_CHANNEL` is dispatched
- **THEN** the command is rejected with a readable error and state, clock, and RNG remain unchanged

### Requirement: Preview and run deterministic passive sales

`RUN_PASSIVE_SALE` (`{ channelId, candyId, quantity }`) SHALL require `playing`, an unlocked passive channel, and positive integer quantity within owned stock. It MUST resolve all-or-nothing with one seeded RNG draw using the no-NPC channel formula and apply proceeds, stock, risk, XP, time, and statistics on success; invalid or rejected commands MUST follow the stated transition rules.

#### Scenario: Compute passive preview

- **GIVEN** an unlocked passive channel, owned candy, and heat/quantity values
- **WHEN** the passive preview is computed
- **THEN** unit price is `max(1, round(basePrice * district.priceMultiplier * channel.priceMultiplier))`, success chance uses base + district demand + channel bonus + skill bonus - heat/quantity penalties clamped to bounds, risk uses candy/channel/district values, and no NPC terms apply

#### Scenario: Successful passive order

- **GIVEN** an unlocked passive channel, heat 0, and owned candy with a seed whose first roll succeeds
- **WHEN** `RUN_PASSIVE_SALE` sells one candy
- **THEN** stock decreases by 1, money increases by the channel's integer price, heat increases by the channel/district risk formula, time advances by `passiveSaleTimeCostMinutes`, `stats.salesCompleted` and channel `salesCompleted` increment, XP is awarded once, and `PassiveSaleCompleted` is emitted

#### Scenario: Rejected passive order

- **GIVEN** an unlocked passive channel with a seed whose first roll fails
- **WHEN** `RUN_PASSIVE_SALE` resolves
- **THEN** inventory and money are unchanged, XP and level are unchanged, heat increases by the rejected risk, time advances, `stats.salesRejected` increments, and `PassiveSaleRejected` is emitted

#### Scenario: Reject invalid passive orders

- **GIVEN** a locked channel, an active street channel, unknown content, zero/non-integer quantity, zero stock, or a non-playing status
- **WHEN** `RUN_PASSIVE_SALE` is dispatched
- **THEN** the command is rejected with a readable error and state, clock, and RNG remain unchanged with no events

#### Scenario: Passive order can trigger a police encounter

- **GIVEN** heat high enough that a passive order's risk reaches the heat threshold
- **WHEN** the order resolves
- **THEN** heat clamps to 100, status becomes `policeEncounter`, and `PoliceEncounterStarted` is emitted

### Requirement: Charge daily upkeep and apply capacity bonuses

Unlocked channels with `upkeepCostPerDay` SHALL be charged when a valid domain command increments `clock.day` and ends while `playing`, in content order per elapsed day. Unpaid channels MUST lock; upkeep consumes no RNG/time. Unlocked `capacityBonus` SHALL expand restocking capacity, and load validation MUST allow total possible capacity.

#### Scenario: Charge upkeep on day rollover

- **GIVEN** an unlocked channel with `$10/day` upkeep, at least `$10`, and a valid command that crosses midnight while remaining `playing`
- **WHEN** the command resolves
- **THEN** `$10` is deducted, `UpkeepCharged` and an aggregate `MoneyChanged` are emitted after `ClockAdvanced`, and RNG is unchanged

#### Scenario: Lock a channel when upkeep cannot be paid

- **GIVEN** an unlocked channel with daily upkeep and less money than the fee
- **WHEN** a valid day-rollover command resolves
- **THEN** the channel becomes locked, no negative money is produced, and `ChannelLocked` is emitted

#### Scenario: Capacity bonus expands restocking

- **GIVEN** an unlocked channel with capacity bonus `+10` and base item cap `30`
- **WHEN** the player restocks up to the expanded cap
- **THEN** restocking succeeds up to `40` and is rejected above it

#### Scenario: Upkeep does not run outside playing

- **GIVEN** a command that crosses midnight but ends in `policeEncounter` or `arrested`, or an invalid command
- **WHEN** it resolves
- **THEN** no upkeep is charged and no `UpkeepCharged`/`ChannelLocked` event is emitted

### Requirement: Provide Channels view-model and pause-menu screen

The UI SHALL expose pure channel selectors for rows, unlock availability/reasons, capacity, and ordering previews. The pause menu MUST open a `channels` modal within `640×360` listing channels, supporting unlock and passive orders with previews, inline errors, in-place refresh, and Escape back to Pause without a new hotkey.

#### Scenario: Select channels view

- **GIVEN** state and content with locked and unlocked channels
- **WHEN** channel selectors run
- **THEN** rows report statuses, badges, sales counts, upkeep/capacity, requirements, unlock availability/reason, inventory capacity, and passive order previews or readable errors

#### Scenario: Unlock and run an order from pause

- **GIVEN** the pause menu is open
- **WHEN** the player opens Channels, unlocks an affordable channel, selects candy and quantity, and runs an order
- **THEN** the corresponding core command is dispatched, the screen refreshes in place after success, feedback is emitted, and no new global hotkey is introduced

#### Scenario: Keep Channels open on error

- **GIVEN** the Channels screen is open and a command fails validation
- **WHEN** the action is attempted
- **THEN** a readable inline error is shown, the screen stays open, and state/clock/RNG remain unchanged

#### Scenario: Pause menu fits eight buttons

- **GIVEN** the `640×360` logical canvas
- **WHEN** the pause menu lays out its eight buttons
- **THEN** all buttons fit inside the pause panel without overlap and remain within the canvas
