# Spec Delta

## ADDED Requirements

### Requirement: View inventory screen

The game SHALL provide an inventory screen listing each owned item with its display name and current quantity. Items with zero quantity MUST NOT appear as owned stock. The screen MUST show an empty state when the player owns nothing and MUST reflect all completed inventory changes when reopened.

#### Scenario: Open inventory with items

- **GIVEN** the player owns candy and another tracked item
- **WHEN** the player opens the inventory screen
- **THEN** each owned item is listed with its name and current quantity

#### Scenario: Open empty inventory

- **GIVEN** the player owns no items
- **WHEN** the player opens the inventory screen
- **THEN** a readable empty-state message is shown

#### Scenario: Inventory updates while closed

- **GIVEN** the inventory screen is closed after a sale or purchase
- **WHEN** the player opens inventory again
- **THEN** displayed quantities reflect all completed inventory changes

### Requirement: Close inventory and resume play

The inventory screen SHALL be closable with Cancel/Escape or a close action. Closing it MUST return input to the previous game context unless another blocking state or modal remains active.

#### Scenario: Close inventory

- **GIVEN** the inventory screen is open above the world
- **WHEN** the player closes it
- **THEN** the inventory screen disappears and world movement is available unless another modal or game state blocks it

### Requirement: Supplier restock screen

The game SHALL provide a supplier restock screen showing the candy, unit cost, owned stock, stock cap, quantity control, total cost, confirm, and cancel actions. Valid confirmation MUST dispatch `BUY_CANDY_STOCK`; insufficient funds or stock-cap violations MUST show a readable message and leave state unchanged; cancel MUST leave state unchanged.

#### Scenario: Purchase stock through the screen

- **GIVEN** the player can afford at least one candy from the supplier
- **WHEN** the player selects a valid quantity and confirms
- **THEN** the purchase command is dispatched and money, stock, and HUD update

#### Scenario: Reject unaffordable purchase in the screen

- **GIVEN** the selected quantity costs more than the player's money or exceeds the stock cap
- **WHEN** the player attempts to confirm
- **THEN** a readable validation message appears and money and stock remain unchanged

#### Scenario: Cancel restock screen

- **GIVEN** the supplier restock screen is open
- **WHEN** the player cancels
- **THEN** the screen closes and money, stock, and time remain unchanged
