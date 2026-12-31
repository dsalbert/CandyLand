# risk-and-consequences Specification

## Purpose

Represent bounded heat with readable labels, trigger police encounters from any risk source, provide explicit bribe and arrest-resolution commands, and apply scaled charity and bounded reputation effects.

## Requirements
### Requirement: Maintain bounded heat and readable labels

The simulation SHALL keep heat as an integer clamped to 0 through 100 and classify it into text labels: 0–24 Low, 25–49 Watch, 50–74 High, 75–99 Critical, and 100 Bust. Heat display MUST include both the numeric value and the label rather than relying on color alone.

#### Scenario: Heat above maximum clamps

- **GIVEN** the player's heat is 95
- **WHEN** a valid action adds 20 heat
- **THEN** stored heat becomes 100 rather than 115

#### Scenario: Heat below minimum clamps

- **GIVEN** the player's heat is 5
- **WHEN** an action reduces heat by 20
- **THEN** stored heat becomes 0 rather than a negative value

#### Scenario: Heat label bands

- **GIVEN** heat values 0, 24, 25, 49, 50, 74, 75, 99, and 100
- **WHEN** the heat label selector runs
- **THEN** the labels are Low, Low, Watch, Watch, High, High, Critical, Critical, and Bust respectively

### Requirement: Trigger police encounter from any threshold-crossing action

Any valid command that increases heat to 100 or more SHALL clamp heat to 100, enter the `policeEncounter` status, create a deterministic encounter identifier, emit `PoliceEncounterStarted`, and block all commands except `OFFER_BRIBE` and `ACCEPT_ARREST`.

#### Scenario: Successful sale reaches threshold

- **GIVEN** the player's heat is below 100 and a successful sale adds enough heat to reach 100
- **WHEN** the sale resolves
- **THEN** heat becomes 100 and the game enters `policeEncounter` with movement and sales blocked

#### Scenario: Rejected sale reaches threshold

- **GIVEN** the player's heat is 100 minus the rejection risk of a valid sale
- **WHEN** the sale resolves as rejected
- **THEN** heat becomes 100 and the game enters `policeEncounter`

#### Scenario: Non-sale risk source reaches threshold

- **GIVEN** the player's heat is below 100 and any other valid action adds enough heat to reach 100
- **WHEN** the action resolves
- **THEN** heat becomes 100 and the game enters `policeEncounter`

### Requirement: Resolve an encounter with a bribe

`OFFER_BRIBE` SHALL be valid only during `policeEncounter` and when money is at least the configured bribe cost; it consumes exactly one RNG draw and advances configured time. Success MUST deduct the bribe cost, reduce heat by `heatReduction` so post-bribe heat is strictly below 100, clear the encounter, return to `playing`, and emit `BribeAccepted`. Failure MUST NOT deduct money and MUST transition to `arrested`.

#### Scenario: Successful bribe

- **GIVEN** a police encounter is active, money is 30, bribe cost is 25, heat is 100, heat reduction is 60, and the deterministic outcome is success
- **WHEN** the player offers the bribe
- **THEN** money becomes 5, heat becomes 40, the encounter clears, status becomes `playing`, and time advances

#### Scenario: Failed bribe keeps money

- **GIVEN** a police encounter is active, money is 30, and the deterministic bribe outcome is failure
- **WHEN** the player offers the bribe
- **THEN** money remains 30, status becomes `arrested`, and `PlayerArrested` is emitted

#### Scenario: Unaffordable bribe is unavailable

- **GIVEN** a police encounter is active and money is less than the bribe cost
- **WHEN** the player attempts to offer the bribe
- **THEN** the command is rejected without consuming RNG or changing state, and `ACCEPT_ARREST` remains available

#### Scenario: Successful bribe leaves heat below threshold

- **GIVEN** a police encounter is active at heat 100 with a valid bribe configuration
- **WHEN** a bribe succeeds
- **THEN** resulting heat is at most 99

### Requirement: Accept arrest explicitly

`ACCEPT_ARREST` SHALL always be valid during `policeEncounter` and MUST transition directly to `arrested` with no RNG draw, no money deduction, and emit `PlayerArrested`.

#### Scenario: Surrender during an encounter

- **GIVEN** a police encounter is active and the player has enough money for a bribe
- **WHEN** the player chooses `ACCEPT_ARREST`
- **THEN** status becomes `arrested`, money and RNG remain unchanged, and `PlayerArrested` is emitted

### Requirement: Arrested state is terminal for the run

Arrest SHALL be terminal for the current run. While `arrested`, all domain commands MUST be rejected without changing state or RNG; only loading a save or starting a new game may resume play.

