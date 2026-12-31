# CandyLand

## General idea about the game

CandyLand is a game about a pusher who is selling candy. The game has SNES aesthetics like RPGs from the 16-bit era (Chrono Trigger, Final Fantasy VI, EarthBound, etc.).

The game is set in a city with about two districts. Each district has its own characteristics and people. Gameplay aspects that cannot be shown visually are handled through UI menus, such as inventory, character stats, skill tree, city map, and similar screens.

There is no ending for now. You earn money by selling candy.

### Tone and naming

The tone is playful and slightly satirical 16-bit RPG: candy is treated like a valuable contraband, with whimsical product names (for example `Sour Strawberry`), quirky neighborhood characters, and fictional patrol/authority names. Keep names lighthearted and clearly fictional rather than gritty or tied to real-world substances or real police units. UI copy should feel like a 16-bit RPG menu with short, clear lines.

## Selling channels

Candy sales can happen in several ways:

- **Street:** active, immediate corner sales (shared by Downtown's Mara and Uptown's Jules; default unlocked `street` channel).
- **Internet:** unlock for `$80` (hire a hacker); passive/batch orders with digital risk (`price x0.9`, `risk x0.5`, `success +10%`, no upkeep/capacity).
- **Home:** unlock for `$120` (rent an apartment); passive/batch orders with safer selling (`price x1.0`, `risk x0.5`, `success +5%`), `$10/day` upkeep, and `+10` per-item capacity.
- **Car:** unlock for `$200` (buy a car); passive/batch orders with mobility/capacity (`price x1.1`, `risk x0.75`, `success +0%`), `$5/day` upkeep, and `+20` per-item capacity.

Passive channels are implemented through `UNLOCK_CHANNEL` and `RUN_PASSIVE_SALE` (20 minutes per order), with deterministic one-RNG-draw order previews, daily upkeep charged on day rollover while playing, channel locking when upkeep cannot be paid, and capacity bonuses used by restocking. The pause-menu `Channels` screen lists all four channels, unlocks requirements, and runs passive orders. Save schema version `3` migrates schema `2` saves by backfilling runtime entries for the new channels.

## Police, heat, and charity

There is a police force trying to stop you, so you have to be careful. Each risky interaction adds to a heat counter; once it reaches 100%, you are arrested. You can reduce the counter by being careful and avoiding risky situations, and by doing good things in the city such as donating to charity or helping people. You can also bribe a police officer to reduce the counter or to get away with something; bribing carries its own risk.

Decisions and deferrals for the vertical slice:

- **Heat** is global and bounded `0..100`. Any action that pushes it to 100 triggers a police encounter, including a rejected sale.
- **Bribing during an encounter** is the only bribe path in the slice. A successful bribe costs money and lowers heat below 100; a failed bribe keeps the money but leads to arrest. The player can always choose to accept arrest.
- **Proactive bribery** outside an encounter and **passive heat decay** ("being careful") are intentionally deferred to a later version.
- **Charity** scales heat reduction and reputation with donation amount using integer formulas, so small repeated donations cannot exploit it. Reputation is tracked (`0..100`) for future NPC trust/pricing effects but does not change prices in the slice.
- **Arrest** is terminal for the current run in the vertical slice (load a save or start a new game). A future version may replace this with jail/bail/confiscation.

## Inventory and key items

Inventory stores stackable candy and consumable item quantities. Unlockable assets such as a car, apartment lease, hacker retainer, or channel access are represented as channel unlocks/leases rather than tradeable candy stacks (internet/home/car are implemented as passive channels). For the MVP, `ItemDefinition.kind` is `'candy' | 'consumable'`; `'key'` is reserved for future non-channel story items (not car, apartment, or hacker unlocks) and is not part of MVP item definitions or inventory stacks.

## Progression and skills

