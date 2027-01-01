# Spec Delta

## Purpose

Define content-validated simple character profiles and visual outfit/outlook choices, a blocking new-game creation flow with live outfit preview, profile-driven stats, deterministic street-sale bonuses, world outfit rendering, and persistence across schema `8` saves.

## ADDED Requirements

### Requirement: Define and validate character profiles

The content dataset SHALL ship content version `1.11.0` with four profiles: `all-rounder` (1/1/1), `charmer` (2/1/1), `street-smart` (1/2/1), and `haggler` (1/1/2), each with a unique ID, name, description, and three integer stats in `0..100`. Validation MUST reject empty/duplicate IDs or stat spreads, empty names/descriptions, or invalid stats.

#### Scenario: Shipped character profiles validate

- **GIVEN** the shipped content dataset
- **WHEN** content validation runs
- **THEN** validation reports no issues at `contentVersion` `1.11.0`, the registry lists four profiles with the expected names, descriptions, and Charisma/Streetwise/Haggling stats, and `all-rounder` is the default profile

#### Scenario: Reject invalid character profile content

- **GIVEN** a dataset with no profiles, a duplicate/empty profile ID, duplicate stat spread, empty name/description, or non-integer/negative/out-of-range stat
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending `characterProfiles` field

### Requirement: Define and validate outfit/outlook visuals

The content dataset SHALL ship five outfits: `street-urchin`, `candy-courier`, `night-runner`, `sugar-broker`, and `marble-socialite`, each with a unique nonempty ID, name, description, sprite key, and distinct validated 16×16 pixel-art palette/overlay appearance tokens. Validation MUST reject duplicate/empty IDs, names, descriptions, sprite keys, or appearances, and invalid or missing palette/color fields.

#### Scenario: Shipped outfits validate

- **GIVEN** the shipped content dataset
- **WHEN** content validation runs
- **THEN** validation reports no issues at `contentVersion` `1.11.0`, the registry lists five outfits with unique names/descriptions/sprite keys and distinct valid appearance tokens, and `street-urchin` is the default outfit

#### Scenario: Reject invalid outfit content

- **GIVEN** a dataset with no outfits, duplicate/empty outfit ID/name/description/sprite key, duplicate appearance/palette, missing palette token, or invalid color token
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending `characterOutfits` field

### Requirement: Present character creation with profile and outfit selection

Every UI New Game action, from title or Jail, SHALL open a blocking `characterCreation` screen before a session starts. It MUST show all profiles and outfits with names, descriptions, stats, and a live scaled preview of the selected outfit sprite; require selecting both before enabling `Start Game` with a readable reason; preserve the title seed; and support Cancel/Back/Escape with no new hotkey or precedence rule.

#### Scenario: Title New Game opens character creation without starting a session

- **GIVEN** the title screen is visible with no active session
- **WHEN** the player selects New Game
- **THEN** the blocking Character Creation screen opens with all four profiles, all five outfits, descriptions, stats, and a preview area, while `Start Game` is disabled with a readable profile/outfit selection reason; no session, clock/RNG advancement, or event exists yet and the title seed remains preserved

#### Scenario: Selecting profile and outfit enables Start and updates preview

- **GIVEN** Character Creation is open
- **WHEN** the player selects each profile and outfit option
- **THEN** the selected profile's name/description/stats and selected outfit's name/description update, the preview renders that outfit's scaled 16×16 sprite, `Start Game` enables only when both selections are present, and confirming starts the game with the selected profile stats, outfit ID, and preserved seed

#### Scenario: Cancel returns to title or Jail unchanged

- **GIVEN** Character Creation is open from the title screen or from the Jail screen
- **WHEN** the player activates Cancel/Back or presses Escape
- **THEN** only Character Creation closes; title focus/seed is restored or the Jail screen returns with the original jailed state unchanged, no session/state/clock/RNG/event changes occur, and P/I/Tab are ignored while creation is open

### Requirement: Initialize new games from selected profile and outfit

Confirming a character SHALL initialize a new game by writing profile stats into `PlayerState.stats` and the selected outfit ID into `PlayerState.outfitId` while leaving initial money, heat, inventory, clock, district, flags, defaults, and status unchanged. Direct non-UI new-game calls without selections MUST use `all-rounder` and `street-urchin`; unknown profile/outfit IDs MUST reject before a session, RNG draw, or event.

#### Scenario: Each profile and outfit initializes its starting selection

- **GIVEN** a new game initialized with each profile and outfit combination and a fixed seed
- **WHEN** the initial state is created
- **THEN** `player.stats` matches the profile's Charisma/Streetwise/Haggling values, `player.outfitId` matches the selected outfit, all other initial fields match the `all-rounder`/`street-urchin` baseline, identical inputs yield identical state/events, and no extra RNG draw or time advancement occurs

