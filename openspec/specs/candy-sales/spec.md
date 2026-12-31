# candy-sales Specification

## Purpose

Resolve street-candy sales with deterministic, integer, all-or-nothing outcomes, apply the resulting money, stock, heat, time, and statistics, and define zero-stock behavior.

## Requirements
### Requirement: Validate sale quantity and zero stock

A sale SHALL be rejected without changing state, RNG, NPC runtime state, flags, or statistics when quantity is zero, negative, non-finite, non-integer, exceeds owned stock, or references unknown content. A valid sale offer with zero owned stock MUST be non-confirmable and MUST leave state unchanged.

#### Scenario: Request more candy than owned

- **GIVEN** the player owns one candy
- **WHEN** the player attempts to sell five candies
- **THEN** the command is rejected with all state and RNG unchanged

#### Scenario: Zero-stock sale offer

- **GIVEN** the player owns zero candies
- **WHEN** the player attempts to sell candy
- **THEN** the offer reports an out-of-stock state, confirmation is unavailable, and no state changes

#### Scenario: Malformed sale quantity

- **GIVEN** the player owns candy
- **WHEN** the player requests a quantity that is zero, negative, non-integer, or non-finite
- **THEN** the command is rejected with a readable validation error and all state unchanged

#### Scenario: Validation failure leaves NPC state and flags unchanged

- **GIVEN** the NPC has `interactions` 0 and `relationship` 0 and `flags.firstSaleCompleted` is false
- **WHEN** a sale fails validation because of invalid quantity or unknown IDs
- **THEN** `npc.interactions` and `npc.relationship` remain 0, `flags.firstSaleCompleted` remains false, and statistics are unchanged

### Requirement: Compute integer sale price and success chance

Sale preview and resolution SHALL compute `unitPrice = max(1, round(basePrice * district.priceMultiplier * channel.priceMultiplier * npc.preferences.priceMultiplier))` and `totalProceeds = unitPrice * quantity`. `successChance` MUST be clamped using base success, NPC trust, district demand, channel success, tag affinity, skill bonus, heat penalty, and quantity penalty; all currency MUST be integers.

#### Scenario: Compute an integer price and total

- **GIVEN** a candy with base price 7 and multipliers of 1.0 for a quantity of 3
- **WHEN** the sale preview is computed
- **THEN** the unit price is 7 and the total proceeds are 21

#### Scenario: Round fractional prices and enforce minimum

- **GIVEN** multipliers produce a fractional result below 1 or between whole dollars
- **WHEN** the sale preview is computed
- **THEN** the unit price is rounded to a whole dollar and is never less than 1

#### Scenario: Clamp success chance

- **GIVEN** modifiers that would push success chance above its maximum or below its minimum
- **WHEN** the sale preview is computed
- **THEN** success chance is clamped to the configured minimum and maximum bounds

#### Scenario: Apply tag affinity bonus

- **GIVEN** a candy whose tags match the NPC's preferred candy tags
- **WHEN** success chance is computed
- **THEN** the configured tag affinity bonus is included; a non-matching candy receives no bonus

### Requirement: Complete a successful sale

A valid sale SHALL resolve all-or-nothing with exactly one seeded RNG draw and MUST increment `npc.interactions` by 1 on every valid attempt. On success it MUST remove candy, add integer proceeds, add clamped risk to heat (possibly triggering police), raise `npc.relationship` by 1 (max 100), update sale/channel statistics, set `flags.firstSaleCompleted`, award `xpPerSuccessfulSale` XP with level-ups (see progression-and-skills), advance time, and emit `SaleCompleted` plus progression events.

#### Scenario: Successful one-candy sale

- **GIVEN** default content, heat 0, one candy owned, seed `candyland`, and an NPC with `interactions` 0 and `relationship` 0
- **WHEN** the player sells one candy
- **THEN** inventory decreases by 1, money increases by 7, heat increases by 2, time advances by 10 minutes, `npc.interactions` becomes 1, `npc.relationship` becomes 1, `stats.salesCompleted` becomes 1, `stats.totalEarned` increases by 7, the street channel's `salesCompleted` becomes 1, `flags.firstSaleCompleted` becomes true, `player.xp` increases by 20, and `SaleCompleted` plus `XpGained` are emitted

