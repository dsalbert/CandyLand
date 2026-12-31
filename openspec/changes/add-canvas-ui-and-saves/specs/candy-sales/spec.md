# Spec Delta

## ADDED Requirements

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
