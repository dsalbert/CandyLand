# inventory-management Specification

## Purpose

Track item quantities accurately, allow the player to buy replacement candy stock from a supplier, and keep stackable inventory distinct from channel unlocks and assets.

## Requirements
### Requirement: Track item quantities

The simulation SHALL store inventory as item identifiers mapped to nonnegative integer quantities. Adding or removing items MUST preserve accurate totals, MUST NOT create negative stock, and MUST remove zero-quantity entries after removals.

#### Scenario: Consume sold candy

- **GIVEN** the player owns at least one unit of a candy
- **WHEN** a sale completes for a positive quantity
- **THEN** the inventory quantity for that candy decreases by the sold amount

#### Scenario: Reject an oversell attempt

- **GIVEN** the player owns fewer candies than the requested sale quantity
- **WHEN** the sale command is validated
- **THEN** the command is rejected and the inventory quantity remains unchanged

#### Scenario: Remove empty inventory entries

- **GIVEN** the player owns exactly one candy
- **WHEN** that candy is consumed
- **THEN** the item key is removed from inventory instead of remaining with a zero quantity

### Requirement: Buy candy stock from a supplier

The simulation SHALL allow a valid `BUY_CANDY_STOCK` command when quantity is a positive integer no greater than `supplier.maxStock`, total cost (`unitCost * quantity`) does not exceed money, and resulting stock does not exceed `maxInventoryPerItem`. Valid purchases MUST subtract money, add stock, set `flags.metSupplier` to true, advance configured time, and emit events; invalid purchases MUST change nothing (including `flags.metSupplier`) and consume no RNG.

#### Scenario: Buy stock with sufficient funds

- **GIVEN** the player has 30 money, 10 candies, `flags.metSupplier` false, and the supplier sells candy for 2 each with a stock cap of 30
- **WHEN** the player buys 5 candies
- **THEN** money becomes 20, inventory becomes 15, `flags.metSupplier` becomes true, time advances by the configured restock cost, and `StockPurchased` is emitted

#### Scenario: Reject purchase with insufficient funds

- **GIVEN** the player has 3 money, `flags.metSupplier` false, and the supplier charges 2 per candy
- **WHEN** the player attempts to buy 2 candies
- **THEN** the purchase is rejected with money, inventory, clock, RNG, and `flags.metSupplier` unchanged

#### Scenario: Reject purchase above stock cap

- **GIVEN** the player owns 28 candies and `maxInventoryPerItem` is 30
- **WHEN** the player attempts to buy 3 candies
- **THEN** the purchase is rejected and all state remains unchanged

#### Scenario: Reject invalid purchase quantity

- **GIVEN** the supplier is available
- **WHEN** the player requests zero, negative, non-integer, or non-finite quantity
- **THEN** the purchase is rejected and all state remains unchanged

### Requirement: Keep unlocks separate from inventory stacks

Channel unlocks and owned assets SHALL be represented in channel runtime state rather than inventory quantities. Inventory MUST hold only stackable candy and consumable item quantities. The MVP `ItemKind` is `'candy' | 'consumable'`; `'key'` is reserved for future non-channel story items (not car, apartment, or hacker unlocks) and is not part of MVP item definitions or inventory stacks.

#### Scenario: Unlocking a channel does not add inventory

- **GIVEN** the player has no inventory items
- **WHEN** a channel is unlocked
- **THEN** the channel runtime state marks it unlocked and inventory remains empty

#### Scenario: Key assets are not stacked as candy

- **GIVEN** future key assets such as a car or apartment lease exist
- **WHEN** inventory contents are listed
- **THEN** those assets are not represented as item quantity stacks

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
