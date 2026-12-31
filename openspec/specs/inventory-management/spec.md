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
