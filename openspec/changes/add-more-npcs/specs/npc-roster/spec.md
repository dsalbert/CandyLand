# Spec Delta

## Purpose

Define, validate, place, and run a larger shipped NPC roster with distinct dialogue trees, street-sale preferences, district map markers, and per-NPC runtime state.

## ADDED Requirements

### Requirement: Define and validate expanded NPC roster

The content dataset SHALL ship content version `1.8.0` with eight NPCs: existing `mara`/`jules` plus `rosie`, `benny`, `tavi` in Downtown and `celeste`, `oscar`, `priya` in Uptown. Validation MUST reject duplicate/empty IDs, names, or sprite keys, missing/mismatched dialogue trees, invalid preferences, and NPCs not listed in exactly one district's `npcIds`.

#### Scenario: Shipped roster validates

- **GIVEN** the shipped content dataset
- **WHEN** content validation runs
- **THEN** it reports no issues, `contentVersion` is `1.8.0`, the registry exposes eight NPCs with four in each district, existing `mara`/`jules` definitions are preserved, and every NPC has a nonempty name, sprite key, dialogue tree, and valid preference profile

#### Scenario: Reject invalid NPC content

- **GIVEN** a dataset with a duplicate or empty NPC ID/name/sprite key, an unknown dialogue tree, invalid preference tags or out-of-range price/trust values, or an NPC listed in zero or multiple districts
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending NPC or district field

### Requirement: Ship distinct NPC dialogue and street-sale preferences

Every new NPC SHALL have a unique valid dialogue tree with at least one `OPEN_STREET_SALE` action naming that same NPC and the `street` channel, plus distinct preference tags and valid price/trust modifiers. Shipped dialogue MUST validate and route sales through the existing street-sale flow.

#### Scenario: Every new NPC offers their own street sale

- **GIVEN** the shipped dialogue trees for `rosie`, `benny`, `tavi`, `celeste`, `oscar`, and `priya`
- **WHEN** dialogue validation and shipped-content assertions run
- **THEN** each NPC's tree has distinct readable text and an `OPEN_STREET_SALE` action targeting that NPC and `street`, and all tree nodes/choices validate

#### Scenario: Sales use the selected NPC's preferences and runtime

- **GIVEN** a playing session with an owned candy and a new NPC whose preferences include or exclude that candy's tags
- **WHEN** the player completes a valid street sale with that NPC
- **THEN** preview price/success reflects that NPC's preferences, exactly that NPC's `interactions`/`relationship` updates, and other NPC runtime entries remain unchanged; invalid or rejected attempts follow existing sale rules

### Requirement: Place NPC markers on district maps

Each district map SHALL contain exactly one `npc` marker per NPC in its `district.npcIds` at a walkable position reachable from spawn. Existing spawn, supplier, charity, object, and building markers MUST keep their coordinates, order, and content IDs, and generated `.tmj` files and dataset contracts MUST stay in parity.

#### Scenario: Shipped maps include expanded roster markers

- **GIVEN** the generated `downtown` and `uptown` maps
- **WHEN** markers, walkability, and connectivity are validated
- **THEN** each district has four `npc` markers including three appended markers for its new NPCs, every marker is inside bounds on a walkable tile reachable from spawn, existing markers retain their coordinates/order/content IDs, and `.tmj`/dataset contracts match

#### Scenario: Reject invalid NPC marker or district membership

- **GIVEN** an NPC marker that is unknown, duplicated, not listed in the district's `npcIds`, out of bounds, or on a solid tile, or a listed NPC with no marker
- **WHEN** content/map validation runs
- **THEN** validation rejects it with a readable message and no session starts