#### Scenario: Default and unknown selection handling

- **GIVEN** a direct non-UI new-game call with no selections, another with an unknown profile ID, and another with an unknown outfit ID
- **WHEN** the new game is requested
- **THEN** the omitted-selection call uses `all-rounder` stats and `street-urchin` outfit with normal initial state, while unknown-profile/outfit calls reject without creating/replacing a session, consuming RNG/time, or emitting events

### Requirement: Apply simple characteristic bonuses to street sales

`PlayerState.stats` SHALL modify street-sale previews/outcomes deterministically: charisma adds `floor(charisma / 2) * 0.02` to success chance before clamping; streetwise subtracts `floor(streetwise / 2)` from added sale heat with a minimum of 1; haggling adds `floor(haggling / 2)` to integer unit price. Passive sales and non-sale actions MUST be unaffected, and outfit choice MUST NOT alter sale values.

#### Scenario: Charmer raises street-sale success chance

- **GIVEN** otherwise identical all-rounder and charmer states and a street-sale preview
- **WHEN** the preview/outcome is computed
- **THEN** the charmer success chance is `+0.02` before existing clamping, the seeded roll comparison uses the updated chance, exactly one RNG draw is consumed on a valid sale, and non-street actions/outfits are unchanged

#### Scenario: Street-smart reduces street-sale heat gain

- **GIVEN** otherwise identical all-rounder and street-smart states and a valid street sale
- **WHEN** success or rejection risk is computed
- **THEN** street-smart subtracts 1 from the computed heat added (minimum 1) for both outcomes, heat/events reflect the reduced value, and the single sale RNG draw is unchanged

#### Scenario: Haggler raises street-sale unit price

- **GIVEN** otherwise identical all-rounder and haggler states and a street sale
- **WHEN** the preview/outcome is computed
- **THEN** the haggler unit price is `+1` integer dollar, total proceeds and sale money/events use that price, passive-sale previews are unchanged, and the all-rounder baseline remains unchanged

### Requirement: Render selected outfit in creation preview and world

`CharacterCreationScreen` SHALL render a scaled preview of the selected outfit's generated 16×16 sprite, and `WorldScene` SHALL render the player using the outfit identified by `PlayerState.outfitId` in districts and building interiors. Outfit visuals MUST be deterministic and MUST NOT change stats, RNG, time, collision, or interaction rules.

#### Scenario: Creation preview updates with outfit selection

- **GIVEN** Character Creation is open
- **WHEN** the player selects each of the five outfits
- **THEN** the preview displays that outfit's scaled generated texture/sprite key using local assets, the outfit name/description update, no session/state/RNG/time changes occur, and confirming carries the selected outfit into the new game

#### Scenario: World renders chosen outfit across transitions and loads

- **GIVEN** a new game started with a selected outfit such as `night-runner`
- **WHEN** the world renders the player in a district, enters/exits a building, travels, or loads a saved game with another outfit
- **THEN** the player sprite uses the outfit texture for `PlayerState.outfitId` (falling back only if a texture is unavailable), the visual persists across scene rebuilds/interiors/travel, and outfit rendering consumes no RNG/time or changes stats/interaction rules

### Requirement: Persist profile stats and outfit through schema `8`

`PlayerState.stats` and `PlayerState.outfitId` SHALL persist through save schema `8`, and legacy schema `7` saves MUST migrate via content-aware `migrateV7ToV8` adding the default outfit ID (`street-urchin`) while preserving all other state. Continue/Load MUST restore stats/outfit and enter gameplay without reopening Character Creation; missing/unknown outfit IDs MUST reject validation.

#### Scenario: Save/load and Continue preserve profile stats and outfit

- **GIVEN** a new game started with the haggler profile and `night-runner` outfit and then saved/autosaved
- **WHEN** the player loads the slot, uses Continue, imports the save, or exits to title and starts a fresh New Game flow
- **THEN** loading/Continue/import restores the haggler stats and `night-runner` outfit, renders that outfit in the world, and enters gameplay without opening Character Creation, while a fresh New Game flow opens Character Creation again

#### Scenario: Legacy schema 7 saves migrate with the default outfit

- **GIVEN** a schema `7` save in playing/jailed/court status with stored stats and no `player.outfitId`
- **WHEN** it is loaded/imported under content `1.11.0`
- **THEN** `schemaVersion` becomes `8`, `player.outfitId` becomes `street-urchin`, stats/status/progress/RNG/contentVersion/envelope metadata are preserved, stored data is untouched until a new save, validation passes, and a malformed/missing/unknown outfit ID after migration is rejected readably