- **XP and levels:** successful `SELL_CANDY` awards flat `xpPerSuccessfulSale` XP (default `20`, integer, no extra RNG draw, regardless of quantity); rejected and invalid sales award none. At level `L`, advancing to `L + 1` requires `xpPerLevel * L` XP (`100 * L` by default); `player.xp` stores current-level progress, carries remainder, handles multiple level-ups from one award, and grants `+1` skill point per level. Initial state is level `1`, XP `0`, skill points `0`, empty skills. Events: `XpGained`, `LevelUp` (once per level gained).
- **Skills:** shipped definitions are Smooth Talker (`smooth-talker`, `maxRank 5`, `saleSuccessBonusPerRank 0.03`) and Cold Reader (`cold-reader`, `maxRank 3`, `saleSuccessBonusPerRank 0.05`), content version `1.3.0`. `LEARN_SKILL` (`{ skillId }`) is playing-only, requires a known skill below `maxRank` and at least one skill point, spends one point, increments rank, advances the clock by `learnSkillTimeCostMinutes` (default `15`, day-rollover autosave), consumes no RNG, and emits `SkillLearned` + `ClockAdvanced`; invalid commands leave state/time/RNG unchanged. Learned ranks immediately contribute `rank * saleSuccessBonusPerRank` to sale previews/success chance.
- **Skills UI:** the pause menu has a `Skills` button opening a `skills` modal pushed over Pause; it shows level, XP/next-level progress, skill points, learn time, and rows with rank/max and current/next bonus. Learn stays open and shows inline errors on failure (preserved until selection changes), refreshes on success with the blocked-row reason when applicable and toast/audio feedback, and Escape/cancel returns to Pause; no new global hotkey. Pure selectors and screen-state helpers live in `src/ui/selectors/skill-selectors.ts`. No save schema bump is needed because progression fields already exist in `GameState`.

## Technology

- **Stack:** TypeScript 7.1 + Vite 8.4 + Vitest 5.1 + Phaser 4.3 (WebGL), with in-canvas Phaser UI for the first version at a `640×360` logical resolution (`320×180` world view) and a preloaded `.fnt`/`.png` bitmap font under `public/assets/fonts/`.
- **Architecture:** Framework-agnostic simulation core using commands, events, serializable state, action-based time, seeded `mulberry32` RNG, content validation, and versioned saves. Ports live in `src/core/ports/`. The content version is `1.3.0` (two districts, two skills, four channels); district travel is the deterministic `TRAVEL_TO_DISTRICT` domain command (30-minute default `travelTimeCostMinutes`, no RNG) emitting `DistrictTraveled`/`ClockAdvanced`, skill learning is the deterministic `LEARN_SKILL` domain command (15-minute default `learnSkillTimeCostMinutes`, no RNG) emitting `SkillLearned`/`ClockAdvanced`, and passive channels use `UNLOCK_CHANNEL` and `RUN_PASSIVE_SALE` (20-minute default `passiveSaleTimeCostMinutes`, one seeded RNG draw per order) with daily upkeep charged on day rollover while playing.
- **Presentation:** Phaser scenes/Tiled maps for the city (`downtown` 20×12 and `uptown` 24×14, preloaded via relative `assets/maps/<tilemapKey>.tmj` URLs); `WorldScene` rebuilds the active district map, collision, entities, interaction targets, and camera bounds after new game/load/travel and disposes stale objects/listeners. Reusable canvas theme/widgets (`Panel`, `Label`, `Button`, `ProgressBar`, `QuantitySelector`, `Modal`, `ListView`, `Toast`, plus canvas `TextInput`) power HUD, title, dialogue, inventory, sales, supplier, save/load, pause, **City Map**, **Skills**, police, charity, and arrest screens. The pause-menu City Map lists districts with current/visited indicators, disables the current district, and dispatches travel through `GameStore`/`GameSession`; Escape returns to Pause and failures stay open inline. The pause-menu Skills screen shows level/XP progress/skill points and skill rows with rank/bonus, dispatches `LEARN_SKILL`, shows inline errors and refreshes after success while staying open, and Escape returns to Pause. Modal input precedence, post-close suppression, and blur/file-dialog key clearing live in `src/game/input/` and `src/ui/ModalStack.ts`.
- **Persistence:** JSON save envelope behind a storage port (`CURRENT_SCHEMA_VERSION = 3`, `contentVersion` `1.3.0`); `LocalStorageSaveStorage` uses fixed `candyland:save:<slotId>` keys for three manual slots plus one autosave slot, with per-slot corrupt isolation and typed quota/unavailable errors; IndexedDB can be added later. Saves migrate on load/import through a content-aware `MigrationContext` (`migrateV1ToV2`, `migrateV2ToV3`) that backfills missing district/NPC/channel runtime entries (including the passive channels added in content `1.3.0`) while preserving progress/RNG/contentVersion; unknown entries are still rejected. Progression state (`level`, `xp`, `skillPoints`, `skills`) persists without a schema bump; loaded state validation rejects unknown skills, out-of-range ranks, and inventory above total possible channel capacity. JSON export uses an object-URL download, import uses a persistent hidden file input clicked synchronously from the trusted gesture, and active-session export works without storage.
- **Audio:** `AudioManager` constructs Web Audio only on the first trusted title-screen gesture, synthesizes confirm/cancel/error tones, supports pause-menu mute and hidden-tab suspension, and degrades silently when Web Audio is unavailable.
- **Browser target:** Static production build with no backend for the MVP and `base: './'` for subpath hosting. The in-game internet-sales channel is simulated logic, not real networking. Content validation failures show a readable DOM issue list before any session starts; WebGL-unavailable still shows the explicit fallback message.
- **WASM:** Not required initially. A Rust/WASM simulation core can be added later if profiling shows a real need.
- **Environment:** Node `>=22.20.0`; Docker/compose provide the reproducible dev environment with Vite/preview servers bound to `0.0.0.0` inside the container.
- **Architecture spec:** [docs/architecture.md](docs/architecture.md)
- **Architecture critique and resolution map:** [ARCHITECTURE_CRITICE.md](ARCHITECTURE_CRITICE.md)

