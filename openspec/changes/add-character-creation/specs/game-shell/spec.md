# Spec Delta

## MODIFIED Requirements

### Requirement: Start a new game

The game SHALL present a title screen with New Game, Continue, and Load Game. Selecting New Game MUST open blocking Character Creation for profile and outfit selection before a session starts; Cancel returns to the title unchanged, and confirming both selections initializes the first district, player stats/outfit, inventory, money, heat, clock, flags, and status from content, closes title/creation, shows the outfit in the world, and uses `?seed=` when provided (with dev-only seed input).

#### Scenario: Start from title

- **GIVEN** the player opens the game and no game session is active
- **WHEN** the player selects New Game, selects a profile and outfit, and confirms Start Game
- **THEN** Character Creation and the title screen close, the first district appears with the player at its spawn point wearing the selected outfit, HUD shows starting money/heat/day-time/district, and player stats match the selected profile

#### Scenario: Apply a QA seed from the URL

- **GIVEN** the page was opened with `?seed=lucky`
- **WHEN** the player selects New Game, chooses a profile and outfit, and confirms Start Game
- **THEN** the new game uses seed `lucky`, stores the chosen profile stats and outfit, and its subsequent outcomes match deterministic content tests for that seed/profile with outfit choice visual-only

#### Scenario: Cancel New Game from title

- **GIVEN** the title screen is visible with no active session
- **WHEN** the player selects New Game and cancels Character Creation
- **THEN** Character Creation closes, the title screen remains active with its seed/focus restored, and no session is created or state/RNG/time changed

### Requirement: Modal input ownership

When any dialogue, menu/screen modal, or Character Creation is open, the game MUST block world movement/interaction and route input to the top modal. Closing a non-blocking modal MUST restore input unless the game is `jailed`, `court`, or paused. `Court` is non-dismissible, replaced by Jail on a jailed verdict and closed to the world on dismissal; Character Creation blocks input and cancels only to its title/Jail origin.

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

#### Scenario: Character Creation modal blocks input until confirm or cancel

- **GIVEN** Character Creation is open over the title screen or over Jail
- **WHEN** the player presses P, I, Tab, movement, or world-interaction keys
- **THEN** only Character Creation actions (profile/outfit selection, preview update, Start when both are selected, Cancel) respond, world/menu shortcuts are ignored, Escape/Cancel closes only Character Creation to its origin, and Confirm starts the new game only after both selections are made

### Requirement: Jailed session blocks play

While `jailed`, the shell SHALL show a non-dismissible Jail screen blocking sales, movement, charity, dialogue, saving, and world actions. New Game opens Character Creation (cancel returns to Jail; confirm starts a fresh game with selected profile/outfit). `REQUEST_TRIAL` replaces Jail with non-dismissible Court; dismissal returns to world and a jailed verdict returns to Jail. Jail offers Request Trial (disabled with reason when used), Pay Bail, Serve Time, Load Game, and New Game.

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

#### Scenario: New Game from Jail opens Character Creation

- **GIVEN** the Jail screen is open with an active jailed session
- **WHEN** the player selects New Game
- **THEN** blocking Character Creation opens over Jail; cancelling returns to the same Jail session unchanged, while selecting a profile and outfit and confirming Start Game starts a fresh game with those stats/outfit and clears Jail