#### Scenario: Reject actions while arrested

- **GIVEN** the game status is `arrested`
- **WHEN** the player attempts to sell candy, buy stock, donate, move, or interact
- **THEN** those commands are rejected and state remains unchanged

### Requirement: Donate to charity with scaled formula

A valid donation SHALL be a positive integer amount at least `minDonation` and no greater than money. The simulation MUST subtract the amount, reduce heat by `floor(amount / moneyPerHeatPoint)` capped at current heat, increase reputation by `floor(amount / moneyPerReputationPoint)` capped at `maxReputation`, advance time, and emit events. Splitting donations MUST NOT yield more benefit than donating the sum.

#### Scenario: Valid donation applies scaled effects

- **GIVEN** the player has 100 money, heat 50, reputation 0, and defaults of 1 money per heat and 5 money per reputation with minimum donation 5
- **WHEN** the player donates 25
- **THEN** money becomes 75, heat becomes 25, reputation becomes 5, time advances by 5 minutes, and `CharityDonated` is emitted

#### Scenario: Splitting donations cannot beat the sum

- **GIVEN** the player compares donating 8 twice versus donating 16 once under default settings (`moneyPerHeatPoint = 1`, `moneyPerReputationPoint = 5`)
- **WHEN** both sequences resolve
- **THEN** heat reduction is equal (16), the split sequence yields 2 reputation total (`1 + 1`), and the single donation yields 3 reputation (`floor(16 / 5) = 3`), so splitting yields strictly less reputation and never more of either benefit

#### Scenario: Reject invalid donations

- **GIVEN** the charity action is available
- **WHEN** the player submits zero, a negative amount, a non-integer, a non-finite value, less than `minDonation`, or more than owned money
- **THEN** the donation is rejected with all state and RNG unchanged

#### Scenario: Reputation is capped

- **GIVEN** the player's reputation is 98 and `maxReputation` is 100
- **WHEN** the player makes a donation that would add 5 reputation
- **THEN** reputation becomes 100 rather than exceeding the maximum

### Requirement: Display police encounter screen

During a police encounter the game SHALL show a blocking modal with the heat warning, bribe cost and eligibility, a bribe action, and an accept-arrest action. When the bribe is unaffordable the screen MUST indicate it is unavailable while keeping accept-arrest enabled. The screen MUST dispatch `OFFER_BRIBE` or `ACCEPT_ARREST` and MUST prevent world actions and saving while open.

#### Scenario: Encounter with affordable bribe

- **GIVEN** a police encounter is active and the player can afford the bribe
- **WHEN** the encounter screen is shown
- **THEN** bribe cost, bribe action, and accept-arrest action are available and world actions are blocked

#### Scenario: Encounter with unaffordable bribe

- **GIVEN** a police encounter is active and money is below the bribe cost
- **WHEN** the encounter screen is shown
- **THEN** the bribe action is indicated unavailable and accept-arrest remains available

#### Scenario: Successful bribe closes the screen

- **GIVEN** the encounter screen is open and the bribe succeeds
- **WHEN** the result resolves
- **THEN** the screen closes, heat is below 100, and world control returns

### Requirement: Display charity screen

The game SHALL provide a charity screen with amount entry or quantity controls, displayed money/heat/minimum donation information, validation messages, confirm, and cancel actions. Valid confirmation MUST dispatch `DONATE_CHARITY`; invalid input MUST show a readable message and leave state unchanged.

#### Scenario: Donate through the screen

- **GIVEN** the player has enough money to meet the minimum donation
- **WHEN** the player enters a valid amount and confirms
- **THEN** the donation command is dispatched and money, heat, reputation, and HUD update

#### Scenario: Reject invalid donation in the screen

- **GIVEN** the charity screen is open
- **WHEN** the player submits zero, a negative, non-integer, below-minimum, or unaffordable amount
- **THEN** a readable validation message appears and money, heat, and reputation remain unchanged

#### Scenario: Cancel charity screen

- **GIVEN** the charity screen is open
- **WHEN** the player cancels
- **THEN** the screen closes and state remains unchanged

### Requirement: Display arrest screen

When the game enters the arrested state, the game SHALL show an arrest screen with a run summary and only Load Game or New Game recovery actions, blocking world movement, sales, charity, and dialogue.

#### Scenario: Arrest screen blocks gameplay

- **GIVEN** the player is arrested
- **WHEN** the arrest screen is shown
- **THEN** world and gameplay actions are blocked and only Load Game and New Game recovery actions are available
