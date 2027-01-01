# game-shell Specification

## Purpose

Provide the top-level session flow, HUD, pause and modal navigation, input precedence, audio startup, and browser behavior needed to start, understand, pause, and resume CandyLand.

## Requirements
### Requirement: Start a new game

The game SHALL present a title screen with New Game, Continue, and Load Game. Starting a new game MUST initialize the first district, player, inventory, money, heat, clock, flags, stats, and status from content, MUST close the title screen, and MUST use a `?seed=` query value when provided (with a dev-only seed input also available during development).

#### Scenario: Start from title

- **GIVEN** the player opens the game and no game session is active
- **WHEN** the player selects New Game
- **THEN** the title screen closes, the first district appears with the player at its spawn point, and the HUD shows the starting money, heat/label, day/time, and district name

#### Scenario: Apply a QA seed from the URL

- **GIVEN** the page was opened with `?seed=lucky`
- **WHEN** the player selects New Game
- **THEN** the new game uses seed `lucky` and its subsequent outcomes match deterministic content tests for that seed

### Requirement: Continue and load from title

The title screen SHALL provide Continue and Load Game. Continue MUST load the most recent valid save selected by save management (highest `savedAt`, tie-broken `slot-1` > `slot-2` > `slot-3` > `autosave`); when no valid save exists, Continue MUST be disabled or show a readable empty state. Load Game MUST open the save/load screen.

#### Scenario: Continue with an existing save

- **GIVEN** at least one valid save slot exists across manual and autosave slots
- **WHEN** the player selects Continue
- **THEN** the most recent valid save loads and the game enters the corresponding district

#### Scenario: Continue with no saves

- **GIVEN** all slots are empty or corrupt
- **WHEN** the title screen is shown
- **THEN** Continue is disabled or shows a readable no-save message and no session starts

### Requirement: Display core status

The HUD SHALL display current money, heat numeric value with its text label, in-game day/time in 24-hour format, current district name, and interaction prompt. The HUD MUST update when those values change without requiring a page reload.

#### Scenario: Status changes during play

- **GIVEN** the player has started a new game
- **WHEN** a sale, restock, donation, bribe, or time advancement changes money, heat, or clock state
- **THEN** the HUD reflects the updated values without requiring a page reload

#### Scenario: Heat includes readable text label

- **GIVEN** the player's heat is 30
- **WHEN** the HUD renders heat
- **THEN** it shows the numeric value together with the text label `Watch`, not color alone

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

### Requirement: Audio startup and mute

Audio SHALL be created or resumed only after the first trusted user gesture on the title screen. The game MUST play synthesized feedback tones for confirm, cancel, and error events, MUST suspend audio while the tab is hidden, MUST offer a mute toggle in the pause menu, and MUST degrade silently when Web Audio is unavailable.

#### Scenario: No audio before a user gesture

- **GIVEN** the title screen has loaded and no user interaction has occurred
- **WHEN** the audio subsystem is inspected
- **THEN** no audio context is running and no sound is played

#### Scenario: Unlock audio on the title gesture

- **GIVEN** the title screen is visible
- **WHEN** the player clicks or presses a key to start or interact
- **THEN** audio unlocks and subsequent confirm/cancel/error feedback tones can play

#### Scenario: Mute toggle and hidden tab

- **GIVEN** audio is unlocked and playing tones
- **WHEN** the player enables mute or the tab becomes hidden
- **THEN** tones are silenced or suspended until unmuted or visible again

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

### Requirement: Show startup content validation error

If content or map validation fails at startup, the game MUST show a readable error screen listing the validation issues and MUST NOT start a playable session.

#### Scenario: Invalid content shows an error screen

- **GIVEN** a content definition or map marker is invalid
- **WHEN** the game starts
- **THEN** a readable error screen lists the issues and no district or session starts

### Requirement: Static browser deployment and WebGL fallback

The production build SHALL run from static files under a nested subpath without a backend API and with relative asset URLs. With WebGL available, the game MUST load and play; when WebGL is unavailable, the game MUST show a readable accessible DOM message instead of starting a broken renderer.

#### Scenario: Serve production build under a nested path

- **GIVEN** the production build has been created
- **WHEN** the `dist/` output is served under a path such as `/candyland/` and opened in a supported browser
- **THEN** the title screen and playable vertical slice load with no missing-asset errors and browser storage saves remain available

#### Scenario: WebGL unavailable

- **GIVEN** the browser does not provide WebGL support
- **WHEN** the game page loads
- **THEN** a readable DOM message explains that WebGL is required and no broken game canvas starts
