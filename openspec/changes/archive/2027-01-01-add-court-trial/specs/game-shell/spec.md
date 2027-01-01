# Spec Delta

## MODIFIED Requirements

### Requirement: Pause and resume

The pause menu SHALL provide Resume, City Map, Skills, Channels, Bribe, Save Game, Load Game, Sound/Mute toggle, and Return to Title in a nine-button layout within `640×360`. Opening pause MUST suspend world movement and resuming MUST restore it. Save Game MUST be unavailable when game status is `policeEncounter`, `jailed`, or `court`.

#### Scenario: Pause and resume

- **GIVEN** the player is controlling the character in the district
- **WHEN** the player opens the pause menu and selects Resume
- **THEN** the pause menu closes and movement and interaction controls return to the world

#### Scenario: Return to title

- **GIVEN** the pause menu is open
- **WHEN** the player selects Return to Title
- **THEN** the game shows the title screen and does not accept world movement input until a game is started or loaded

#### Scenario: Save unavailable outside playing

- **GIVEN** the game status is `policeEncounter`, `jailed`, or `court`
- **WHEN** the player views save actions
- **THEN** Save Game is disabled or unavailable and no save is written

### Requirement: Modal input ownership

When a dialogue, sale, inventory, supplier, save, charity, City Map, Skills, Channels, Bribe, police encounter, Jail, or Court modal is open, the game MUST block world movement/interaction and route input to the top modal. Closing a non-blocking modal MUST restore input unless the game is `jailed`, `court`, or paused. `Court` SHALL be non-dismissible, replaced by Jail on a jailed verdict and closed to the world on dismissal.

#### Scenario: Open a modal while moving

- **GIVEN** the player is moving or has movement keys held
- **WHEN** a modal screen opens
- **THEN** the player character stops receiving movement input while the modal is active

#### Scenario: Close the final modal

- **GIVEN** a non-blocking gameplay modal is open above the world
- **WHEN** the player closes it
- **THEN** world movement and interaction controls become active again unless the game is `jailed`, `court`, or paused

#### Scenario: Court modal owns input until verdict

- **GIVEN** the game status is `court`
- **WHEN** the Court screen is shown
- **THEN** world movement and interaction input are blocked, only Court screen actions and verdict resolution change status, and the modal cannot be dismissed manually

### Requirement: Input precedence and focus safety

The game SHALL route `Escape` to the top non-blocking modal or dialogue first and open Pause only when the modal stack is empty while `playing`. `Escape` MUST NOT dismiss a police encounter, Jail screen, or Court screen. Action keys MUST be edge-triggered with post-close suppression, handled keys MUST prevent browser defaults, and held keys MUST clear on blur, hidden visibility, and file-dialog open. No new global hotkey or precedence rule SHALL be added for court/trial.

#### Scenario: Escape closes the top modal before pausing

- **GIVEN** a dialogue or menu modal is open over the world
- **WHEN** the player presses Escape
- **THEN** the top modal closes and the pause menu does not open until Escape is pressed again with no modal open

#### Scenario: Escape does not dismiss police encounter or jail

- **GIVEN** a police encounter modal, Jail screen, or Court screen is active
- **WHEN** the player presses Escape
- **THEN** the active modal or screen remains active and the pause menu does not open

#### Scenario: Escape does not dismiss the Court screen

- **GIVEN** the game status is `court` with the Court screen open
- **WHEN** the player presses Escape
- **THEN** the Court screen remains active, no modal closes, and Pause does not open

#### Scenario: Confirm key does not re-trigger world interaction

- **GIVEN** a dialogue or modal is open near an interactable NPC
- **WHEN** the player closes it with Enter, E, or Space
- **THEN** world Interact does not immediately fire again from the same key press

#### Scenario: Focus loss clears held keys

- **GIVEN** the player is holding a movement key
- **WHEN** the window loses focus, the tab is hidden, or the file dialog opens
- **THEN** held keys are cleared and movement stops until a fresh key press

### Requirement: Block contextual shortcuts outside play

While the title screen, Jail screen, Court screen, police encounter, dialogue, or another modal is active, `P` and `I`/`Tab` MUST be ignored. `P` MUST open or close Pause only with an empty modal stack while `playing`, and `I`/`Tab` MUST toggle the inventory screen only while `playing` with no blocking modal.

#### Scenario: Pause and inventory shortcuts while playing

- **GIVEN** the player is playing with no blocking modal open
- **WHEN** the player presses `P` or `I`/`Tab`
- **THEN** `P` opens pause and `I` or `Tab` opens the inventory screen while preventing browser focus traversal for `Tab`

#### Scenario: Pause and inventory shortcuts ignored in blocking contexts

- **GIVEN** the title screen, Jail screen, Court screen, police encounter, dialogue, or another modal is active
- **WHEN** the player presses `P` or `I`/`Tab`
- **THEN** neither pause nor inventory opens and input remains owned by the active context

### Requirement: Jailed session blocks play

When the game enters `jailed`, the shell SHALL show a non-dismissible Jail screen blocking sales, movement, charity, dialogue, saving, and world actions until bail, serving time, trial resolution, load, or new game. `REQUEST_TRIAL` replaces Jail with the non-dismissible Court screen; dismissal closes it to the world, and a jailed verdict replaces it with Jail. Jail SHALL offer Request Trial (disabled with reason when used), Pay Bail, Serve Time, Load Game, and New Game.

#### Scenario: Jail screen is active

- **GIVEN** the player has been jailed
- **WHEN** the Jail screen is visible
- **THEN** the game does not accept street-sale, movement, charity, dialogue, or saving actions and offers Pay Bail, Serve Time, Request Trial, Load Game, and New Game

#### Scenario: Request trial and verdict transition screens

- **GIVEN** the Jail screen is open with a trial available
- **WHEN** the player requests a trial and plays to a dismissed or jailed verdict
- **THEN** the Court screen replaces the Jail screen with input blocked, then a dismissed verdict closes to the world and a jailed verdict returns to the Jail screen with Request Trial disabled

#### Scenario: Court screen blocks world actions and shortcuts

- **GIVEN** the game status is `court`
- **WHEN** the player presses Escape, P, I, or Tab or attempts a manual save
- **THEN** none of those actions escape or dismiss the Court screen, pause opens, inventory opens, or a save is written
