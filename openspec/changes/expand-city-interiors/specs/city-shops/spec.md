# Spec Delta

## Purpose

Define functional shop buildings with validated interior supplier markers, interior restock interactions using existing stock-purchase rules, and shop-exclusive candies.

## ADDED Requirements

### Requirement: Define and validate shop buildings, suppliers, and stock

The content dataset SHALL ship content version `1.10.0` with four `shop` buildings (`downtown-sweet-spot`, `downtown-corner-store`, `uptown-confectionery`, `uptown-candy-atelier`), two new candies (`berry-bonbon`, `peppermint-bark`), and supplier definitions for all shop counters. Validation MUST reject shop buildings without valid district-listed interior suppliers, invalid candies/suppliers, or invalid interior supplier markers.

#### Scenario: Shipped shops validate

- **GIVEN** the shipped content dataset
- **WHEN** content validation runs
- **THEN** validation reports no issues at `contentVersion` `1.10.0`, all four shop buildings are valid with at least one interior supplier marker, every shop supplier references a known candy in its district's `interactionIds`, the two new candies/suppliers have valid fields, and all marker positions are walkable and reachable from interior spawn

#### Scenario: Reject invalid shop content

- **GIVEN** a dataset where a shop lacks a supplier marker, references an unknown or non-district supplier, has duplicate or out-of-bounds/solid/unreachable interior supplier markers, or defines invalid candy/supplier fields
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending building, supplier, candy, or marker field

### Requirement: Run restock interactions inside shops using existing supplier rules

Inside a shop, each validated interior supplier SHALL expose a restock entity/target and prompt; activating it MUST open the existing supplier restock screen and dispatch `BUY_CANDY_STOCK` with unchanged validation, time, flags, money, inventory, heat, events, and no-RNG/no-new-command rules. Exiting the shop MUST remove interior supplier targets and restore district targets.

#### Scenario: Restock inside a shop

- **GIVEN** the player is inside a shop near a validated interior supplier marker
- **WHEN** the player activates the restock prompt and confirms a valid purchase
- **THEN** the prompt names the supplier, the existing supplier restock screen opens, the valid purchase deducts money, adds stock, sets `flags.metSupplier`, advances restock time, emits existing purchase events, and consumes no RNG; invalid quantity, insufficient funds, or stock-cap attempts leave state unchanged

#### Scenario: Interior supplier lifecycle and new candy trading

- **GIVEN** the player enters and later exits a shop, or owns a new shop-exclusive candy
- **WHEN** the interior loads/exits and the player trades that candy in an existing sale flow
- **THEN** interior supplier entities/targets appear only while inside the shop and are removed on exit/travel with exterior targets restored, interior suppliers add no exterior district markers or new modal kinds/commands/events/hotkeys, and `berry-bonbon`/`peppermint-bark` follow normal existing sale preview and outcome rules