#### Scenario: Bulk sale uses one draw

- **GIVEN** default content, heat 0, ten candies owned, and a seed whose first roll succeeds
- **WHEN** the player sells all ten candies
- **THEN** inventory decreases by 10, money increases by 70, heat increases by 11, exactly one RNG draw is consumed, XP increases once by the flat per-sale award, and time advances by 10 minutes

#### Scenario: Successful sale triggers a level-up

- **GIVEN** a character at level `1` with `90` XP and default `xpPerLevel` `100`
- **WHEN** a successful sale awards `20` XP
- **THEN** the character reaches level `2` with `10` XP, gains one skill point, and `LevelUp` is emitted

#### Scenario: Rejected sale awards no XP

- **GIVEN** a character with a known XP and level and a sale that resolves as rejected
- **WHEN** the sale resolves
- **THEN** XP and level remain unchanged and no `XpGained` or `LevelUp` event is emitted

### Requirement: Resolve a rejected sale

When the seeded roll fails, the sale SHALL NOT remove candy or add money, MUST apply rejection risk computed with `rejectedSaleRiskMultiplier`, leave `npc.relationship` and `flags.firstSaleCompleted` unchanged while incrementing `npc.interactions` by 1, increment `stats.salesRejected`, advance time, and emit `SaleRejected` with a notification. Rejection risk MUST also be able to trigger a police encounter at the heat threshold.

#### Scenario: Rejected offer keeps stock and money

- **GIVEN** default content, heat 0, one candy owned, seed `lucky`, an NPC with `interactions` 0 and `relationship` 0, and `flags.firstSaleCompleted` false
- **WHEN** the player sells one candy
- **THEN** inventory and money remain unchanged, heat increases by 1, time advances by 10 minutes, `npc.interactions` becomes 1, `npc.relationship` remains 0, `stats.salesRejected` becomes 1, `flags.firstSaleCompleted` remains false, and `SaleRejected` is emitted

#### Scenario: Rejection triggers police at threshold

- **GIVEN** the player's heat is 99 and a rejected sale adds at least 1 heat
- **WHEN** the sale resolves as rejected
- **THEN** heat becomes 100 and the game enters the police encounter state

### Requirement: Open a street sale screen

Selecting `Sell candy` from the NPC dialogue or activating a configured sale interaction SHALL open a street-sale screen showing the candy name, owned quantity, quantity selector limited by available stock, unit price, total proceeds, success chance, risk amount, heat preview, confirm, and cancel actions. Confirm MUST dispatch the sale command; cancel MUST leave state unchanged.

#### Scenario: Open sale with available stock

- **GIVEN** the player owns candy and selects `Sell candy` from the NPC dialogue
- **WHEN** the sale screen opens
- **THEN** the candy is selected, the quantity control is limited by owned stock, and integer price, success, risk, and heat previews are shown

#### Scenario: Cancel a sale

- **GIVEN** the street-sale screen is open
- **WHEN** the player cancels
- **THEN** the screen closes and money, inventory, heat, clock, and RNG remain unchanged

### Requirement: Display zero-stock sale state

When the player owns zero candy, opening the sale screen SHALL display a readable out-of-stock message and MUST disable quantity increment and confirmation while leaving state unchanged.

#### Scenario: Open sale with zero stock

- **GIVEN** the player owns zero candy
- **WHEN** the sale screen opens
- **THEN** an out-of-stock message is shown, confirmation is disabled, and no sale command changes state

### Requirement: Show sale outcome feedback

After a sale command resolves, the UI MUST display a readable success or rejection result and MUST update inventory, money, heat, and time displays. Validation failures MUST show a readable error without altering state.

#### Scenario: Show successful sale feedback

- **GIVEN** a sale resolves as successful
- **WHEN** the result is presented
- **THEN** a success message appears and the HUD/inventory reflect the updated money, stock, and heat

#### Scenario: Show rejected sale feedback

- **GIVEN** a sale resolves as rejected
- **WHEN** the result is presented
- **THEN** a rejection message appears and the HUD/inventory reflect unchanged stock/money and increased heat
