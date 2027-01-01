# Proposal

## Why

New games currently start with identical zeroed player stats and one shared player sprite, so runs feel visually and mechanically identical before play begins. A lightweight character-creation step lets the player pick simple characteristic stats and a distinct outfit/outlook, previews that look before confirming, gives the existing `PlayerState.stats` fields a small deterministic gameplay effect, and carries the chosen visual into the world and saves.

## What Changes

- Add content version `1.11.0` with four simple, content-defined character profiles using existing stats:
  - `all-rounder`: Charisma 1 / Streetwise 1 / Haggling 1 (neutral baseline)
  - `charmer`: Charisma 2 / Streetwise 1 / Haggling 1
  - `street-smart`: Charisma 1 / Streetwise 2 / Haggling 1
  - `haggler`: Charisma 1 / Streetwise 1 / Haggling 2
- Add five content-defined visual outfits/outlooks with unique IDs, names, descriptions, sprite keys, and validated pixel-art palettes/overlay styles generated into distinct 16×16 player sprites:
  - `street-urchin` (patched streetwear)
  - `candy-courier` (bright courier cap and satchel style)
  - `night-runner` (dark hooded evening look)
  - `sugar-broker` (gold-trimmed blazer)
  - `marble-socialite` (pale marble-inspired coat)
- Add a blocking Character Creation screen before every new game, opened from title `New Game` and Jail `New Game`. It shows profile options with stats/descriptions and outfit options with a live scaled visual preview, requires selecting both profile and outfit before enabling `Start Game` with a readable reason, preserves the title seed, and supports Cancel/Back/Escape returning to title/Jail unchanged with no session created.
- Initialize `PlayerState.stats` from the selected profile and add required `PlayerState.outfitId` from the selected outfit while leaving all other initial state unchanged. Direct/non-UI new-game calls default to `all-rounder` and the first outfit (`street-urchin`); unknown profile/outfit IDs reject before creating a session.
- Render the selected outfit's generated player texture in the Character Creation preview and in the district/interior world, and restore it on load/new game; outfits are visual-only and do not alter stats, rules, or RNG.
- Give profile stats deterministic street-sale effects: Charisma adds `floor(charisma / 2) * 0.02` to success chance before clamping; Streetwise subtracts `floor(streetwise / 2)` from sale heat added (minimum 1); Haggling adds `floor(haggling / 2)` to integer street-sale unit price. Passive sales and non-sale actions are unaffected.
- Bump save schema to `8` with content-aware `migrateV7ToV8` adding the default outfit ID to legacy schema `7` players while preserving all other state/metadata; chain legacy saves through `1→2→3→4→5→6→7→8`. Continue/Load restores stats/outfit and skips creation. Update docs/QA and add acceptance criterion AC30 (extended to cover outfit visuals).

## Capabilities

### New Capabilities

- `character-creation`: Content-validated simple characteristic profiles and outfit/outlook definitions, blocking new-game creation UI/flows with visual outfit preview from title and Jail, profile-driven initial stats, outfit selection/persistence, deterministic street-sale characteristic effects, and world outfit rendering.

### Modified Capabilities

- `game-shell`: New Game opens Character Creation for profile and outfit selection before starting a session; title and Jail flows handle confirm/cancel and input blocking; title/interior visuals use the selected outfit; Continue/Load bypass creation.
- `candy-sales`: Street-sale price and success-chance calculations include the selected characteristic bonuses; risk deductions apply through preview/outcome consistency.
- `save-management`: Current schema becomes `8` with `7→8` outfit backfill and content version `1.11.0`; chosen stats/outfit persist and old saves remain valid through the full chain.

## Impact

- **Content/core:** `CharacteristicProfileDefinition` and `CharacterOutfitDefinition` content, palettes/validation, registry accessors/defaults, and content version `1.11.0`; `PlayerState.outfitId` + schema `8`/content-aware `migrateV7ToV8`; `createInitialState`/`GameSession`/`GameStore` accept profile/outfit selection; economy/sale preview formulas include stat bonuses; existing loaded validation extended for outfit IDs while preserving stats validation.
- **UI/game:** new pure Character Creation selector and `CharacterCreationScreen` (`640×360`) with profile/outfit options and live scaled outfit preview, procedural outfit texture generation in `placeholder-textures.ts`/`BootScene`, title overlay handling in `MainMenuScene`, `characterCreation` modal kind/wiring over Jail in `UIScene`, world player texture selection in `WorldScene`, existing input precedence/modal context reused with no new global hotkey.
- **Tests/docs:** content/selector/screen-layout/audit/outfit-texture/economy/new-game/cancel/save-migration/load/E2E updates, architecture/README/NOTES/AGENTS/QA/browser-automation updates, AC30 extended for outfit visuals.
- **Acceptance criteria:** introduces AC30 for character creation, profiles, visual outfits, and characteristic effects.
- **Environment Impact:** No new npm packages, system libraries, external assets, services, ports, volumes, environment variables, or test tooling are required; procedural outfit sprites reuse existing pixel-art generation and `Dockerfile`/`docker-compose.yml` require no changes. Live browser QA and Docker-level verification remain host-side checks recorded as pending/skipped when unavailable in the agent container.
