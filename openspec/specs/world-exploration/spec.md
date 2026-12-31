# world-exploration Specification

## Purpose

Let the player navigate one readable Tiled district, collide with the environment, follow the character with the camera, discover nearby NPC/supplier/charity interactions, and reliably synchronize the player's transform.

## Requirements
### Requirement: Render the starting district

The game SHALL render one Tiled-based district containing ground, collision geometry, a player spawn point, one NPC, one supplier point, and one charity point, using relative asset paths from the production build.

#### Scenario: Enter the district

- **GIVEN** a new game starts in the first district
- **WHEN** the world scene finishes loading
- **THEN** the district map, player character, NPC, supplier marker, and charity marker are visible at their configured positions

#### Scenario: Load assets from a nested deployment path

- **GIVEN** the production build is served under a nested path such as `/candyland/`
- **WHEN** the world scene loads the map and textures
- **THEN** all map/asset requests resolve relatively with no missing-file errors

### Requirement: Player movement and collision

The game SHALL move the player in response to directional keyboard input and MUST prevent the player from entering collision tiles or solid objects. Diagonal movement MUST be speed-normalized to match cardinal movement speed, and facing MUST remain a four-direction value with horizontal priority on diagonals.

#### Scenario: Move through open ground

- **GIVEN** the player is standing on an open walkable tile
- **WHEN** the player presses a cardinal movement direction
- **THEN** the character moves in that direction and faces that direction

#### Scenario: Diagonal movement speed and facing

- **GIVEN** the player is on open walkable ground
- **WHEN** the player holds a horizontal and a vertical movement key together
- **THEN** movement speed matches cardinal speed and facing uses the horizontal direction

#### Scenario: Blocked by an obstacle

- **GIVEN** the player attempts to move into a collision tile or solid object
- **WHEN** movement input is applied toward that obstacle
- **THEN** the character does not pass through or overlap the obstacle

#### Scenario: Clear held keys on focus loss

- **GIVEN** the player is holding a movement key
- **WHEN** the window loses focus or the tab becomes hidden
- **THEN** movement stops and keys are cleared so the character does not keep moving after focus returns

### Requirement: Camera follows the player

The camera SHALL follow the player as they move through the district while keeping the player and nearby interaction targets visible and clamping to map bounds.

#### Scenario: Move across the district

- **GIVEN** the player moves far enough to approach a screen edge
- **WHEN** the player continues moving
- **THEN** the camera translates with the player instead of leaving the character at the screen edge

### Requirement: Proximity interaction prompts

The game SHALL show a context-sensitive interaction prompt when the player is within range of an NPC, supplier, or charity point and hide it when the player leaves range.

#### Scenario: Approach an interactable

- **GIVEN** the player is outside an interactable's range
- **WHEN** the player moves within its interaction radius
- **THEN** a prompt identifying the available interaction is displayed

#### Scenario: Leave an interactable

- **GIVEN** an interaction prompt is visible
- **WHEN** the player moves outside the interaction radius
- **THEN** the prompt is hidden

### Requirement: Trigger context interaction

The game SHALL trigger the interaction associated with the nearest valid in-range target when the player presses Interact. The interaction MUST be activated with that target's identifier and type (NPC dialogue, charity donation, or supplier restock), and the world layer MUST NOT change gameplay rules itself.

#### Scenario: Interact with an NPC

- **GIVEN** the NPC interaction prompt is visible
- **WHEN** the player presses Interact
- **THEN** the NPC dialogue interaction is activated with that NPC's identifier

#### Scenario: Interact with charity

- **GIVEN** the charity interaction prompt is visible
- **WHEN** the player presses Interact
- **THEN** the charity interaction is activated with that charity's identifier

#### Scenario: Interact with the supplier

- **GIVEN** the supplier interaction prompt is visible
- **WHEN** the player presses Interact
- **THEN** the supplier restock interaction is activated with that supplier's identifier

### Requirement: Synchronize player transform at interaction boundaries

The world layer SHALL synchronously commit the player's latest world-pixel position and facing to simulation state before interaction, pause entry, save, or scene shutdown so those operations observe the exact final transform rather than a stale throttled value.

#### Scenario: Stop moving and save immediately

- **GIVEN** the player moved and stopped moving just before saving
- **WHEN** the save operation runs
- **THEN** the saved position and facing equal the exact final rendered player transform

#### Scenario: Walking does not refresh HUD selectors

- **GIVEN** the HUD is subscribed to domain view-model selectors that exclude coordinates
- **WHEN** the player walks without changing money, heat, or clock values
- **THEN** HUD render/listener callbacks are not invoked by transform synchronization alone
