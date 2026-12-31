# Spec Delta

## ADDED Requirements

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
