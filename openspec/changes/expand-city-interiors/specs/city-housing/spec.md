# Spec Delta

## Purpose

Define rentable residence buildings that reuse the existing Home channel lease, gate entry on an active lease, and provide walkable persistent apartment interiors.

## ADDED Requirements

### Requirement: Define and validate rentable residence buildings

The content dataset SHALL ship content version `1.10.0` with two `residence` buildings (`downtown-rosewood-loft`, `uptown-sugar-heights`), each declaring `requiredChannelId: home` and a generated walkable interior map with spawn/exit and no supplier markers. Validation MUST reject residence buildings with missing/unknown channel requirements, invalid fields, invalid maps/points, or supplier markers.

#### Scenario: Shipped residences validate

- **GIVEN** the shipped content dataset
- **WHEN** content validation runs
- **THEN** validation reports no issues at `contentVersion` `1.10.0`, both residences belong to their configured districts with `kind: residence` and `requiredChannelId: home`, and each generated interior map matches bounds with walkable spawn/exit, solid walls/furniture, reachable points, and no supplier markers

#### Scenario: Reject invalid residence content

- **GIVEN** a residence building with a missing/unknown `requiredChannelId`, duplicate/empty fields, missing/mismatched interior map, non-walkable spawn/exit, or interior supplier marker
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending building, channel, map, or marker field

### Requirement: Gate residence entry on the existing Home channel lease

`ENTER_BUILDING` for a residence SHALL require `channels.home.unlocked === true`. When locked it MUST reject with a readable `BUILDING_CHANNEL_LOCKED` error mentioning the Home lease and Channels screen, leaving state, clock, RNG, money, inventory, and events unchanged. The existing `UNLOCK_CHANNEL` Home lease and daily upkeep remain the only rental mechanism; no new command, modal, hotkey, or currency is added.

#### Scenario: Locked residence rejects and Home unlock enables entry

- **GIVEN** the player is playing near a residence in its district with the `home` channel locked
- **WHEN** `ENTER_BUILDING` is dispatched before and after unlocking `home` through `UNLOCK_CHANNEL`
- **THEN** the locked attempt rejects with `BUILDING_CHANNEL_LOCKED` and unchanged state/time/RNG/events; a valid Home unlock keeps existing `$120`/no-time/no-RNG rules, and the subsequent entry sets `player.interiorId`/spawn/facing up, emits `BuildingEntered`, and changes no time/RNG/money

#### Scenario: Lease upkeep and residence interior persistence

- **GIVEN** the player has unlocked Home and is inside a residence
- **WHEN** day-rollover upkeep charges or locks Home, the player exits, travels, or saves/loads while inside
- **THEN** existing `$10/day` Home upkeep and lock rules still apply, exiting a residence remains allowed after a later lock, travel clears the interior, and a valid saved interior state restores the residence interior/position/HUD under schema `7` even if the channel is currently locked, with no new persisted fields or migration