## OpenSpec changes

The original `add-vertical-slice` plan was split into four sequential changes, followed by the `add-city-districts` and `add-progression-and-skills` expansions:

1. [`bootstrap-project`](openspec/changes/archive/2026-12-31-bootstrap-project/) — toolchain, `base: './'`, core boundary enforcement, Docker alignment (implemented, reviewed, and archived).
2. [`add-simulation-core`](openspec/changes/archive/2026-12-31-add-simulation-core/) — pure deterministic rules, clocks, RNG, content validation, inventory/sales/risk/save contracts (implemented, reviewed, and archived).
3. [`add-world-exploration`](openspec/changes/archive/2026-12-31-add-world-exploration/) — Tiled map contract, movement/collision/camera, interaction targets, transform sync (implemented, reviewed, and archived).
4. [`add-canvas-ui-and-saves`](openspec/changes/archive/2026-12-31-add-canvas-ui-and-saves/) — canvas UI, dialogue choices, all screens, browser saves, audio, QA (implemented, reviewed, and archived; host/manual browser QA pending per docs/qa/vertical-slice-checklist.md).
5. [`add-city-districts`](openspec/changes/archive/2026-12-31-add-city-districts/) — second district `uptown` (map/content/dialogue/supplier/charity), deterministic travel + 30-minute time cost, pause-menu City Map screen, multi-map world switching, save schema v2 with content-aware v1→v2 migration, tests/docs (implemented, reviewed, and archived; host/manual browser QA pending per docs/qa/vertical-slice-checklist.md).
6. [`add-progression-and-skills`](openspec/changes/archive/2026-12-31-add-progression-and-skills/) — sale XP/level-ups, skill points, `LEARN_SKILL` + 15-minute time cost, skill definitions/content validation, pause-menu Skills screen/selectors, tests/docs (implemented, reviewed, and archived; host/manual browser QA pending per docs/qa/vertical-slice-checklist.md).
7. [`add-passive-sales-channels`](openspec/changes/archive/2026-12-31-add-passive-sales-channels/) — passive internet/home/car channels, `UNLOCK_CHANNEL`, `RUN_PASSIVE_SALE`, daily upkeep/capacity bonuses, pause-menu Channels screen, schema v3 v2→v3 migration, tests/docs (implemented, reviewed, and archived; host/manual browser QA pending per docs/qa/vertical-slice-checklist.md).

Each change must pass `npx openspec validate <change-id> --strict` before implementation. The manual browser pass cannot run inside the agent container (no browser binary), and Docker-level verification is skipped because the `docker` CLI is unavailable; automated tests, typechecking, lint, boundary checks, production build, and OpenSpec validation are run locally, and live browser checks remain a host-side QA step.
