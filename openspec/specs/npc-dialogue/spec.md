# npc-dialogue Specification

## Purpose

Provide choice-driven NPC conversations with action hooks so dialogue can lead directly into sale or restock screens while remaining safe to cancel and easy to navigate.

## Requirements
### Requirement: Start dialogue from NPC interaction

When the player activates an NPC interaction, the game SHALL open a dialogue panel containing the NPC's name and the first valid node of that NPC's dialogue tree and MUST block world movement. Active dialogue traversal SHALL remain UI-local and MUST NOT be stored in `GameState`.

#### Scenario: Open NPC conversation

- **GIVEN** the player activates an NPC with a valid dialogue tree
- **WHEN** the interaction starts
- **THEN** a dialogue panel opens with the NPC name and first dialogue line, and world movement is blocked

### Requirement: Traverse dialogue nodes and choices

Dialogue SHALL display the current speaker and text, allow the player to advance through linear nodes, present configured choices with keyboard and mouse selection and visible focus, and close when advancing past a terminal node without a next node or action. Every node and choice MUST come from validated dialogue content.

#### Scenario: Advance to the next line

- **GIVEN** a dialogue panel shows a node with a configured next node
- **WHEN** the player activates Advance
- **THEN** the panel displays the next dialogue node

#### Scenario: Select a dialogue choice

- **GIVEN** a dialogue node presents choices
- **WHEN** the player selects a choice with a next node
- **THEN** the panel displays the target choice node

#### Scenario: Reach the end of a conversation

- **GIVEN** the dialogue panel shows a terminal node with no action
- **WHEN** the player activates Advance
- **THEN** the dialogue panel closes and the player can move and interact again

### Requirement: Execute dialogue actions

A dialogue node or choice action SHALL execute its configured action (`OPEN_STREET_SALE`, `OPEN_SUPPLIER`, or `CLOSE`). Selecting `Sell candy` MUST close dialogue and open the street-sale screen directly without restoring world movement in between; selecting the supplier action MUST open the supplier restock screen; closing the destination screen MUST return to the world.

#### Scenario: Sell candy choice opens sale directly

- **GIVEN** the NPC dialogue shows the `Sell candy` choice
- **WHEN** the player selects `Sell candy`
- **THEN** the dialogue closes, the street-sale screen opens immediately, and world movement never becomes active between the two screens

#### Scenario: Supplier choice opens restock screen

- **GIVEN** a dialogue node offers a supplier action
- **WHEN** the player selects it
- **THEN** the supplier restock screen opens and world movement remains blocked until it closes

#### Scenario: Close action ends conversation

- **GIVEN** a dialogue choice has the `CLOSE` action
- **WHEN** the player selects it
- **THEN** the dialogue closes and world input is restored

### Requirement: Cancel dialogue skips pending actions

The player SHALL be able to cancel dialogue before reaching a node or choice action using Escape or a cancel control. Canceling MUST close the dialogue panel, restore world input, and skip any pending action trigger without changing game state.

#### Scenario: Cancel a conversation

- **GIVEN** a multi-node dialogue is open
- **WHEN** the player presses Cancel
- **THEN** the dialogue closes, world input is restored, and no pending dialogue action executes

### Requirement: Keep dialogue state UI-local across session transitions

Dialogue traversal state SHALL remain UI-local. Leaving to the title screen, loading a save, or starting a new game MUST discard any active dialogue, and entering a session MUST begin with no dialogue open.

#### Scenario: Loading a save discards active dialogue

- **GIVEN** a dialogue is open
- **WHEN** the player returns to title and loads a save
- **THEN** the loaded session starts in the world with no dialogue panel open

#### Scenario: Saving is not reachable mid-dialogue

- **GIVEN** a dialogue modal is open
- **WHEN** the player presses Escape
- **THEN** the dialogue cancels rather than opening the pause/save menu
