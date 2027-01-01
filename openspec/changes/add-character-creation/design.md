# Design

## Context

See `proposal.md` for motivation. Planned after the NPC/living-city/interiors changes, the baseline is content `1.10.0` and schema `7`. `PlayerState.stats` already contains validated `charisma`, `streetwise`, and `haggling` integers (`0..100`) persisted in saves, while the world renders a single `player` texture generated procedurally by `createPlaceholderTextures` (16×16 pixel-art person using palette/overlay drawing helpers). New Game from title currently calls `store.newGame(seed)` immediately; Jail `New Game` calls `store.newGame(defaultSeed)` immediately. Title overlays (save/load) already handle focus restoration/modal input, and `UIScene` modal stacks can push dismissible modals over non-dismissible status screens.

## Goals / Non-Goals

**Goals:**
- Add four content-defined characteristic profiles and five visually distinct content-defined outfits using the existing procedural pixel-art sprite pipeline.
- Add a blocking Character Creation screen with profile/outfit selection, live scaled outfit preview, confirm/cancel behavior from title and Jail, and no new input precedence/hotkeys.
- Apply profile stats deterministically to street sales, render/persist chosen outfit in creation and world, and add schema `8` / `migrateV7ToV8` default-outfit backfill.

**Non-Goals:**
- Full character sheets, names/pronouns/portraits, external art assets, animation frames/directions beyond existing sprite flipping, wardrobe changes during gameplay, cosmetic unlocks/currency, respec/point-buy, or outfit gameplay bonuses.
- New skills/traits, new save fields beyond `PlayerState.outfitId`, new commands/events, or changes to passive-sale formulas/action costs.

## Decisions

### Character profiles and outfits (content `1.11.0`)

- Add `CharacteristicProfileDefinition { id, name, description, stats: PlayerStats }` and `characterProfiles`; ship four profiles: `all-rounder` 1/1/1, `charmer` 2/1/1, `street-smart` 1/2/1, `haggler` 1/1/2. Registry exposes list/get/default (first shipped, `all-rounder`). Validation requires nonempty profiles with unique nonempty IDs and stat spreads, nonempty names/descriptions, and integer stats `0..100`.
- Add `CharacterOutfitDefinition { id, name, description, spriteKey, appearance }` and `characterOutfits`; ship five outfits (`street-urchin`, `candy-courier`, `night-runner`, `sugar-broker`, `marble-socialite`) with unique nonempty IDs/names/descriptions/sprite keys and distinct validated appearance tokens—hex (`#rrggbb`) palette colors plus an allowed overlay/style token (`cap`, `strap`, `hood`, `lapels`, `coat`)—rendered as different 16×16 pixel-art looks by the existing procedural person renderer. Registry exposes list/get/default (`street-urchin`). Validation rejects empty/duplicate fields/spreads/styles, invalid colors, or duplicate visual appearances.
- Reuse existing `PlayerState.stats`; add required `PlayerState.outfitId: CharacterOutfitId` (new branded ID) as the only new state field. Profile ID itself is represented by its stat spread; outfit persists explicitly for reliable world rendering. Alternatives considered: storing both IDs (rejected: extra schema/validation surface; stats/outfitId already capture both choices), external sprite sheets (rejected: no asset/dependency churn; procedural pixel art matches current placeholder style).
- `contentVersion` becomes `1.11.0`.

### Initialization, characteristic effects, and persistence

- Extend new-game initialization with optional selection `{ profileId?, outfitId? }`: `createInitialState(seed, content, selection?)` resolves both profiles before constructing state, writes `player.stats` and `player.outfitId`, and leaves every other initial field unchanged. Omitted selections default to `all-rounder` and `street-urchin`; unknown IDs throw/reject before replacing/creating a session, resetting playtime, consuming RNG/time, or emitting events. `GameSession.newGame`/`GameStore.newGame` forward selection; UI always supplies both.
- Add pure characteristic bonuses shared by street-sale preview/resolution: `successChanceBonus = floor(charisma / 2) * 0.02`, `riskReduction = floor(streetwise / 2)`, `unitPriceBonus = floor(haggling / 2)`.
  - `unitPrice = max(1, round(basePrice * district.priceMultiplier * channel.priceMultiplier * npc.preferences.priceMultiplier) + unitPriceBonus)`; `totalProceeds = unitPrice * quantity`.
  - `successChance = clamp(base + npc trust + district demand + channel success + tag affinity + skill bonus + successChanceBonus - heat penalty - quantity penalty)`.
  - `successRiskAdded`/`rejectedRiskAdded = max(1, calculateRiskAdded(...) - riskReduction)`, reflected in events/heat.
  - `all-rounder` `1/1/1` yields zero bonuses because of the `floor(stat / 2)` thresholds, preserving default baseline tests/behavior. Passive sale previews/functions and non-sale actions are untouched; outfit selection is visual-only and never enters formulas/RNG.
- Bump `CURRENT_SCHEMA_VERSION` to `8`; add content-aware `migrateV7ToV8(envelope, { content })` registered after `migrateV6ToV7`. It clones envelope/state/player; for a player record missing `outfitId`, sets it to `content.getDefaultCharacterOutfit().id` (`street-urchin`); existing values/unknown entries are preserved for validation rejection, and all other state/status/progress/stats/RNG/contentVersion/envelope metadata remain unchanged. Legacy chains run `1→…→6→7→8`. Loaded-state validation requires `player.outfitId` to be a nonempty string matching active content; invalid/missing outfit after migration rejects readably. Stored data remains untouched until a new save; new saves emit schema `8` / content `1.11.0`.

