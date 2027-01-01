# Spec Delta

## MODIFIED Requirements

### Requirement: Compute integer sale price and success chance

Street-sale preview and resolution SHALL compute `unitPrice = max(1, round(basePrice * district.priceMultiplier * channel.priceMultiplier * npc.preferences.priceMultiplier) + floor(haggling / 2))` and `totalProceeds = unitPrice * quantity`. `successChance` MUST clamp using base success, NPC trust, district demand, channel success, tag affinity, skill bonus, `floor(charisma / 2) * 0.02`, heat penalty, and quantity penalty; all currency is integer.

#### Scenario: Compute an integer price and total

- **GIVEN** a candy with base price 7, multipliers of 1.0, quantity 3, and Haggling 1
- **WHEN** the sale preview is computed
- **THEN** the unit price is 7 and the total proceeds are 21

#### Scenario: Round fractional prices and enforce minimum

- **GIVEN** multipliers produce a fractional result below 1 or between whole dollars
- **WHEN** the sale preview is computed
- **THEN** the unit price is rounded to a whole dollar, includes the integer Haggling bonus, and is never less than 1

#### Scenario: Clamp success chance

- **GIVEN** modifiers that would push success chance above its maximum or below its minimum
- **WHEN** the sale preview is computed
- **THEN** success chance is clamped to the configured minimum and maximum bounds after characteristic and other bonuses

#### Scenario: Apply tag affinity bonus

- **GIVEN** a candy whose tags match the NPC's preferred candy tags
- **WHEN** success chance is computed
- **THEN** the configured tag affinity bonus is included; a non-matching candy receives no bonus

#### Scenario: Apply characteristic bonuses

- **GIVEN** a state with Charisma 2 and Haggling 2 (the equivalent `floor(stat / 2)` bonuses are +0.02 success and +1 unit price)
- **WHEN** a street-sale preview is computed
- **THEN** the unit price includes the Haggling +1, the success chance includes the Charisma +0.02 before clamping, and all values remain deterministic integer money/rounded probability values with outfits visual-only