### Character Creation UI, outfit preview, and visual rendering

- Add pure `selectCharacterCreationView(content, selectedProfileId?, selectedOutfitId?)` (exported via `@ui/index.ts`) returning profile views (name/description/stats), outfit views (id/name/description/spriteKey), selected IDs, `previewSpriteKey` for the selected outfit, `canStart`, and readable `startUnavailableReason` (missing profile, outfit, or both). `Start Game` enables only when both valid selections exist.
- Add Phaser `CharacterCreationScreen` within `640×360` using existing `Panel`/`Label`/`Button`/font/theme tokens. Layout uses two columns: four profile option buttons with selected stats/description on the left; five outfit option buttons plus a live preview panel on the right rendering the selected outfit's generated texture at `4×` scale (`64×64`) and its description; `Start Game` (disabled with reason until both chosen) and `Back`/`Cancel` at the bottom. Export `CHARACTER_CREATION_PANEL`/layout rects for bounds/no-overlap tests. Initial focus is the first profile option; keyboard/mouse selection updates profile/outfit state and preview; Escape/Cancel closes only creation.
- **Title flow:** `MainMenuScene` opens the Character Creation overlay (same overlay/focus/pointer pattern as `SaveLoadScreen`) when title New Game is selected instead of calling `store.newGame` immediately. It preserves the title seed (`?seed=`/dev input), uses the existing `modal` input context (P/I/Tab ignored), restores title focus/pointer/seed on cancel without creating a session/state/RNG/time/events, and on Start calls `startNewGame(seed, profileId, outfitId)` → `store.newGame(seed, selection)` → enter world. Cleanup destroys overlay on shutdown.
- **Jail flow:** `UIScene` adds `characterCreation` to `ModalKind` as a dismissible modal pushed over Jail with the default seed; Escape/Cancel/Back closes only creation to the same Jail state/focus, P/I/Tab/world input stay blocked, and `syncStatusScreens` preserves an open `characterCreation` top modal while status remains jailed. Confirm calls `store.newGame(defaultSeed, selection)` then `enterSessionWorld()` clearing modals and entering the new world. No new `InputContext`, precedence rule, or global hotkey.
- **Outfit textures and world rendering:** Extend `createPlaceholderTextures`/renderer to accept content outfit definitions (BootScene passes `content.listCharacterOutfits()`) and generate each `spriteKey` procedurally using `appearance` palette + overlay token. `CharacterCreationScreen` preview uses the corresponding generated texture. `WorldScene` picks `content.getCharacterOutfit(player.outfitId).spriteKey` when creating/refreshing the player sprite (fallback to legacy `player` texture only if texture unavailable); district travel/interior enter/exit/load/new game preserve/update the texture from state. No external URLs/assets or new dependencies; procedural textures are generated before any screen/preview appears.
- **Environment/boundaries:** No new npm/system packages, external assets, services, ports, volumes, environment variables, or test tooling; `Dockerfile`/`docker-compose.yml` require no changes. Docker-level verification remains skipped locally (`docker` CLI unavailable) and live visual browser QA is host-side when no Chromium binary is available. Core content/profile/outfit/initialization/economy/migration/validation stay DOM/Phaser-free; `CharacterCreationScreen` remains Phaser-only; pure selector exported from `@ui` index; `check:boundaries` verifies the boundary.

## Risks / Trade-offs

- [Schema `8`/new `outfitId` touches fixtures, assertions, and custom migration registries] → Add `migrateV7ToV8` with content-aware default, update all current schema/content assertions and custom registries, retain full `1→8` chain/migration tests and untouched stored data checks.
- [Character Creation changes every title/Jail New Game E2E flow] → Update the shared E2E `startNewGame` helper to select profile+outfit and confirm; add explicit tests for cancel, both-selection requirement, preview, and Jail flow.
- [Crowded `640×360` screen with 4 profiles + 5 outfits + preview] → Use two-column compact layout with exported layout rects/tests, verify no overlaps/bounds at 720p/1080p, keyboard focus traversal, and readable selected descriptions.
- [Stat bonuses unbalance or diverge between preview/outcome] → Apply shared pure formulas in `computeSalePreview`/sale resolution; test exact values/minimums/clamping, RNG draw counts, neutral `all-rounder`, outfit visual-only isolation, and unchanged passive sales.
- [Outfit texture missing or not updating across load/transition] → Generate all outfit textures at boot from content, use a pure helper to resolve outfit texture key, fallback only on absent texture, and test district/interior/travel/load sprite keys and asset integrity.
- [Cancel/focus/modal sync leaves stale overlay or resets session] → Both title/Jail flows create/reset sessions only on Start confirm; test cancel/Escape/back focus restoration, P/I/Tab blocking, Jail sync preservation, and scene shutdown cleanup.

## Migration Plan

1. Add profile/outfit content types, validation, registry accessors, procedural outfit texture definitions/renderer, and content version `1.11.0`.
2. Add `PlayerState.outfitId`, schema `8`/`migrateV7ToV8` and validation; extend new-game initialization/API and characteristic sale formulas with core/migration/economy tests.
3. Add Character Creation selector/screen with visual preview, title overlay and Jail modal flows, world outfit rendering, and UI/input/E2E tests.
4. Update docs/QA/AC30 and full verification before archive. Rollback before release is a revert; after release schema `8` saves require migration/backfill if read by schema `7` builds, so export/migrate or discard before downgrade (stored saves remain untouched).

## Open Questions

None.
