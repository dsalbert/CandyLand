# CandyLand Web Architecture Specification

- **Status:** Implemented vertical slice plus the `add-city-districts`, `add-browser-qa-automation`, `add-progression-and-skills`, `add-passive-sales-channels`, `add-heat-justice-mechanics`, `expand-city-maps`, `add-interactive-city-objects`, `add-enterable-buildings`, and `add-court-trial` expansions (all archived changes: `bootstrap-project`, `add-simulation-core`, `add-world-exploration`, `add-canvas-ui-and-saves`, `add-city-districts`, `add-browser-qa-automation`, `add-progression-and-skills`, `add-passive-sales-channels`, `add-heat-justice-mechanics`, `expand-city-maps`, `add-interactive-city-objects`, `add-enterable-buildings`, `add-court-trial`). Automated checks pass; host/manual browser QA remains pending per `docs/qa/vertical-slice-checklist.md`.
- **Date:** 2027-01-01
- **Content/save versions:** contentVersion `1.7.0` (two districts, two skills, four channels, eight interactive city objects, four enterable buildings/interiors, heat-decay/proactive-bribe/jail balance defaults, court/trial balance defaults and three trial approaches), save schema version `6` (schema 1 saves migrate through v1→v2→v3→v4→v5→v6, schema 2 through v2→v3→v4→v5→v6, schema 3 through v3→v4→v5→v6, schema 4 through v4→v5→v6, and schema 5 through v5→v6 on load/import, preserving legacy `arrested`→`jailed` conversion, optional interior state, and adding mandatory `jail.trialUsed`)
- **Product:** CandyLand — a single-player, SNES-style 2D city RPG / sales-and-risk simulation
- **Primary platform:** Modern desktop browsers
- **Spec-time tool baseline:** Node `>=22.20.0`, npm, TypeScript `7.1.x`, Vite `8.4`, Vitest `5.1`, Phaser `4.3` (WebGL), `typescript-eslint >= 8.78.0`

The version numbers above are the latest releases observed while writing this spec. The first implementation change (`bootstrap-project`) must resolve a mutually compatible set and commit the lockfile. `package.json` declares `"engines": { "node": ">=22.20.0" }` and a `.nvmrc` pins the Node floor.

---

## 1. Problem and intended outcome

CandyLand needs a browser-playable foundation for a game that combines:

- Tile-based city exploration across two districts
- NPC interaction and dialogue with choices that can open sales or restock flows
- Inventory, stats, skills, map, and other menu-driven systems
- Multiple candy-selling channels
- Money, inventory, progression, and unlock systems
- A risk/heat counter, police encounters, bribes, charity, and reputation
- Long-term save data for an open-ended game with no planned ending

The first implementation is a **small vertical slice**, not the complete game. It must prove that the chosen architecture supports the tile-based world, canvas menus, simulation rules, browser saves, and future content growth.

The intended outcome is a runnable browser game in which the player can explore two districts (starting with Downtown and traveling via the City Map to Uptown), enter selected shops and civic buildings to explore generated interior maps, talk to NPCs through choice-driven dialogue, inspect landmarks and rest on benches at interactive city objects, sell candy in person or through unlockable passive channels (Internet, Home, Car) from the pause-menu Channels screen, buy replacement stock from suppliers, earn money, increase heat, encounter the police, reduce heat through passive action-time decay, proactive bribery, an encounter bribe, or charity, book non-terminal jail with confiscation and resolve it through bail, serving time, or an optional one-shot court trial, earn XP and level up, learn skills from the pause-menu Skills screen, and save/load progress with schema v6 migrations.

---

## 2. Confirmed decisions and assumptions

### Confirmed decisions

1. **Language:** TypeScript.
2. **Build tool:** Vite with `base: './'` for static subpath hosting (itch.io, GitHub Pages, etc.).
3. **Game renderer/framework:** Phaser 4.3 using the WebGL renderer, with an explicit user-facing DOM fallback message when WebGL is unavailable.
4. **UI approach for the first version:** In-canvas Phaser UI, not React or Svelte.
5. **Simulation architecture:** A framework-agnostic, serializable TypeScript simulation core with ports in `src/core/ports/`.
6. **WASM/Rust:** Not used initially. A Rust/WASM core may be added later only if profiling proves the TypeScript simulation is a bottleneck.
7. **Map authoring:** Tiled JSON maps (`.tmj`) with embedded tilesets are the default because Phaser has mature Tiled support.
8. **Backend:** None for the MVP. The “internet sales” channel is simulated game logic, not real networking.
9. **Hosting:** Static browser build suitable for itch.io, GitHub Pages, Cloudflare Pages, Netlify, or a normal web server; assets use relative URLs.
10. **Package management:** npm for the initial project because pnpm is not installed in the current environment.
11. **Game clock:** Action-based simulation time (day + minute), not real-time ticking, so the vertical slice stays deterministic.
12. **Currency and bounded values:** Money is an integer number of whole dollars; heat is `0..100`; reputation is an integer `0..100`.
13. **Resolution:** Logical canvas `640×360` with a `2×` world camera (equivalent to a `320×180` pixel-art world view), integer-friendly at `1280×720` (`2×`) and `1920×1080` (`3×`).
14. **Typography:** Bitmap font (`.fnt` + `.png`) loaded before UI text creation; no web-font loading race.
15. **Save slots:** Three manual slots (`slot-1`, `slot-2`, `slot-3`) plus one dedicated `autosave` slot.
16. **Encounter saving:** Manual saves are blocked in `policeEncounter`, `jailed`, and `court`; autosave runs after any valid domain command increments `clock.day` and ends in `playing` (including a jail release that advances the day).
17. **Failed bribe cost:** A failed bribe does not deduct the bribe fee; the player is booked into non-terminal `jailed` (confiscation/heat reset still apply).
18. **Restock loop:** The vertical slice includes a supplier interaction point and `BUY_CANDY_STOCK`.
19. **Jail instead of terminal arrest:** A failed encounter bribe or `ACCEPT_ARREST` books `jailed` with deterministic bail/sentence terms, money/candy confiscation, and heat reset; `PAY_BAIL`, `SERVE_JAIL_TIME`, and a one-shot optional court trial recover to `playing` (or back to jail with verdict terms), and Load Game/New Game remain available from the non-dismissible Jail screen.
20. **Audio:** Minimal audio is in scope: gesture-gated Web Audio unlock, synthesized feedback tones, and a mute toggle.
21. **Passive heat decay and proactive bribery:** Heat decays deterministically on action-based clock time while playing (`heatDecayMinutesPerPoint` default `60`, no RNG, no extra time), and proactive `BRIBE_POLICE` is available from the pause-menu Bribe screen outside encounters (`$30`, `0.6` success, `-25` heat, `+20` on failure, 5 minutes); no real-time ticker or new global hotkey is added.
22. **Interactive city objects:** Benches, fountains, and clocks are content-defined city objects placed with `object` Tiled markers and inspected/rested through a `cityObject` modal opened from the world interaction prompt. `rest` objects show a `restTimeCostMinutes` (`60`) clock preview and dispatch the existing `REST_OR_ADVANCE_TIME` command; `inspect` objects are UI-only; no new core command/event, save schema, RNG draw, or global hotkey is added.
23. **Enterable buildings:** Four selected buildings use content-defined `BuildingDefinition` interiors and `building` Tiled markers on walkable exterior tiles. Playing-only deterministic `ENTER_BUILDING`/`EXIT_BUILDING` commands set/clear `player.interiorId` (kept separate from exterior `districtId`), emit `BuildingEntered`/`BuildingExited`, and consume no time/RNG/money. `WorldScene` swaps district and interior maps/collision/exit targets; HUD shows the building name; save schema v5 persists interior location; travel clears interior state.
24. **Optional one-shot court trial:** A jailed player with `trialUsed === false` may dispatch `REQUEST_TRIAL` to enter the non-dismissible `court` status and present one known unused content-defined approach per round for three rounds. Each valid `PRESENT_ARGUMENT` consumes one seeded reputation-scaled roll and `argumentTimeCostMinutes`; final persuasion resolves to `dismissed`, `reduced` bail, `upheld` terms, or `contempt` (extra day and increased bail). Jailed verdicts set `trialUsed: true`; save schema v6 stores `trial`/`trialUsed`; the Court screen and Jail Request Trial action add no global hotkey.

### Working assumptions

- The first slice targets keyboard + mouse on desktop browsers.
- The game uses smooth eight-direction movement with four-direction facing for interaction. Diagonal velocity is normalized, and facing prioritizes the horizontal axis on ties.
- The vertical slice shipped with one district; the `add-city-districts` expansion now ships two playable districts (`downtown` and `uptown`) with their own Tiled maps, NPCs, candy, suppliers, charities, modifiers, and deterministic district travel through the pause-menu City Map.
- `downtown` contains Mara, Sour Strawberry, `candy-wholesaler`, and `city-charity`; `uptown` contains Jules, Salted Caramel, `uptown-supplier`, and `uptown-charity` with higher price/risk modifiers and a demand bonus. Both districts reuse the `street` channel.
- Progression is a first slice of the planned skill system: successful sales award XP, levels grant skill points, and two sale-success skills (`smooth-talker`, `cold-reader`) can be learned from the pause menu. Full branching skill trees and non-sale skill effects remain future work.
- Passive channels are implemented as explicit player actions: `internet`, `home`, and `car` are unlocked with money, run deterministic batch orders (`RUN_PASSIVE_SALE`), charge daily upkeep on day rollover, and grant capacity bonuses; real networking and passive real-time income remain out of scope.
- Global heat is used first. District-specific heat can be added after the core model is proven.
- Save data is JSON-serializable and versioned from the first save format.
- `localStorage` is sufficient for the first browser save adapter because MVP save data is small. An IndexedDB adapter can be added behind the same storage port later.
- Passive heat decay, proactive bribery outside an encounter, and jail/bail/confiscation are implemented in `add-heat-justice-mechanics`; the optional one-shot court/trial mini-game is implemented in `add-court-trial`. Real-time heat ticks, prison-cell interactions, lawyer skills, dynamic bail negotiation, repeat trials or multi-trial gameplay, and reputation-based bail formulas remain future work.
- Interactive city objects (`inspect`/`rest`) are implemented in `add-interactive-city-objects`; enterable buildings with generated interiors are implemented in `add-enterable-buildings`; interior NPCs/suppliers/shops, object inventory/loot, mini-games beyond the court trial, and object/building-driven RNG outcomes remain future work.

---

## 3. Scope

### In scope for the first vertical slice

- Vite + TypeScript + Phaser project structure with `base: './'`, npm scripts, and pinned toolchain
- Pure simulation core with typed state, commands, events, ports, and tests
- Deterministic seeded RNG (`mulberry32` + deterministic string hashing) with isolated draws
- Action-based game clock with day rollover
- Typed/content-validated definitions for districts, NPCs, candy/items, suppliers, channels, charity, skills, dialogue trees with choices/actions, and balance configuration
- Two Tiled district maps (`downtown.tmj` and `uptown.tmj`) with collision, spawn points, NPC, charity, supplier, and interactive object markers
- Eight content-defined city objects (benches, fountains, clocks) with `inspect`/`rest` modal interactions reusing `REST_OR_ADVANCE_TIME`
- Four enterable buildings (two per district) with `building` markers, generated interior maps, deterministic `ENTER_BUILDING`/`EXIT_BUILDING` transitions, persisted `player.interiorId`, and interior HUD name
- Player movement, normalized diagonal speed, facing rules, collision, camera, and interaction prompts
- Pause-menu City Map screen and deterministic `TRAVEL_TO_DISTRICT` travel with configured time cost
- Sale XP/level-ups, skill points, shipped skill definitions, deterministic `LEARN_SKILL`, and the pause-menu Skills screen
- Passive internet/home/car channels, deterministic `UNLOCK_CHANNEL`/`RUN_PASSIVE_SALE`, daily upkeep, capacity bonuses, and the pause-menu Channels screen
- Deterministic passive heat decay (`HeatDecayed`) on action-based clock time, proactive `BRIBE_POLICE` (`ProactiveBribeAccepted`/`ProactiveBribeRejected`) from the pause-menu Bribe screen, and non-terminal jail booking/confiscation (`JailBooked`), `PAY_BAIL` (`BailPaid`), and `SERVE_JAIL_TIME` (`JailTimeServed`) with the non-dismissible Jail screen
- Optional one-shot court trial (`REQUEST_TRIAL`/`PRESENT_ARGUMENT`, `TrialRequested`/`TrialArgumentPresented`/`TrialVerdictReached`) from Jail with seeded reputation-scaled arguments, verdicts, and the non-dismissible Court screen
- Content-aware save schema migrations (v1 → v2 → v3 → v4 → v5 → v6) for expanded districts/NPCs/channels/heat-justice/court defaults and optional interior/trial state, including legacy `arrested` → `jailed` conversion
- Dialogue panel with choice nodes and action hooks; a `Sell candy` choice transitions directly to the sale screen
- HUD with money, heat value + text label, day/time, district name, and interaction prompt
- Inventory panel
- Street-sale flow with quantity selection, integer price/success/risk preview, and all-or-nothing outcomes
- Supplier restock flow (`BUY_CANDY_STOCK`) with money/stock validation
- Heat changes from sales and all other risk sources, plus deterministic passive decay
- Police encounter when heat reaches the threshold
- Encounter bribe action (`OFFER_BRIBE`), explicit surrender action (`ACCEPT_ARREST`) booking jail, proactive bribe (`BRIBE_POLICE`), jail bail (`PAY_BAIL`), and serve time (`SERVE_JAIL_TIME`)
- Charity donation with an amount-scaled, integer-safe formula and bounded reputation
- Nine-button pause menu with save, load, mute, return-to-title, and City Map/Skills/Channels/Bribe submenus
- Three manual save slots plus one autosave slot through a storage port
- JSON save export/import with explicit target slot handling
- Deterministic QA seed mechanism (`?seed=<value>` and a dev-only control)
- Minimal gesture-unlocked audio manager
- Startup content validation with a readable error screen
- Unit, content-validation, boundary, and integration tests
- Production build with WebGL requirement, manual browser verification, and a QA checklist

### Out of scope for the first slice

- A third or larger full city content set beyond the two-district `downtown`/`uptown` slice
- Real-time or automated income, channel upgrades, and district-specific channel availability beyond the shipped passive channels
- Full branching skill tree/prerequisites and non-sale skill effects beyond the shipped sale-success bonus (basic level/XP/skill points and learning are implemented; the pause-menu City Map screen is implemented as a menu list rather than an overworld city map)
- NPC schedules, pathfinding, and large crowds
- Police patrol simulation and investigations
- Real-time heat ticking, repeat court trials or multi-trial gameplay, prison-cell interactions, lawyer skills, dynamic bail negotiation, and reputation-based bail formulas (deterministic passive decay, proactive bribery, jail/bail/confiscation, and an optional one-shot court trial are implemented in `add-heat-justice-mechanics`/`add-court-trial`)
- Quests, branching story content beyond the sale dialogue, and endings
- Mobile touch controls and responsive phone layout
- React/Svelte/DOM menus (apart from minimal DOM fallbacks for WebGL/content errors and the hidden file input required for import)
- Rust/WASM simulation modules
- User accounts, cloud saves, leaderboards, analytics, and multiplayer
- Full screen-reader support for canvas-rendered UI
- Interior NPCs/shops/suppliers, object/building inventory or loot, and mini-games beyond entering/exiting, `inspect`/`rest`, and the court trial

The architecture must not prevent these features, but they should not delay the vertical slice.

---

## 4. Architecture overview

The game is divided into four main layers:

```text
┌──────────────────────────────────────────────┐
│ Phaser presentation layer                    │
│ scenes, sprites, tilemaps, camera, audio     │
│ canvas UI widgets, HUD, menus, dialogue      │
└───────────────┬──────────────────────────────┘
                │ commands / view-model subscriptions
┌───────────────▼──────────────────────────────┐
│ Game facade and bridge                       │
│ GameStore, GameSession, command dispatch,    │
│ selectors, Phaser event forwarding           │
└───────────────┬──────────────────────────────┘
                │ pure state transitions
┌───────────────▼──────────────────────────────┐
│ Framework-agnostic simulation core           │
│ state, commands, events, systems, content,   │
│ RNG, clock, save manager, validation         │
│ ports/ (SaveStorage, Clock, IdGenerator)     │
└───────────────┬──────────────────────────────┘
                │ ports
┌───────────────▼──────────────────────────────┐
│ Platform adapters                            │
│ localStorage/in-memory save storage,         │
│ browser clock/IDs, file read/download        │
└──────────────────────────────────────────────┘
```

### Core rule

The simulation core (`src/core/**`) must not import:

- `phaser`
- `window`, `document`, `localStorage`, `indexedDB`, `navigator`, `crypto`, or other browser APIs
- `Date`, `Math.random`, or other non-deterministic runtime sources
- `@content/*` (core receives content through `ContentRegistry`)
- `@game/*`, `@ui/*`, or `@platform/*`
- Canvas or audio APIs

Port interfaces used by core live in `src/core/ports/`; implementations live in `src/platform/` and are injected by the composition root (`src/main.ts`). Browser and Phaser concerns stay in `game/`, `ui/`, and `platform/`.

Boundary enforcement is compile-time and lint-time:

- `tsconfig.core.json` compiles `src/core/**/*` with `"lib": ["ES2023"]` and no `"DOM"` library.
- ESLint applies `no-restricted-imports` (`phaser`, `@content/*`, `@game/*`, `@ui/*`, `@platform/*`) and `no-restricted-globals` (`window`, `document`, `localStorage`, `indexedDB`, `navigator`, `crypto`, `Date`) plus `no-restricted-properties` (`Math.random`) to `src/core/**/*`.
- `npm run check:boundaries` runs the core TS compile, lint rules, and fixture self-tests proving an import/global violation fails.

### Data flow

```text
Keyboard/mouse or canvas menu
              ↓
Phaser scene / UI component
              ↓
GameStore.dispatch(command)  or  GameSession operation
              ↓
Core transition(state, command, { content })
              ↓
New state + domain events
              ↓
Store updates subscribers (selector equality)
              ↓
Selectors produce view models
              ↓
Phaser world and canvas UI re-render
```

Pure domain commands are the only way to change persistent game rules during play. Phaser owns transient frame data such as sprite position before sync, tween progress, and animation state, but persistent progression data belongs in core state. Session operations (`newGame`, `save`, `load`, `deleteSave`, `importSave`, `exportSave`) are coordinated by `GameSession`/`GameStore` with `SaveManager`, because they touch storage and must not run inside a pure transition.

---

## 5. Proposed project structure

A single Vite package with strong internal boundaries is preferred over an early multi-package monorepo. The core can be extracted into a workspace package later if a second client or Rust/WASM integration requires it.

```text
candyland/
  docs/
    architecture.md
    qa/
      vertical-slice-checklist.md
  openspec/
    config.yaml
    specs/
    changes/
  public/
    assets/
      maps/
        downtown.tmj
        uptown.tmj
      tilesets/
      sprites/
      audio/
      fonts/
  src/
    main.ts
    config/
      game-config.ts
      balance-config.ts
    core/
      ports/
        SaveStorage.ts
        Clock.ts
        IdGenerator.ts
      types/
        ids.ts
        common.ts
      state/
        GameState.ts
        SaveEnvelope.ts
        initial-state.ts
        migrations/
      commands/
        Command.ts
        command-catalog.ts
      events/
        GameEvent.ts
        event-catalog.ts
      engine/
        transition.ts
        GameEngine.ts
        CommandResult.ts
        validate-loaded-state.ts
      systems/
        inventory-system.ts
        economy-system.ts
        sales-system.ts
        restock-system.ts
        risk-system.ts
        police-system.ts
        justice-system.ts
        charity-system.ts
        reputation-system.ts
        progression-system.ts
        time-system.ts
        travel-system.ts
        building-system.ts
        npc-system.ts
        channel-system.ts
      content/
        ContentRegistry.ts
        content-schemas.ts
        validate-content.ts
        content-errors.ts
      rng/
        Rng.ts
        seeded-rng.ts
      save/
        SaveManager.ts
        SaveSlotMetadata.ts
        migrations/
          migration-registry.ts          # includes content-aware 1 -> 2, 2 -> 3, 3 -> 4, 4 -> 5 migrations
        serialization.ts
    content/
      content-version.ts
      districts/
        downtown.ts
      npcs/
      candies/
      channels/
      interactions/
      dialogue/
      skills/
      build-content-registry.ts
      district-maps.ts                   # generated district contracts
      building-maps.ts                   # generated interior map contracts
    game/
      CandyLandGame.ts
      GameStore.ts
      GameSession.ts
      PhaserEventBridge.ts
      scenes/
        BootScene.ts
        PreloadScene.ts
        MainMenuScene.ts
        WorldScene.ts
        UIScene.ts
      world/
        MapLoader.ts                     # relative district/interior-map URL helpers + preload
        district-world.ts                # pure district map/markers/targets builder
        interior-world.ts                # pure interior map/collision/exit-target builder
        tileset-contract.ts
        placeholder-textures.ts
        PlayerController.ts
        NpcController.ts
        InteractionController.ts
        CollisionLayers.ts
      input/
        InputMap.ts
        InputPrecedence.ts
      audio/
        AudioManager.ts
    ui/
      theme/
        colors.ts
        typography.ts
        layout.ts
      widgets/
        Panel.ts
        Button.ts
        Label.ts
        ProgressBar.ts
        QuantitySelector.ts
        Modal.ts
        ListView.ts
        Toast.ts
      screens/
        MainMenuScreen.ts
        HudScreen.ts
        DialogueScreen.ts
        SaleScreen.ts
        SupplierScreen.ts
        InventoryScreen.ts
        PauseMenuScreen.ts
        CityMapScreen.ts
        SkillsScreen.ts
        SaveLoadScreen.ts
        PoliceEncounterScreen.ts
        BribeScreen.ts
        JailScreen.ts
        CityObjectScreen.ts
        CharityScreen.ts
      selectors/
        city-map-selectors.ts
        city-object-selectors.ts
        skill-selectors.ts
        justice-selectors.ts
        inventory-selectors.ts
        risk-selectors.ts
        dialogue-selectors.ts
        sale-selectors.ts
        clock-selectors.ts
        save-selectors.ts
    platform/
      storage/
        LocalStorageSaveStorage.ts
        InMemorySaveStorage.ts
      browser/
        download-file.ts
        read-file.ts
        visibility.ts
        webgl.ts
        browser-clock.ts
        id-generator.ts
  tests/
    core/
    content/
    integration/
    selectors/
    fixtures/
      boundary-violations/
    helpers/
  index.html
  vite.config.ts
  vitest.config.ts
  tsconfig.json
  tsconfig.core.json
  eslint.config.js
  .nvmrc
```

Path aliases should make boundaries explicit:

- `@core/*`
- `@content/*`
- `@game/*`
- `@ui/*`
- `@platform/*`

**Implementation notes (as built):** `src/content/build-content-registry.ts` creates the content registry lazily (no module-eval registry instance); `src/game/startup.ts` wraps `createGameContext` in a catch boundary that returns the readable content-validation description rendered by `src/main.ts` before any Phaser game/session is created. `src/game/scenes/` contains `BootScene`, `PreloadScene`, `MainMenuScene`, `WorldScene`, and `UIScene`. `PreloadScene` queues every configured district map via `queueDistrictMaps` and every building interior map via `queueInteriorMaps` using `getTilemapUrl`/`getDistrictMapUrl` (relative `assets/maps/<tilemapKey>.tmj`), and `WorldScene` rebuilds the active district map/collision/entities/targets/camera or the active interior map/collision/exit-target/camera when the player district or `interiorId` changes after new game, load, travel, enter, or exit. `src/game/world/interior-world.ts` provides pure `buildInteriorWorld`; `src/core/systems/building-system.ts` implements deterministic `ENTER_BUILDING`/`EXIT_BUILDING`, and HUD `selectHudStatus` shows the building name while inside. `src/ui/screens/CityMapScreen.ts` is opened from `PauseMenuScreen` and uses the pause-modal stack; `src/ui/screens/SkillsScreen.ts` uses pure `src/ui/selectors/skill-selectors.ts` selection/message helpers and the shared pause button layout helper; `src/ui/screens/BribeScreen.ts` uses `src/ui/selectors/justice-selectors.ts` (`selectProactiveBribeView`) and dispatches `BRIBE_POLICE` as a `bribe` modal over Pause; `src/ui/screens/JailScreen.ts` replaces `ArrestScreen.ts`, uses `selectJailView`, is the non-dismissible `jail` modal, and dispatches `PAY_BAIL`/`SERVE_JAIL_TIME`/`REQUEST_TRIAL` or opens Load Game/New Game. `src/ui/screens/CourtScreen.ts` uses `selectCourtView` and is the non-dismissible `court` modal dispatching `PRESENT_ARGUMENT`, closing to the world on dismissal and being replaced by Jail on a jailed verdict. `src/ui/screens/CityObjectScreen.ts` uses pure `src/ui/selectors/city-object-selectors.ts` (`selectCityObjectView`) and is the `cityObject` modal opened by `UIScene` for `object` world targets; inspect objects offer Close only, while rest objects preview `restTimeCostMinutes` and dispatch `REST_OR_ADVANCE_TIME`, closing on success and staying open with an inline error on failure. `PauseMenuScreen` uses `getPauseMenuButtonRect` from `src/ui/theme/layout.ts` for nine buttons (`PAUSE_MENU_BUTTON_COUNT = 9`); `src/core/systems/justice-system.ts` holds passive-decay/proactive-bribe/jail rules; `src/core/systems/court-system.ts` holds deterministic trial request/argument/verdict rules and `computeArgumentSuccessChance`; `src/core/systems/building-system.ts` holds deterministic enter/exit building rules; `src/core/save/migrations/migration-registry.ts` exports `MigrationContext`, `migrateV1ToV2`, `migrateV2ToV3`, `migrateV3ToV4`, `migrateV4ToV5`, `migrateV5ToV6`, and the default registry with content-aware `1 -> 2`, `2 -> 3`, `3 -> 4`, `4 -> 5`, and `5 -> 6` migrations. `src/game/input/` contains `InputMap` and `InputPrecedence`/`PostCloseSuppressor`; `src/game/audio/AudioManager.ts` owns gesture-unlocked synthesized audio; `src/game/WorldInputState.ts` shares modal input blocking with the world. `src/ui/` is split into pure modules safe to import in Node tests (theme tokens, controls, `ModalStack`, `DialogueController`, `ToastQueue`, selectors including `justice-selectors`, text helpers, exported from `src/ui/index.ts`) and Phaser-dependent widgets/screens imported directly by the scene layer (`src/ui/widgets/`, `src/ui/screens/`); widgets include the documented set plus a canvas `TextInput` for charity amount entry and the DEV-only seed field. `src/platform/storage/LocalStorageSaveStorage.ts` uses fixed `candyland:save:<slotId>` keys, and `src/platform/browser/` provides clock, ID generator, visibility, file-picker, JSON download, WebGL check, and startup error helpers. No new dependencies, services, ports, volumes, or environment variables were introduced for `add-court-trial` (or the prior expansions), so `Dockerfile` and `docker-compose.yml` remain unchanged for this change.

---

## 6. State and content model

### 6.1 Save envelope

Every save uses an envelope so the game can detect format versions and migrate old data. `schemaVersion` lives **only** on the envelope (never on `GameState`).

```ts
type SaveSlotId = 'slot-1' | 'slot-2' | 'slot-3' | 'autosave';

interface SaveEnvelope {
  format: 'candyland-save';
  schemaVersion: number;
  contentVersion: string;
  saveId: string;
  slotId: SaveSlotId;
  savedAt: string; // ISO-8601 UTC timestamp from the injected Clock port
  playtimeMs: number;
  state: GameState;
}
```

- `contentVersion` identifies the static content dataset (for detecting renamed/deleted content IDs). The current shipped content version is `1.7.0` (two districts, two skills, four channels, eight interactive city objects, four enterable buildings/interiors, heat-decay/proactive-bribe/jail balance defaults, court/trial balance defaults, and three trial approaches); the current save schema version is `6`. Loading validates every referenced content ID against the active `ContentRegistry`; incompatible content is rejected with a readable error instead of silently corrupting state. Schema version `6` requires `status` in `playing`/`policeEncounter`/`jailed`/`court` with `jail` present iff `jailed` (including boolean `trialUsed` and integer-safe `releaseDay >= clock.day`/nonnegative integer `bailAmount`), `trial` present iff `court` (round `1..rounds`, nonnegative integer persuasion, unique known `usedApproachIds` of length `round - 1`, release day `>= 1`, nonnegative bail), and `player.interiorId` (when present) to reference a known building whose `districtId` matches `player.districtId`. Schema version `1`/`2`/`3`/`4`/`5` saves migrate through `1 -> 2 -> 3 -> 4 -> 5 -> 6` (v2 through `2 -> 3 -> 4 -> 5 -> 6`, v3 through `3 -> 4 -> 5 -> 6`, v4 through `4 -> 5 -> 6`, v5 through `5 -> 6`) using the active content registry (`MigrationContext`) to backfill missing district/NPC/channel runtime entries, convert legacy v3 `arrested` states into booked `jailed` states with deterministic terms/confiscation/heat reset, preserve v4 exterior state unchanged without adding `interiorId`, and add `trialUsed: false` only to jailed v5 states while preserving existing state/RNG/progress/contentVersion/envelope metadata. Progression fields (`player.level`, `xp`, `skillPoints`, `skills`), `jail`, `trial`, and optional `player.interiorId` persist; validation rejects unknown skill IDs, ranks outside `0..maxRank`, inventory quantities above total possible channel capacity, malformed jail/trial states, unknown/wrong-district interiors, or unknown statuses.
- `saveId` identifies the save content. It is preserved when importing into another slot.
- On import, the **target slot always wins**: `envelope.slotId` is rewritten to the selected target manual slot before the envelope is written. The exported file's original `slotId` is informational.
- `playtimeMs` is accumulated by `GameSession` while a session is active and the tab is visible (not while paused on the title, `jailed`, `court`, or hidden). It is carried across loads through the envelope and is not part of `GameState`.
- `savedAt` comes from `Clock.nowIso()` and is metadata; it is not used in deterministic simulation.

### 6.2 Core game state

```ts
type GameStatus = 'playing' | 'policeEncounter' | 'jailed' | 'court';
type Facing = 'up' | 'down' | 'left' | 'right';

/** Serializable PRNG state for mulberry32 (unsigned 32-bit integer). */
interface RngState {
  s: number;
}

interface GameClock {
  day: number;     // >= 1
  minutes: number; // 0..1439, 24-hour clock
}

interface PlayerStats {
  charisma: number;  // 0..100
  streetwise: number; // 0..100
  haggling: number;  // 0..100
}

interface PlayerState {
  districtId: DistrictId;
  /** Present iff inside an enterable building; districtId remains the exterior district. */
  interiorId?: BuildingId;
  /** World pixels in map coordinates; anchor is bottom-center (feet). */
  x: number;
  y: number;
  facing: Facing;
  level: number;
  xp: number;
  skillPoints: number;
  stats: PlayerStats;
  skills: Partial<Record<SkillId, number>>;
}

interface DistrictRuntimeState {
  visited: boolean;
}

interface NpcRuntimeState {
  relationship: number; // 0..100
  interactions: number;
}

interface ChannelRuntimeState {
  unlocked: boolean;
  salesCompleted: number;
}

interface PoliceState {
  encounterId?: string; // present iff status === 'policeEncounter'
  nextEncounterSeq: number;
}

interface JailRuntimeState {
  releaseDay: number; // integer >= clock.day at booking; release at this day
  bailAmount: number; // nonnegative integer stored at booking (defaults to jail.bailCost)
  trialUsed: boolean; // false at booking; true after a jailed trial verdict
}

interface TrialRuntimeState {
  round: number; // integer 1..rounds
  persuasion: number; // nonnegative integer
  usedApproachIds: string[]; // unique known approach IDs, length round - 1
  releaseDay: number; // integer >= 1 carried from jail terms
  bailAmount: number; // nonnegative integer carried from jail terms
}

interface GameFlags {
  firstSaleCompleted: boolean;
  metSupplier: boolean;
}

interface GameStats {
  salesCompleted: number;
  salesRejected: number;
  totalEarned: number;
  totalDonated: number;
  bribesAttempted: number;
}

interface GameState {
  gameId: string;
  seed: string;
  rng: RngState;
  status: GameStatus;

  clock: GameClock;

  player: PlayerState;
  money: number;       // integer whole dollars, >= 0
  heat: number;        // integer 0..100
  reputation: number;  // integer 0..100

  inventory: Partial<Record<ItemId, number>>; // item -> nonnegative integer; zero entries removed

  districts: Record<DistrictId, DistrictRuntimeState>;
  npcs: Record<NpcId, NpcRuntimeState>;
  channels: Record<ChannelId, ChannelRuntimeState>;

  police: PoliceState;
  jail?: JailRuntimeState; // present iff status === 'jailed'; mutually exclusive with trial
  trial?: TrialRuntimeState; // present iff status === 'court'; mutually exclusive with jail
  flags: GameFlags;
  stats: GameStats;
}
```

Important modeling rules:

- **No `eventLog` in `GameState`.** Events are returned from transitions for UI, audio, and tests; they are not persisted. No simulation state depends on historical event text. Durable counters live in typed `stats`.
- **No `schemaVersion` in `GameState`.** Versioning is owned solely by `SaveEnvelope`.
- **No untyped bags.** `flags` and `stats` are typed interfaces; new fields are added via explicit schema migrations.
- **No `activeDialogue` in `GameState`.** Dialogue traversal and the active dialogue node are UI-local state. Dialogue choices may open screens or dispatch domain commands; active conversations are cancelled when leaving to title/save flows, and saving is only reachable from the pause menu (which cannot open over a blocking dialogue modal). Mid-dialogue save state therefore does not exist.
- **Player position:** `player.x`/`player.y` are world pixels in the active district or interior map with a bottom-center (feet) anchor. On load, exterior coordinates outside the district bounds or overlapping a solid tile are replaced with `district.spawnPoint`; interior coordinates outside `interiorBounds` or on a solid tile are replaced with the building's `interiorSpawn`; both emit `NotificationRaised` with `POSITION_RESET` and a readable message.
- **Interior location:** `player.interiorId` is optional and present iff inside an enterable building; loaded-state validation requires a known building whose `districtId` matches `player.districtId`. `districtId` remains the exterior city district for pricing/modifiers/City Map semantics; `TRAVEL_TO_DISTRICT` clears `interiorId`.
- **Initial clock:** day `1`, minutes `480` (`08:00`). Clock selectors format 24-hour `HH:MM` (for example `Day 1 08:00`).
- **Initial progression:** new games start at `player.level = 1`, `player.xp = 0`, `player.skillPoints = 0`, and `player.skills = {}`. At level `L`, advancing to `L + 1` requires `xpPerLevel * L` XP; `player.xp` stores current-level progress and carries remainder across level-ups. Each level grants one skill point.
- **Runtime maps:** `districts`, `npcs`, and `channels` contain entries for every definition in the active content registry, initialized at new game. The starting district (`downtown`, first content district) has `visited: true`; the other district (`uptown`) starts `visited: false`. Each `npcs` entry (Mara and Jules) starts at `relationship: 0`, `interactions: 0`; each `channels` entry starts at `unlocked = definition.unlockedByDefault`, `salesCompleted: 0`. `flags.firstSaleCompleted` and `flags.metSupplier` start `false`; all `stats` counters start at `0`. City objects and buildings are static content/map definitions with no runtime maps in `GameState` (only the optional `player.interiorId` location field).
- **PRNG implementation:** FNV-1a seed hashing and `mulberry32` MUST use `Math.imul(...)` and `>>> 0` for 32-bit multiplication and wrap-around. Plain JavaScript multiplication overflows 32-bit products above 53 bits and would not match the verified QA seed rolls (`candyland` → `0.155682`, `lucky` → `0.966211`).
- **Jail state:** `GameState.jail` is optional, cloned by `cloneGameState`, absent in new games and non-jailed states, and present iff `status === 'jailed'`. When present, `releaseDay` is an integer `>= clock.day` and `>= 1`, `bailAmount` is a nonnegative integer, and `trialUsed` is a boolean. Booking clears `police.encounterId`, sets `status = 'jailed'`, and sets `trialUsed: false`. Legacy `arrested` is not a valid runtime status; it is accepted only as schema v3 migration input.
- **Trial state:** `GameState.trial` is optional, cloned by `cloneGameState`, present iff `status === 'court'`, and mutually exclusive with `jail`. When present, `round` is an integer `1..balance.court.rounds`, `persuasion` is a nonnegative integer, `usedApproachIds` contains unique known approach IDs with length `round - 1`, `releaseDay` is an integer `>= 1`, and `bailAmount` is a nonnegative integer.
- **Invariants:** `status === 'policeEncounter'` iff `police.encounterId` is defined; `status === 'jailed'` iff `jail` is defined; `status === 'court'` iff `trial` is defined; `jail` and `trial` are never both present; `inventory` has no zero/negative entries and holds only `'candy'` and `'consumable'` item stacks; all numeric bounded fields are clamped and integer where specified.

### 6.3 Static content definitions

Static content is immutable and referenced by ID:

```ts
/** `'key'` is reserved for future non-channel story items; it is not part of the MVP `ItemKind`. */
type ItemKind = 'candy' | 'consumable';

interface ItemDefinition {
  id: ItemId;
  kind: ItemKind;
  name: string;
  description: string;
}

interface CandyDefinition extends ItemDefinition {
  kind: 'candy';
  basePrice: number; // positive integer whole dollars
  baseRisk: number;  // nonnegative integer heat
  tags: string[];
}

interface SkillDefinition {
  id: SkillId;
  name: string;
  maxRank: number;
  saleSuccessBonusPerRank: number; // additive success-chance bonus per rank, (0, 1]; maxRank integer >= 1
}

interface TrialApproachDefinition {
  id: string;
  name: string;
  description: string;
  successChance: number; // finite 0..1
  reputationSuccessBonus: number; // finite >= 0, scaled by clamped reputation/maxReputation
  persuasionPoints: number; // positive integer
}

type DialogueNodeId = Brand<string, 'DialogueNodeId'>;

type DialogueAction =
  | { type: 'OPEN_STREET_SALE'; channelId: ChannelId; npcId: NpcId }
  | { type: 'OPEN_SUPPLIER'; supplierId: InteractionId }
  | { type: 'CLOSE' };

interface DialogueChoice {
  id: string;
  label: string;
  nextNodeId?: DialogueNodeId;
  action?: DialogueAction;
}

interface DialogueNodeDefinition {
  id: DialogueNodeId;
  speaker: NpcId | 'player';
  text: string;
  nextNodeId?: DialogueNodeId;
  choices?: DialogueChoice[];
  /** Runs after advancing past a terminal/action node; skipped on cancel. */
  action?: DialogueAction;
}

interface DialogueTreeDefinition {
  id: DialogueTreeId;
  startNodeId: DialogueNodeId;
  nodes: Record<DialogueNodeId, DialogueNodeDefinition>;
}

interface DistrictDefinition {
  id: DistrictId;
  name: string;
  tilemapKey: string;
  spawnPoint: { x: number; y: number }; // world pixels, feet anchor
  bounds: { widthPx: number; heightPx: number };
  interactionRadiusPx: number;
  priceMultiplier: number;
  riskMultiplier: number;
  demandBonus: number;
  npcIds: NpcId[];
  /** Charity or supplier IDs; `InteractionId` is unique across both collections combined. */
  interactionIds: InteractionId[];
  /** Interactive city objects placed in this district. */
  cityObjectIds: CityObjectId[];
  /** Enterable buildings whose exterior doors are placed in this district. */
  buildingIds: BuildingId[];
}

interface NpcDefinition {
  id: NpcId;
  name: string;
  spriteKey: string;
  dialogueTreeId: DialogueTreeId;
  preferences: {
    candyTags?: string[];
    priceMultiplier: number;
    trustBonus: number;
  };
}

type UnlockRequirement =
  | { type: 'money'; amount: number }
  | { type: 'item'; itemId: ItemId; quantity: number }
  | { type: 'skill'; skillId: SkillId; rank: number };

interface SalesChannelDefinition {
  id: ChannelId;
  name: string;
  mode: 'active' | 'passive';
  unlockedByDefault: boolean;
  unlockRequirements?: UnlockRequirement[];
  priceMultiplier: number;
  riskMultiplier: number;
  successBonus: number;
  /** Daily upkeep charged on day rollover while playing. */
  upkeepCostPerDay?: number;
  /** Extra per-item inventory capacity while unlocked. */
  capacityBonus?: number;
}

interface CharityDefinition {
  /** Unique across charities and suppliers combined (shared `InteractionId` namespace). */
  id: InteractionId;
  name: string;
}

interface SupplierDefinition {
  /** Unique across charities and suppliers combined (shared `InteractionId` namespace). */
  id: InteractionId;
  name: string;
  candyId: ItemId;
  unitCost: number; // positive integer whole dollars
  maxStock: number; // positive integer maximum quantity per purchase
}

type CityObjectAction = 'inspect' | 'rest';

interface CityObjectDefinition {
  id: CityObjectId;
  name: string;
  /** Full interaction prompt, e.g. "E: Sit on Plaza Bench". */
  prompt: string;
  description: string;
  action: CityObjectAction;
}

interface BuildingDefinition {
  id: BuildingId;
  name: string;
  districtId: DistrictId;
  /** Walkable tile-center interaction point in front of the door; also the exit return point. */
  exteriorPosition: { x: number; y: number };
  /** Full exterior prompt, e.g. "E: Enter Sweet Spot Candy Shop". */
  prompt: string;
  description: string;
  interiorTilemapKey: string;
  interiorBounds: { widthPx: number; heightPx: number };
  interiorSpawn: { x: number; y: number };
  interiorExit: { x: number; y: number };
  /** Full interior exit prompt, e.g. "E: Exit to Downtown". */
  exitPrompt: string;
}

interface BalanceConfig {
  baseSaleSuccess: number;            // 0..1
  heatPenaltyPerHeatPoint: number;    // >= 0
  quantityPenaltyPerUnit: number;     // >= 0; MVP default 0
  minSuccessChance: number;           // 0..1
  maxSuccessChance: number;           // 0..1
  tagAffinityBonus: number;           // 0..1
  baseTransactionRisk: number;        // integer >= 1
  rejectedSaleRiskMultiplier: number; // > 0
  saleTimeCostMinutes: number;        // integer >= 0
  restockTimeCostMinutes: number;     // integer >= 0
  charityTimeCostMinutes: number;     // integer >= 0
  bribeTimeCostMinutes: number;       // integer >= 0
  restTimeCostMinutes: number;        // positive integer
  travelTimeCostMinutes: number;      // nonnegative integer, default 30
  passiveSaleTimeCostMinutes: number; // nonnegative integer, default 20
  xpPerSuccessfulSale: number;        // nonnegative integer, default 20
  xpPerLevel: number;                 // positive integer, default 100
  learnSkillTimeCostMinutes: number;  // nonnegative integer, default 15
  heatDecayMinutesPerPoint: number;   // integer >= 1, default 60
  heatThreshold: number;              // 100 in the slice
  maxReputation: number;              // 100 in the slice
  maxInventoryPerItem: number;        // positive integer, default 30
  bribe: {
    cost: number;           // positive integer whole dollars
    successChance: number;  // 0..1
    heatReduction: number;  // integer >= 1
  };
  proactiveBribe: {
    cost: number;                // integer >= 1, default 30
    successChance: number;       // finite 0..1, default 0.6
    heatReduction: number;       // integer >= 1, default 25
    failureHeatIncrease: number; // integer >= 1, default 20
    minHeat: number;             // integer 1..99 (<= heatThreshold - 1), default 1
  };
  jail: {
    sentenceDays: number;            // integer >= 1, default 1
    bailCost: number;                // integer >= 1, default 100
    bailTimeCostMinutes: number;     // integer >= 0, default 10
    confiscateMoneyPercent: number;  // integer 0..100, default 25
    confiscateCandyPercent: number;  // integer 0..100, default 50
    heatAfterBooking: number;        // integer 0..99 (<= heatThreshold - 1), default 25
  };
  court: {
    rounds: number;                  // positive integer, default 3
    persuasionToDismiss: number;     // positive integer, default 4
    persuasionToReduce: number;      // positive integer < persuasionToDismiss, default 2
    argumentTimeCostMinutes: number; // integer >= 0, default 10
    bailReductionPercent: number;    // integer 0..100, default 50
    bailIncreasePercent: number;     // integer 0..100, default 25
    extraSentenceDays: number;       // integer >= 0, default 1
  };
  charity: {
    moneyPerHeatPoint: number;       // positive integer
    moneyPerReputationPoint: number; // positive integer
    minDonation: number;             // positive integer >= both divisors
  };
  initial: {
    money: number;
    heat: number;
    reputation: number;
    day: number;
    minutes: number;
    candyId: ItemId;
    candyQuantity: number;
  };
}
```

`ContentRegistry` is the core's read-only view of immutable definitions and balance configuration:

```ts
interface ContentRegistry {
  readonly version: string;
  readonly balance: BalanceConfig;
  getDistrict(id: DistrictId): DistrictDefinition;
  getNpc(id: NpcId): NpcDefinition;
  getItem(id: ItemId): ItemDefinition;
  getCandy(id: ItemId): CandyDefinition;
  getChannel(id: ChannelId): SalesChannelDefinition;
  getSkill(id: SkillId): SkillDefinition;
  getDialogueTree(id: DialogueTreeId): DialogueTreeDefinition;
  getCharity(id: InteractionId): CharityDefinition;
  getSupplier(id: InteractionId): SupplierDefinition;
  getCityObject(id: CityObjectId): CityObjectDefinition;
  hasCityObject(id: string): boolean;
  listCityObjects(): readonly CityObjectDefinition[];
  getBuilding(id: BuildingId): BuildingDefinition;
  hasBuilding(id: string): boolean;
  listBuildings(): readonly BuildingDefinition[];
  getTrialApproach(id: string): TrialApproachDefinition;
  hasTrialApproach(id: string): boolean;
  listTrialApproaches(): readonly TrialApproachDefinition[];
  /** Backed by the validated Tiled collision layer for the district. */
  isWalkable(districtId: DistrictId, x: number, y: number): boolean;
  /** Backed by the validated Tiled collision layer for a building interior. */
  isWalkableInBuilding(buildingId: BuildingId, x: number, y: number): boolean;
}
```

### 6.4 Tiled map contract

Maps are authored as Tiled JSON (`.tmj`) under `public/assets/maps/` and loaded with relative URLs. Each district's `tilemapKey` maps to `assets/maps/<tilemapKey>.tmj` via `getDistrictMapUrl`; `PreloadScene` queues every unique configured district map.

- **Files:** `public/assets/maps/downtown.tmj` (`44×26` tiles, bounds `704×416` px, `4.77×` original area, spawn `(80, 96)`) and `public/assets/maps/uptown.tmj` (`52×30` tiles, bounds `832×480` px, `4.64×` original area, spawn `(96, 112)`), plus four generated interior maps: `sweet-spot-candy-shop-interior.tmj` (`10×7`, `160×112` px), `downtown-civic-hall-interior.tmj` (`12×8`, `192×128` px), `uptown-confectionery-interior.tmj` (`10×8`, `160×128` px), and `uptown-marble-gallery-interior.tmj` (`12×7`, `192×112` px). District maps have matching `TiledMapContract` exports in `src/content/district-maps.ts`; interior maps are exported as `buildingMapContracts` in `src/content/building-maps.ts`; both are imported into `src/content/dataset.ts`. `scripts/generate-district-maps.mjs` (`npm run generate:maps`) deterministically writes all district/interior `.tmj` files and both generated TypeScript contract modules from one layout source.
- **Map format:** orthogonal, finite, `renderorder: "right-down"`, `tilewidth: 16`, `tileheight: 16`.
- **Layers (exact names and order):**
  1. `ground` — tile layer with the visible floor/ground tiles.
  2. `collision` — tile layer of the same dimensions; any non-zero tile GID is solid.
  3. `objects` — object layer with spawn, NPC, charity, supplier, interactive object, and building markers (interior maps use the same three layers with an empty `objects` array).
- **Object contract:** each object's Tiled class/type (exported as `type` or `class`; validation and the runtime marker extractor normalize `type ?? class`, so `type` wins if both are present and conflict) is one of `spawn`, `npc`, `charity`, `supplier`, `object`, `building`, and it has a custom string property `contentId`:
  - `spawn` → `DistrictId` (one required; its position is the district spawn point and feet anchor)
  - `npc` → `NpcId`
  - `charity` → `InteractionId`
  - `supplier` → `InteractionId`
  - `object` → `CityObjectId` listed in the district's `cityObjectIds`
  - `building` → `BuildingId` listed in the district's `buildingIds`, positioned exactly at the building's walkable `exteriorPosition`; every building has exactly one marker in its district map
- **Embedded tileset only:** `.tmj` must contain an embedded tileset (`tilesets[].source` must be absent; external `.tsx` files are not supported by the loader). Required embedded metadata matches shared constants in `src/game/world/tileset-contract.ts`: `name: "tileset-16"`, `tilewidth: 16`, `tileheight: 16`, `margin: 0`, `spacing: 0`, `tilecount: 64`, `columns: 8`, `imagewidth: 128`, `imageheight: 128` (8×8 tiles, `128×128` px). The tileset `image` must be a non-empty relative path; absolute paths (`/...`) and URL schemes (`https:`, `file:`, etc.) are rejected by content validation. `tileset-contract.ts` contains only pure constants and MUST have zero Phaser/DOM imports so Node content tests can import it safely.
- **Placeholder texture coupling:** MVP generates a runtime canvas texture under the exact key `tileset-16` with the dimensions above. Runtime Phaser texture generation lives in the separate `src/game/world/placeholder-textures.ts` module (invoked by `BootScene`), never in `tileset-contract.ts`; `MapLoader` creates each district map by key (`assets/maps/<tilemapKey>.tmj`) and calls `map.addTilesetImage('tileset-16', 'tileset-16')`. A future real tileset PNG replaces the generated texture under the same key/path (`assets/tilesets/tileset-16.png`) without changing map metadata. NPC sprite keys (including `npc-jules`) are passed to placeholder texture generation from the content registry; `WorldScene` rebuilds and disposes map layers/entity sprites/controllers/interaction targets when switching districts.
- **City fabric and landmarks:** the expanded maps use the existing `tileset-16` GIDs for multi-tile buildings (roofs/chimneys, brick/marble walls, windows/arched windows, doors, storefronts, awnings, signs, banners/neon), roads with arrows/crosswalks/manholes/drains/puddles, sidewalks, parks with ponds/trees/benches/flowerbeds, marble/gold plazas with fountains/clocks, alleys with dumpsters/crates/graffiti/hazard/puddles, and street lamps/trash bins. Building and prop footprints are marked solid in the `collision` layer; spawn and existing marker coordinates/order remain unchanged, and every walkable tile and marker is reachable from spawn. Downtown (`44×26`) centers on a shop row, central plaza/fountain, neighborhood park/pond, warehouse alleys, and civic forecourt; Uptown (`52×30`) centers on marble storefronts, a garden fountain plaza, candy promenade, pond park, civic hall forecourt, and service alley. Interactive `object` markers (ids 5–8 after the existing spawn/NPC/supplier/charity markers) sit on visible bench/fountain/clock tiles: downtown `downtown-plaza-bench` `(296,232)`, `downtown-park-bench` `(152,376)`, `downtown-plaza-fountain` `(376,200)`, `downtown-plaza-clock` `(376,168)`; uptown `uptown-garden-bench` `(104,280)`, `uptown-pond-bench` `(712,264)`, `uptown-garden-fountain` `(136,232)`, `uptown-civic-clock` `(424,440)`. Each object marker has an adjacent walkable tile within the district interaction radius (24 px); object markers render no separate sprite because the landmark tile is already visible in the ground layer. `building` markers (ids 9–10) sit at walkable sidewalk points in front of doors: downtown `downtown-sweet-spot` `(104,88)` and `downtown-civic-hall` `(600,360)`; uptown `uptown-confectionery` `(488,264)` and `uptown-marble-gallery` `(72,424)`.
- **Building interiors:** Four `BuildingDefinition` entries pair exterior markers with interior map keys/bounds/spawn/exit: `downtown-sweet-spot` → `sweet-spot-candy-shop-interior` (`160×112`, spawn `(88,56)`, exit `(88,88)`), `downtown-civic-hall` → `downtown-civic-hall-interior` (`192×128`, `(104,72)`, `(104,104)`), `uptown-confectionery` → `uptown-confectionery-interior` (`160×128`, `(88,72)`, `(88,104)`), and `uptown-marble-gallery` → `uptown-marble-gallery-interior` (`192×112`, `(104,56)`, `(104,88)`). Interiors reuse `tileset-16` GIDs for marble/brick/gold walls, wood/checker/candy/marble floors, carpets, shelves/counters/benches/banners/hearts/stars; border walls and decorative props are solid, a door tile marks the bottom wall, and `interiorSpawn`/`interiorExit` are walkable floor tiles. Interior maps contain no object markers and render no entities/NPCs; `buildInteriorWorld` provides the map, collision grid, and single `exit` interaction target.
- **Shipped city objects:** Downtown owns `downtown-plaza-bench` (Plaza Bench, rest), `downtown-park-bench` (Park Bench, rest), `downtown-plaza-fountain` (Candy Plaza Fountain, inspect), and `downtown-plaza-clock` (Plaza Clock, inspect). Uptown owns `uptown-garden-bench` (Garden Bench, rest), `uptown-pond-bench` (Pond Bench, rest), `uptown-garden-fountain` (Garden Fountain, inspect), and `uptown-civic-clock` (Civic Hall Clock, inspect).
- **Node tests:** tests under `tests/content/`, `tests/game/`, and `tests/helpers/` (outside `src/core/`) read `.tmj` with `node:fs` and validate layers, classes, `contentId` references, tile size, embedded-tileset metadata, parity between shipped `.tmj` and `src/content/dataset.ts`, map area growth (`4–5×`), building/landmark tile presence, solid footprint counts, full walkable connectivity from spawn, city object marker readability/district membership/adjacent-walkable approaches, and collision/marker helpers for both districts. Those tests import only `tileset-contract.ts` (or pure map/world helpers) and never the Phaser runtime module `placeholder-textures.ts`; no runtime loader imports `placeholder-textures` in Node tests. The shipped `public/assets/maps/downtown.tmj` and `public/assets/maps/uptown.tmj` stay structurally identical to their dataset map contracts for layers/markers/collision and bounds.
- **Simulation-core hook:** the content dataset supplies pure Tiled-shaped map contracts that content validation checks (layers, markers, collision, embedded tileset, references) and `ContentRegistry.isWalkable` reads. Both shipped `.tmj` files are validated independently and together, and `PreloadScene` preloads every configured district map from relative URLs; the production build contains both map assets.

### 6.5 Content validation

At startup and in tests, validate that:

- IDs are unique within their content type. `InteractionId` is a shared namespace: charity and supplier IDs MUST be unique across both collections combined, and `district.interactionIds` and Tiled markers MUST resolve via that unambiguous combined lookup.
- Every referenced item, NPC, district, channel, charity, supplier, dialogue node, skill, and interaction exists.
- Numeric values are within allowed ranges, including integer currency/risk values, progression settings (`xpPerSuccessfulSale >= 0`, `xpPerLevel >= 1`, `learnSkillTimeCostMinutes >= 0`), `passiveSaleTimeCostMinutes >= 0`, and `travelTimeCostMinutes >= 0`.
- Skill definitions have unique nonempty IDs, nonempty names, integer `maxRank >= 1`, and `saleSuccessBonusPerRank` in `(0, 1]`; channel skill unlock requirements reference known skills with integer rank `1..maxRank`.
- Locked channels have at least one unlock requirement; active channels declare no `upkeepCostPerDay`/`capacityBonus`; passive channel upkeep/capacity fields are nonnegative integers when present.
- `bribe.heatReduction >= 1` so a successful bribe always leaves heat strictly below the threshold (post-bribe heat `<= heatThreshold - 1`).
- Heat/justice balance validation reports readable issues naming the offending field: `heatDecayMinutesPerPoint` integer `>= 1`; `proactiveBribe.cost`/`heatReduction`/`failureHeatIncrease` integers `>= 1`, `proactiveBribe.successChance` finite `0..1`, `proactiveBribe.minHeat` integer `1..99` and `<= heatThreshold - 1`; `jail.sentenceDays`/`bailCost` integers `>= 1`, `jail.bailTimeCostMinutes` integer `>= 0`, `jail.confiscateMoneyPercent`/`confiscateCandyPercent` integers `0..100`, and `jail.heatAfterBooking` integer `0..99` and `<= heatThreshold - 1`.
- `charity.moneyPerHeatPoint >= 1`, `charity.moneyPerReputationPoint >= 1`, and `charity.minDonation >= max(moneyPerHeatPoint, moneyPerReputationPoint)`.
- City objects have unique nonempty IDs, nonempty names/prompts/descriptions, and actions restricted to `inspect` or `rest`; district `cityObjectIds` reference known objects with no duplicates and each object belongs to at most one district; map `object` markers reference known district objects, require a nonempty `contentId`, unique `(type, contentId)` within the map, and finite in-bounds coordinates.
- Buildings have unique nonempty IDs/names/prompts/descriptions/exit prompts/interior map keys, known `districtId`, positive integer `interiorBounds`, finite `exteriorPosition`/`interiorSpawn`/`interiorExit`, and map `interiorTilemapKey` contracts matching `interiorBounds` with exact `ground`/`collision`/`objects` layers, embedded tileset, an empty `objects` array, and walkable in-bounds spawn/exit points; district `buildingIds` reference known buildings with no duplicates/wrong-district entries and every building is listed in its district and has one `building` marker at its walkable `exteriorPosition`.
- Every Tiled spawn marker, NPC marker, charity marker, supplier marker, object marker, and building marker has a valid content ID; required layers exist; the embedded tileset matches the contract; external `.tsx` sources are rejected.
- Dialogue trees have a valid start node, reachable nodes, no missing next-node/choice references, and every `DialogueAction` references existing content IDs.
- The initial state satisfies invariants (stock within cap, money/heat/reputation in range).

Invalid content fails fast before the game starts, with a readable list of validation issues (shown in a startup error screen; see `game-shell`).

---

## 7. Commands, events, and rules

### 7.1 Command result

```ts
interface CommandResult {
  state: GameState;
  events: GameEvent[];
  error?: {
    code: string;
    message: string;
    details?: unknown;
  };
}
```

There are two kinds of failure:

1. **Validation failure:** invalid input, insufficient stock/funds, unknown ID, wrong game status, or disallowed operation. State remains unchanged, including `rng`.
2. **Gameplay failure:** a sale is rejected or a bribe check fails. The command is valid, so state changes (including one RNG draw and configured risk/time) and events are produced.

### 7.2 Command categories and dependencies

**Pure domain commands** (run through `transition(state, command, { content })`):

- `SELL_CANDY` — `{ candyId, channelId, npcId, quantity }` (successful sales award flat XP and may level up)
- `LEARN_SKILL` — `{ skillId }` (playing-only, known skill below `maxRank`, at least one skill point; spends one point, raises rank, advances `learnSkillTimeCostMinutes`, emits `SkillLearned` then `ClockAdvanced`, consumes no RNG)
- `BUY_CANDY_STOCK` — `{ supplierId, quantity }`
- `DONATE_CHARITY` — `{ charityId, amount }`
- `OFFER_BRIBE` — `{}` (only in `policeEncounter`, affordability checked; success resolves encounter, failure books `jailed` without deducting the fee)
- `ACCEPT_ARREST` — `{}` (only in `policeEncounter`; books `jailed` with terms/confiscation/heat reset, no RNG/time)
- `BRIBE_POLICE` — `{}` (playing-only proactive bribery outside encounters; heat >= `proactiveBribe.minHeat` and money >= `proactiveBribe.cost`; one seeded RNG draw, advances `bribeTimeCostMinutes` `5`, increments `stats.bribesAttempted`, success/failure consequences and events in §7.5)
- `PAY_BAIL` — `{}` (jailed-only with stored `jail` and `money >= jail.bailAmount`; deducts bail, clears jail, returns to `playing`, advances `jail.bailTimeCostMinutes` `10`, consumes no RNG)
- `SERVE_JAIL_TIME` — `{}` (jailed-only with stored `jail`; advances `max(0, releaseDay - clock.day) * 1440` minutes, clears jail, returns to `playing`, consumes no RNG)
- `REQUEST_TRIAL` — `{}` (jailed-only with valid `jail` and `jail.trialUsed === false`; moves release day/bail into `trial` with round `1`, persuasion `0`, and empty `usedApproachIds`, clears `jail`, sets status `court`, emits `TrialRequested`, consumes no time/RNG)
- `PRESENT_ARGUMENT` — `{ approachId }` (court-only with `trial` and a known unused approach; consumes exactly one seeded roll against the reputation-scaled chance, adds persuasion on success, records the approach, advances `argumentTimeCostMinutes`, increments rounds, resolves the final verdict)
- `REST_OR_ADVANCE_TIME` — `{}` (advances by configured cost; triggers day rollover; also dispatched by city-object `rest` interactions, which add no new core command/event and consume no RNG)
- `TRAVEL_TO_DISTRICT` — `{ districtId }` (playing-only, destination must exist and differ from the current district; clears any active `interiorId`, moves to the destination spawn facing `down`, marks it visited, advances `travelTimeCostMinutes`, emits `DistrictTraveled` then `ClockAdvanced`, consumes no RNG)
- `ENTER_BUILDING` — `{ buildingId }` (playing-only, known current-district building, no active interior; sets `interiorId`, `interiorSpawn`, facing `up`; emits `BuildingEntered`; no RNG/time/money/autosave)
- `EXIT_BUILDING` — `{}` (playing-only, active interior; clears `interiorId`, sets `exteriorPosition`, facing `down`; emits `BuildingExited`; no RNG/time/money/autosave)
- `UNLOCK_CHANNEL` — `{ channelId }` (playing-only, known locked channel, all money/item/skill requirements met; deducts/consumes costs, sets unlocked, consumes no RNG/time, emits `ChannelUnlocked` plus cost events)
- `RUN_PASSIVE_SALE` — `{ channelId, candyId, quantity }` (playing-only, unlocked passive channel, positive integer quantity within stock; one seeded RNG draw for the whole order using the no-NPC formula in §7.8, success/rejection outcomes, XP/levels/heat/time/events)
- Reserved future commands: `USE_ITEM`

`RESOLVE_POLICE_ENCOUNTER` is retired; its ambiguity is replaced by `OFFER_BRIBE` and `ACCEPT_ARREST`. Status gates: `playing` rejects `OFFER_BRIBE`/`ACCEPT_ARREST`, `PAY_BAIL`/`SERVE_JAIL_TIME`/`REQUEST_TRIAL`, and `PRESENT_ARGUMENT`; `policeEncounter` accepts only `OFFER_BRIBE`/`ACCEPT_ARREST`; `jailed` accepts only `PAY_BAIL`/`SERVE_JAIL_TIME`/`REQUEST_TRIAL`; `court` accepts only `PRESENT_ARGUMENT` (every other domain/frame-sync command rejects unchanged).

**Frame synchronization commands** (high-frequency; no RNG, no clock advance, no events, no persistent log entries):

- `SYNC_PLAYER_TRANSFORM` — `{ x, y, facing }`
- `SET_PLAYER_FACING` — `{ facing }`

**Session/persistence operations** (run by `GameSession`/`GameStore` with `SaveManager`, not as pure transitions):

- `newGame(seed)`, `load(slotId)`, `save(slotId)`, `deleteSave(slotId)`, `exportSave(slotId)`, `importSave(jsonText, targetSlotId)`

World interaction and dialogue navigation are UI/controller operations. They may dispatch domain commands or open UI screens, but they do not require core state for active dialogue.

```ts
interface Clock {
  nowIso(): string;
  nowMs(): number;
}

interface IdGenerator {
  next(prefix: string): string;
}

interface TransitionDependencies {
  content: ContentRegistry;
}
```

- `transition(state, command, { content })` receives only `TransitionDependencies` and reads `content` only. `Clock` and `IdGenerator` stay strictly in `GameSession`/`SaveManager` dependencies for `savedAt`, `saveId`, and playtime metadata; wall-clock time and non-deterministic IDs must never influence deterministic state or events.
- `gameId` is derived deterministically from the seed (`"game-" + hashSeed(seed).toString(16).padStart(8, "0")`).
- `encounterId` is `"encounter-" + state.police.nextEncounterSeq`, with `nextEncounterSeq` incremented when an encounter starts and stored in `GameState`. Identical seeds and commands therefore produce identical state and events.

### 7.3 Events

Core transitions return events; there is no persisted `eventLog`.

- `GameStarted`
- `GameLoaded`
- `GameSaved`
- `SaleCompleted`
- `SaleRejected`
- `StockPurchased`
- `InventoryChanged`
- `MoneyChanged`
- `HeatChanged`
- `ReputationChanged`
- `ClockAdvanced`
- `PoliceEncounterStarted`
- `BribeAccepted`
- `BribeRejected`
- `PlayerArrested`
- `HeatDecayed` (`amount`, `heat`)
- `ProactiveBribeAccepted` (`cost`, `heatReduction`, `heat`, `money`)
- `ProactiveBribeRejected` (`message`, `heatIncrease`, `heat`)
- `JailBooked` (`bailAmount`, `releaseDay`, `moneyConfiscated`, `candyConfiscated`, `heat`, `message`)
- `BailPaid` (`amount`, `money`)
- `JailTimeServed` (`daysServed`, `releaseDay`)
- `TrialRequested` (`releaseDay`, `bailAmount`, `rounds`)
- `TrialArgumentPresented` (`approachId`, `success`, `persuasionGained`, `persuasion`, `chance`)
- `TrialVerdictReached` (`verdict`, `persuasion`, optional `releaseDay`/`bailAmount`, `message`)
- `CharityDonated`
- `ChannelUnlocked` (`channelId`)
- `PassiveSaleCompleted` (`channelId`, `candyId`, `quantity`, `unitPrice`, `totalProceeds`, `riskAdded`, `heat`)
- `PassiveSaleRejected` (`channelId`, `candyId`, `quantity`, `riskAdded`, `heat`, `message`)
- `UpkeepCharged` (`channelId`, `amount`, `money`)
- `ChannelLocked` (`channelId`, `reason`)
- `DistrictTraveled`
- `BuildingEntered` (`buildingId`, `districtId`)
- `BuildingExited` (`buildingId`, `districtId`) (`fromDistrictId`, `toDistrictId`)
- `XpGained` (`amount`, `xp`, `level`)
- `LevelUp` (`level`, `skillPoints`)
- `SkillLearned` (`skillId`, `rank`, `skillPoints`)
- `NotificationRaised`

Events are used by the UI, audio manager, tests, and future analytics. `GameSaved`/`GameLoaded` are emitted by session operations, not by the pure simulation transition. Dialogue UI events are UI-local. Event ordering for heat/justice paths is specified in §7.5: `HeatDecayed` then `HeatChanged` append after existing handler/upkeep events; proactive bribe success emits `ProactiveBribeAccepted`, `MoneyChanged`, `HeatChanged`, `ClockAdvanced`; failure emits `ProactiveBribeRejected`, `HeatChanged`, `ClockAdvanced`, then `PoliceEncounterStarted` if threshold is reached; encounter bribe failure emits `BribeRejected`, `PlayerArrested`, `JailBooked`, booking cost/heat events, then `ClockAdvanced` last; booking from `ACCEPT_ARREST` emits `PlayerArrested`, `JailBooked`, then applicable booking cost/heat events with no clock advance; `PAY_BAIL` emits `BailPaid`, `MoneyChanged`, `ClockAdvanced`; `SERVE_JAIL_TIME` emits `JailTimeServed`, `ClockAdvanced`; both then append day-rollover upkeep events when eligible. `REQUEST_TRIAL` emits `TrialRequested` with no clock advance. Non-final `PRESENT_ARGUMENT` emits `TrialArgumentPresented`, `ClockAdvanced`; the final round emits `TrialArgumentPresented`, `TrialVerdictReached`, `ClockAdvanced` (then upkeep only for a dismissal that rolls into a new day while `playing`).

### 7.4 Sales, restock, and time rules

#### Sales formula

All currency is integer whole dollars. `Math.round` returns an integer.

```text
unitPrice = max(
  1,
  round(
    candy.basePrice
    * district.priceMultiplier
    * channel.priceMultiplier
    * npc.preferences.priceMultiplier
  )
)
totalProceeds = unitPrice * quantity

tagAffinityBonus =
  candy.tags intersects npc.preferences.candyTags
    ? balance.tagAffinityBonus
    : 0

skillBonus = sum(
  rank * skill.saleSuccessBonusPerRank
  for owned skills
)

heatPenalty = heat * balance.heatPenaltyPerHeatPoint
quantityPenalty =
  max(0, quantity - 1) * balance.quantityPenaltyPerUnit

successChance = clamp(
  balance.baseSaleSuccess
  + npc.preferences.trustBonus
  + district.demandBonus
  + channel.successBonus
  + tagAffinityBonus
  + skillBonus
  - heatPenalty
  - quantityPenalty,
  balance.minSuccessChance,
  balance.maxSuccessChance
)

perUnitRisk =
  candy.baseRisk
  * channel.riskMultiplier
  * district.riskMultiplier

outcomeRiskMultiplier =
  success ? 1 : balance.rejectedSaleRiskMultiplier

riskAdded = max(
  1,
  round(
    (balance.baseTransactionRisk + perUnitRisk * quantity)
    * outcomeRiskMultiplier
  )
)
```

- Every field name above maps 1:1 to the interfaces in §6.3.
- A single `SELL_CANDY` command is **all-or-nothing**: one seeded RNG draw resolves the whole quantity. Per-unit resolution is a future option.
- Invalid commands (zero/negative/non-integer/non-finite quantity, quantity greater than stock, unknown IDs) fail validation with no state, RNG, NPC, flag, or stat change.
- On a valid sale attempt (success or rejection): `npc.interactions += 1`. Invalid commands do not increment it.
- On success: remove candy, add `totalProceeds` integer money, add `riskAdded` heat (clamped), `npc.relationship = min(100, npc.relationship + 1)`, `stats.salesCompleted += 1`, `stats.totalEarned += totalProceeds`, `channels[channelId].salesCompleted += 1`, `flags.firstSaleCompleted = true`, award flat integer `xpPerSuccessfulSale` with no extra RNG draw (applying level-ups/remainder/skill points as in §7.9), advance clock by `saleTimeCostMinutes`, emit `SaleCompleted`, `XpGained` (when amount > 0), any `LevelUp` events, and related events.
- On rejection: candy is not removed, money does not increase, add rejection `riskAdded` (lower via `rejectedSaleRiskMultiplier`), `npc.relationship` stays unchanged, `stats.salesRejected += 1`, `flags.firstSaleCompleted` stays unchanged, advance clock, emit `SaleRejected` and a notification.
- `quantityPenaltyPerUnit` defaults to `0` in the vertical slice so bulk sales are not double-penalized; bulk sales save flat `baseTransactionRisk` and RNG draws compared with repeated single-unit sales.
- `BUY_CANDY_STOCK`: validates positive integer quantity `<= supplier.maxStock`, `totalCost = supplier.unitCost * quantity <= money`, and resulting stock `<= getInventoryCapacity(state, content)` (`balance.maxInventoryPerItem` plus unlocked channel `capacityBonus` values). On success subtracts money, adds stock, sets `flags.metSupplier = true`, advances clock by `restockTimeCostMinutes`, emits `StockPurchased`, `InventoryChanged`, `MoneyChanged`, `ClockAdvanced`. Invalid purchases leave state, including `flags.metSupplier`, unchanged. No RNG draw, no heat risk.
- Zero-stock sale: confirming a sale with quantity 0 or with 0 owned stock is rejected; the sale UI shows an out-of-stock state and disables confirmation.

#### Balance defaults (vertical slice)

These concrete defaults live in `balance-config.ts`/content and are asserted by economic sanity tests:

| Setting | Default |
|---|---|
| Starting money / heat / reputation | `30` / `0` / `0` |
| Starting clock | day `1`, `480` minutes (`08:00`) |
| Starting district | `downtown` (`visited: true`); `uptown` starts `visited: false` |
| Starting candy | `sour-strawberry`, quantity `10` |
| Candy `basePrice` / `baseRisk` / tags | Downtown `sour-strawberry`: `7` / `1` / `["fruity", "sour"]`; Uptown `salted-caramel`: `9` / `2` / `["rich", "sweet"]` |
| District multipliers / demand bonus | Downtown `1.0` / `1.0` / `0`; Uptown `1.25` / `1.2` / `0.05` |
| NPC preferences | Mara: `priceMultiplier: 1.0`, `trustBonus: 0`, `candyTags: ["fruity"]`; Jules: `1.0`, `0`, `["rich", "sweet"]` |
| Street channel | `mode: active`, price `1.0`, risk `1.0`, successBonus `0` (shared by both districts, unlocked by default) |
| Passive channels | `internet`: unlock `$80`, price `x0.9`, risk `x0.5`, success `+0.10`, no upkeep/capacity; `home`: unlock `$120`, price `x1.0`, risk `x0.5`, success `+0.05`, upkeep `$10/day`, capacity `+10`; `car`: unlock `$200`, price `x1.1`, risk `x0.75`, success `+0`, upkeep `$5/day`, capacity `+20` |
| `baseSaleSuccess` / `tagAffinityBonus` | `0.65` / `0.05` |
| `heatPenaltyPerHeatPoint` / `quantityPenaltyPerUnit` | `0.002` / `0` |
| `minSuccessChance` / `maxSuccessChance` | `0.1` / `0.95` |
| `baseTransactionRisk` / `rejectedSaleRiskMultiplier` | `1` / `0.5` |
| Supplier unit cost / max stock | `candy-wholesaler` (Sour Strawberry): `2` / `30`; `uptown-supplier` (Salted Caramel): `3` / `30` |
| `maxInventoryPerItem` | `30` |
| Charity `moneyPerHeatPoint` / `moneyPerReputationPoint` / `minDonation` | `1` / `5` / `5` |
| Encounter bribe cost / successChance / heatReduction | `25` / `0.5` / `60` |
| Passive heat decay `heatDecayMinutesPerPoint` | `60` min/point (positive integer) |
| Proactive bribe `cost` / `successChance` / `heatReduction` / `failureHeatIncrease` / `minHeat` | `30` / `0.6` / `25` / `20` / `1` |
| Jail `sentenceDays` / `bailCost` / `bailTimeCostMinutes` | `1` day / `100` / `10` min |
| Jail `confiscateMoneyPercent` / `confiscateCandyPercent` / `heatAfterBooking` | `25%` / `50%` / `25` heat |
| Court `rounds` / `persuasionToDismiss` / `persuasionToReduce` | `3` / `4` / `2` |
| Court `argumentTimeCostMinutes` / `bailReductionPercent` / `bailIncreasePercent` / `extraSentenceDays` | `10` min / `50%` / `25%` / `1` day |
| Trial approaches | `calm-testimony` (`0.75`, `+0` rep bonus, `1` point); `character-witness` (`0.45`, `+0.4`, `1`); `procedural-motion` (`0.35`, `+0.1`, `2`) |
| Time costs: sale / passive order / restock / charity / encounter bribe / proactive bribe / pay bail / rest / travel / learn skill / court argument | `10` / `20` / `5` / `5` / `5` / `5` / `10` / `60` / `30` / `15` / `10` min (`SERVE_JAIL_TIME` = remaining days × `1440`) |
| Progression: `xpPerSuccessfulSale` / `xpPerLevel` / `learnSkillTimeCostMinutes` | `20` / `100` / `15` |
| Skills | `smooth-talker` (Smooth Talker): rank max `5`, `+0.03` sale success/rank; `cold-reader` (Cold Reader): rank max `3`, `+0.05` sale success/rank |
| Heat threshold / max reputation | `100` / `100` |

QA seeds under this configuration (first sale attempt, 70% success chance at heat 0): `candyland` → success (`0.1557 < 0.70`); `lucky` → rejection (`0.9662 >= 0.70`). Default proactive bribe success chance is `0.60`: `candyland`'s first roll (`0.1557 < 0.60`) succeeds and `lucky`'s (`0.9662 >= 0.60`) fails.

#### Action-based time

- Game time is action-based; there is no real-time tick in the vertical slice.
- Each valid domain action advances `clock.minutes` by its configured integer cost:
  - `SELL_CANDY`: `saleTimeCostMinutes` (10)
  - `RUN_PASSIVE_SALE`: `passiveSaleTimeCostMinutes` (20)
  - `BUY_CANDY_STOCK`: `restockTimeCostMinutes` (5)
  - `DONATE_CHARITY`: `charityTimeCostMinutes` (5)
  - `OFFER_BRIBE`: `bribeTimeCostMinutes` (5)
  - `BRIBE_POLICE`: `bribeTimeCostMinutes` (5)
  - `PAY_BAIL`: `balance.jail.bailTimeCostMinutes` (10)
  - `SERVE_JAIL_TIME`: `max(0, jail.releaseDay - clock.day) * 1440` minutes (computed from state, not `getActionTimeCostMinutes`)
  - `PRESENT_ARGUMENT`: `balance.court.argumentTimeCostMinutes` (10)
  - `REST_OR_ADVANCE_TIME`: `restTimeCostMinutes` (60)
  - `TRAVEL_TO_DISTRICT`: `travelTimeCostMinutes` (30)
  - `LEARN_SKILL`: `learnSkillTimeCostMinutes` (15)
- Rollover: `total = clock.minutes + cost`; `clock.day += Math.floor(total / 1440)`; `clock.minutes = total % 1440`.
- Frame sync commands never advance time and are rejected while `jailed` or `court` (and in other non-`playing` statuses).
- Passive heat decay is derived from the absolute action clock after valid `playing` commands (see §7.5); it never adds time.
- Same seed + same valid command sequence always yields identical `clock.day` and `clock.minutes`.
- If real-time schedules are added later, time must enter the core through discrete fixed-step `ADVANCE_TIME` commands excluded from persisted logs; browser visibility pauses only rendering/audio/input timers today.

### 7.5 Heat, police, bribery, and justice rules

Heat is always clamped to `0..100`.

- **Any** valid command that increases heat to `>= 100` (successful sale, rejected sale, proactive-bribe failure, or any future risk-adding action) triggers the encounter: heat becomes `100`, `status` becomes `policeEncounter`, `police.encounterId = "encounter-" + nextEncounterSeq`, `nextEncounterSeq` increments, and `PoliceEncounterStarted` is emitted after the command's `ClockAdvanced` when time advanced.
- `heatThreshold` is `100`; config validation requires `threshold = 100` for the MVP UI, `bribe.heatReduction >= 1`, `proactiveBribe.minHeat` in `1..99` and `<= heatThreshold - 1`, and `jail.heatAfterBooking` in `0..99` and `<= heatThreshold - 1`.
- During `policeEncounter`, only `OFFER_BRIBE` and `ACCEPT_ARREST` are accepted; movement, sales, restock, charity, dialogue, and rest are blocked by modal input ownership and core status validation.
- During `jailed`, only `PAY_BAIL`, `SERVE_JAIL_TIME`, and `REQUEST_TRIAL` are valid; every other domain or frame-sync command rejects with state/clock/RNG/events unchanged. During `court`, only `PRESENT_ARGUMENT` is valid. During `playing`, `OFFER_BRIBE`/`ACCEPT_ARREST`, `PAY_BAIL`/`SERVE_JAIL_TIME`/`REQUEST_TRIAL`, and `PRESENT_ARGUMENT` reject as invalid status. Legacy/unknown statuses reject as unsupported after migration.

**Passive heat decay:**
- Derived from the persisted absolute action clock: `absoluteMinutes(clock) = (clock.day - 1) * 1440 + clock.minutes`; `decayPoints = floor(absoluteMinutes(nextClock) / balance.heatDecayMinutesPerPoint) - floor(absoluteMinutes(prevClock) / balance.heatDecayMinutesPerPoint)`; `heatReduced = min(state.heat, max(0, decayPoints))`.
- Runs in `transition` post-processing only when the command has no error, `previousState.status === 'playing'`, `result.state.status === 'playing'`, and the clock advanced. It applies after handler events and after any day-rollover upkeep events; it consumes no RNG and adds no time.
- When `heatReduced > 0`, subtract it from heat and append `HeatDecayed { amount: heatReduced, heat }` then `HeatChanged { heat, delta: -heatReduced, label }` after existing events.
- Invalid commands, frame-sync commands, commands ending in `policeEncounter`/`jailed`/`court`, and commands starting in `policeEncounter`/`jailed`/`court` (including encounter bribery, jail release `PAY_BAIL`/`SERVE_JAIL_TIME`, `REQUEST_TRIAL`, and all `PRESENT_ARGUMENT` rounds) never apply passive decay.
- Because decay is computed from the persisted clock, save/load at any minute preserves the exact schedule without an extra state field. With defaults (`60` minutes/point), a valid command advancing one hour while staying `playing` reduces heat by 1; a 60-minute rest at 08:00 reduces heat by 1.

**Encounter bribe (`OFFER_BRIBE`):**
- Valid only when `status === 'policeEncounter'` and `money >= balance.bribe.cost`. If unaffordable, return a validation error with no state/RNG/clock change; the UI keeps `ACCEPT_ARREST` enabled.
- Consumes exactly one RNG draw against `balance.bribe.successChance`. On every valid `OFFER_BRIBE` attempt (success or failure), increment `stats.bribesAttempted`; validation failures do not increment it.
- On success: subtract `bribe.cost` from money, reduce heat by `bribe.heatReduction` (clamped to `0..100`; guaranteed `<= 99` by config validation), advance clock, clear `police.encounterId`, set `status = 'playing'`, emit `BribeAccepted`, `MoneyChanged`, `HeatChanged`, `ClockAdvanced`.
- On failure: **do not deduct the bribe fee**, advance clock by `bribeTimeCostMinutes` (`5`), clear `police.encounterId`, and book `jailed` via the shared booking helper using the post-advance clock day (so midnight rollover affects `releaseDay`). Emit `BribeRejected`, `PlayerArrested`, `JailBooked`, then `MoneyChanged` if money was confiscated, `InventoryChanged` per affected candy stack in content item order, `HeatChanged` if heat changed, and `ClockAdvanced` last. Booking confiscation still applies even though no fee was deducted. No passive decay runs because the command started in `policeEncounter` and ends in `jailed`.

**Proactive bribe (`BRIBE_POLICE`):**
- Valid only when `status === 'playing'` (`INVALID_STATUS`), `heat >= proactiveBribe.minHeat` (`HEAT_TOO_LOW`), and `money >= proactiveBribe.cost` (`INSUFFICIENT_FUNDS`). Validation failures leave state, clock, RNG, and events unchanged.
- A valid attempt clones state, consumes exactly one seeded RNG draw against `proactiveBribe.successChance`, increments `stats.bribesAttempted`, and advances the clock by `bribeTimeCostMinutes` (`5`) via `getActionTimeCostMinutes('BRIBE_POLICE', balance)`.
- On success: deduct `cost` from money, reduce heat by `heatReduction` clamped `0..100`, emit `ProactiveBribeAccepted { cost, heatReduction, heat, money }`, `MoneyChanged`, `HeatChanged`, `ClockAdvanced` in that order.
- On failure: do not deduct money; apply `failureHeatIncrease` through the shared heat-gain path (clamped, potentially starting `policeEncounter` and emitting `PoliceEncounterStarted`); emit `ProactiveBribeRejected { message, heatIncrease, heat }`, `HeatChanged`, `ClockAdvanced`, then `PoliceEncounterStarted` if triggered. The failed attempt still counts in `stats.bribesAttempted`.
- Post-processing passive decay and day-rollover upkeep run only when the command ends in `playing`; a failure that triggers an encounter does not decay. Invalid commands consume no RNG and leave state unchanged.

**Jail booking and confiscation (shared helper):**
- Booking clears `police.encounterId`, sets `status = 'jailed'`, and sets `jail = { releaseDay: clock.day + jail.sentenceDays, bailAmount: jail.bailCost, trialUsed: false }`.
- Money confiscation uses integer floor: `moneyConfiscated = floor(money * jail.confiscateMoneyPercent / 100)`; subtract and clamp at 0.
- Confiscate each candy stack in content item order: for each `item.kind === 'candy'` with owned `quantity > 0`, `candyConfiscatedForItem = floor(quantity * jail.confiscateCandyPercent / 100)`; remove that amount (removing zero stacks) and emit `InventoryChanged` for affected items in content item order.
- Clamp heat: `heat = min(heat, jail.heatAfterBooking)` (booking normally starts at 100 and lands at 25).
- Event order: `PlayerArrested { encounterId?, message }`, `JailBooked { bailAmount, releaseDay, moneyConfiscated, candyConfiscated, heat, message }`, then `MoneyChanged` if money was confiscated, then `InventoryChanged` per affected candy stack in content item order, then `HeatChanged` if heat changed.
- Booking itself consumes no RNG and adds no time.

**`ACCEPT_ARREST`:**
- Always valid in `policeEncounter` (including when the bribe is unaffordable).
- No RNG draw, no bribe fee, and no clock advance; clears `police.encounterId` and enters `jailed` through the booking helper with `encounterId`/message, emitting `PlayerArrested`, `JailBooked`, and applicable booking cost/heat events.

**`PAY_BAIL`:**
- Valid only while `jailed` with a `jail` state and `money >= jail.bailAmount`; invalid status/state/funds return errors (`INVALID_STATUS`, `INVALID_STATE`, `INSUFFICIENT_FUNDS`) with state/clock/RNG/events unchanged.
- Deduct `jail.bailAmount`, delete `jail`, set `status = 'playing'`, advance clock by `jail.bailTimeCostMinutes` (`10`), consume no RNG, and emit `BailPaid { amount, money }`, `MoneyChanged`, `ClockAdvanced` in order.

**`SERVE_JAIL_TIME`:**
- Valid only while `jailed` with a `jail` state (`INVALID_STATUS`/`INVALID_STATE` for other statuses/missing jail).
- `daysRemaining = max(0, jail.releaseDay - clock.day)`; delete `jail`, set `status = 'playing'`, advance clock by `daysRemaining * 1440` minutes, consume no RNG, and emit `JailTimeServed { daysServed: daysRemaining, releaseDay }`, `ClockAdvanced` in order. Serving from a release day already reached advances 0 minutes and still releases.
- Because the final status is `playing`, existing post-command rules apply: if `clock.day` increased, daily upkeep is charged/locks channels in content order and day-rollover autosave triggers as for any valid playing command. Passive heat decay is skipped because the command started in `jailed`.

**Trial request (`REQUEST_TRIAL`):**
- Valid only while `jailed` with a valid `jail` state and `jail.trialUsed === false` (`INVALID_STATUS`/`INVALID_STATE`/`TRIAL_ALREADY_USED`); invalid requests leave state, clock, RNG, and events unchanged.
- Valid request clones state, clears `jail`, sets `status = 'court'`, and sets `trial = { round: 1, persuasion: 0, usedApproachIds: [], releaseDay: jail.releaseDay, bailAmount: jail.bailAmount }`. It consumes no clock time, RNG, money, or inventory, and emits `TrialRequested { releaseDay, bailAmount, rounds }`.
- A booking always starts with `trialUsed: false`; any jailed verdict sets it to `true`, preventing a second request for that booking.

**Trial argument (`PRESENT_ARGUMENT`):**
- Valid only while `court` with a valid `trial` state and a known approach not already in `usedApproachIds` (`INVALID_STATUS`/`INVALID_STATE`/`UNKNOWN_CONTENT`/`INVALID_APPROACH`/`APPROACH_ALREADY_USED` for malformed or invalid input). Invalid arguments consume no RNG/time and leave state/events unchanged.
- Each valid command consumes exactly one seeded RNG draw against `chance = clamp01(approach.successChance + approach.reputationSuccessBonus * clamp01(reputation / balance.maxReputation))`, using the existing seeded-roll comparison convention. On success, add `approach.persuasionPoints` to `trial.persuasion`; on failure add `0`. Record `approachId` in `trial.usedApproachIds` and advance the clock by `balance.court.argumentTimeCostMinutes` (`10`).
- Non-final rounds increment `trial.round` and emit `TrialArgumentPresented { approachId, success, persuasionGained, persuasion, chance }` then `ClockAdvanced`.
- The final round (`trial.round === balance.court.rounds`) resolves a verdict and emits `TrialArgumentPresented`, `TrialVerdictReached { verdict, persuasion, releaseDay?, bailAmount?, message }`, then `ClockAdvanced`:
  - `dismissed` when `persuasion >= court.persuasionToDismiss` (`4`): delete `trial`, set `status = 'playing'`; `jail` remains absent.
  - `reduced` when `persuasion >= court.persuasionToReduce` (`2`): delete `trial`, set `status = 'jailed'`, set `jail = { releaseDay: max(originalReleaseDay, clock.day), bailAmount: max(0, originalBailAmount - floor(originalBailAmount * court.bailReductionPercent / 100)), trialUsed: true }`.
  - `upheld` when `persuasion >= 1`: delete `trial`, set `status = 'jailed'`, set `jail = { releaseDay: max(originalReleaseDay, clock.day), bailAmount: originalBailAmount, trialUsed: true }`.
  - `contempt` when `persuasion === 0`: clamp the release day to `max(originalReleaseDay, clock.day)` before adding `court.extraSentenceDays`, delete `trial`, set `status = 'jailed'`, and set `jail = { releaseDay: clampedReleaseDay + court.extraSentenceDays, bailAmount: originalBailAmount + ceil(originalBailAmount * court.bailIncreasePercent / 100), trialUsed: true }`.
- Day-rollover upkeep and autosave run only when the command advances the day and ends in `playing`, so a midnight dismissal can charge upkeep and autosave while jailed verdicts, upheld/reduced/contempt results, and non-final rounds never do. Passive heat decay never runs for a command starting in `court`.

**Jail and court UI and recovery:**
- While `jailed`, the non-dismissible `jail` modal replaces the old arrest screen. It shows run summary, bail amount/release day/trial-used terms, Pay Bail (disabled when unaffordable with a readable reason), Serve Time, Request Trial (disabled with a readable reason when `trialUsed` is true or state is unavailable), Load Game (opens save/load with saving disabled), and New Game. World actions and manual saving are blocked; Escape/cancel does not dismiss it; successful `PAY_BAIL`/`SERVE_JAIL_TIME` closes it and returns world control; `REQUEST_TRIAL` replaces it with the Court screen. Load Game/New Game remain available as recovery.
- While `court`, the non-dismissible `court` modal shows round/max, persuasion, verdict thresholds, reputation, bail/release terms, argument time cost, each approach with computed success chance/points and availability, and Present Argument. It dispatches `PRESENT_ARGUMENT`, refreshes after each argument with result feedback (toast/audio), closes to the world on dismissal, and is replaced by the Jail screen on a jailed verdict. Escape/P/I/Tab and saving are blocked; no new global hotkey or precedence rule is added.

**Saving during encounter/jail/court and playtime:**
- Manual saves are blocked in `policeEncounter`, `jailed`, and `court`; `canSave(state)` returns true only when `status === 'playing'`.
- No save is taken inside an encounter, jail booking, or trial, so deterministic bribe/argument rolls cannot be reload-scummed. Autosave runs only after any valid domain command increments `clock.day` and ends in `playing` (see §10.2), including `PAY_BAIL`/`SERVE_JAIL_TIME` releases or a court dismissal that advance into a new day. Booking and jailed verdicts never autosave. Playtime accumulation pauses while `jailed`, `court`, on the title, or hidden.

### 7.6 Charity and reputation rule

- Donation `amount` must be a positive integer (whole dollars), finite, `<= money`, and `>= charity.minDonation`. Otherwise validation fails with no state/RNG change.
- Heat reduction and reputation gain are integer formulas:

```text
heatReduced = min(heat, floor(amount / charity.moneyPerHeatPoint))
reputationGained = min(
  balance.maxReputation - reputation,
  floor(amount / charity.moneyPerReputationPoint)
)
```

- With defaults (`moneyPerHeatPoint = 1`, `moneyPerReputationPoint = 5`, `minDonation = 5`): donating `25` reduces heat by `25`, increases reputation by `5`, adds `25` to `stats.totalDonated`, costs `25` money, advances clock by `charityTimeCostMinutes`, and emits `CharityDonated`, `MoneyChanged`, `ReputationChanged`, `HeatChanged`, `ClockAdvanced`.
- Because of floor arithmetic, splitting a sum into multiple donations never yields more heat reduction or reputation than donating the sum at once: `floor(a/d) + floor(b/d) <= floor((a+b)/d)`. Example: two `$5` donations give `-10` heat and `+2` reputation; one `$10` donation gives `-10` heat and `+2` reputation. Strict subadditivity case: two `$8` donations give `-16` heat and `+2` reputation (`1 + 1`), while one `$16` donation gives `-16` heat and `+3` reputation (`floor(16 / 5) = 3`). Donating `$1` is rejected by `minDonation`.
- Reputation is an integer clamped to `0..100`. In the vertical slice it is tracked and displayed but does not alter prices or NPC trust; future content may use it.

### 7.7 District travel rule

- `TRAVEL_TO_DISTRICT` is valid only while `status === 'playing'`; `policeEncounter`/`jailed`/`court` gates block it like all other run actions. It also rejects unknown district IDs and the current district without changing state, clock, RNG, or visited flags.
- Valid travel clones state, sets `player.districtId` to the target, clears any active `player.interiorId`, moves the player to the district's `spawnPoint`, sets facing `down`, sets `districts[target].visited = true`, and advances the clock by `balance.travelTimeCostMinutes` (default `30`, nonnegative integer, validated by content validation). It emits `DistrictTraveled` followed by `ClockAdvanced`, consumes no RNG draws, and changes no money, heat, reputation, inventory, or NPC/channel runtime values.
- Valid `ENTER_BUILDING`/`EXIT_BUILDING` clone state, validate status/known building/current district/interior presence, update `player.interiorId`/position/facing as described in §7.1, emit `BuildingEntered`/`BuildingExited`, and consume no time, RNG, money, heat, inventory, or stats. Invalid commands return unchanged state with `INVALID_STATUS`, `UNKNOWN_BUILDING`, `WRONG_DISTRICT`, `ALREADY_INSIDE`, or `NOT_INSIDE`.
- Travel crossing midnight rolls over days normally and therefore triggers the existing day-rollover autosave when playing; eligible hour-boundary passive heat decay also runs after handler/upkeep events when travel stays `playing`. Travel is a domain command, so replay determinism and save/load restoration include it. Gameplay rules stay in core/UI; the world layer only renders the active district and forwards interaction IDs.

### 7.8 Passive sales channels, upkeep, and capacity

- Channel content order is deterministic: `street`, `internet`, `home`, `car`. `street` is active and unlocked by default; the three passive channels start locked with `{ unlocked: false, salesCompleted: 0 }`.
- `UNLOCK_CHANNEL` is playing-only. Validation resolves a known channel (`UNKNOWN_CHANNEL`), rejects already-unlocked channels (`CHANNEL_ALREADY_UNLOCKED`), and evaluates all requirements all-or-nothing (`REQUIREMENTS_NOT_MET`): money requirements sum and must be affordable then deducted; item requirements are aggregated per item and consumed; skill requirements check current rank without consuming ranks. On success the channel runtime becomes `unlocked: true`, no time or RNG is consumed, and events are `ChannelUnlocked`, then `MoneyChanged` if money was spent, then `InventoryChanged` per consumed item. Invalid commands leave state/clock/RNG/events unchanged.
- `RUN_PASSIVE_SALE` (`{ channelId, candyId, quantity }`) is playing-only and validates positive integer quantity (`INVALID_QUANTITY`), resolves content before stock checks (`UNKNOWN_CONTENT`), requires a passive channel (`CHANNEL_NOT_PASSIVE`), requires unlocked state (`CHANNEL_LOCKED`), and checks owned stock (`OUT_OF_STOCK`/`INSUFFICIENT_STOCK`). Invalid commands leave state/clock/RNG/events unchanged.
- Passive preview formula (no NPC, no trust, no tag affinity):
  - `unitPrice = max(1, round(candy.basePrice * district.priceMultiplier * channel.priceMultiplier))`; `totalProceeds = unitPrice * quantity`.
  - `successChance = clamp(baseSaleSuccess + district.demandBonus + channel.successBonus + skillBonus - heat * heatPenaltyPerHeatPoint - max(0, quantity - 1) * quantityPenaltyPerUnit, minSuccessChance, maxSuccessChance)`.
  - `perUnitRisk = candy.baseRisk * channel.riskMultiplier * district.riskMultiplier`; `successRiskAdded`/`rejectedRiskAdded` use the existing `calculateRiskAdded` and `rejectedSaleRiskMultiplier`.
- A valid order consumes exactly one seeded RNG draw for the whole quantity. Success removes stock, adds proceeds, applies risk (potentially triggering a police encounter), increments `stats.salesCompleted`, `stats.totalEarned`, `channels[channelId].salesCompleted`, sets `flags.firstSaleCompleted`, awards flat `xpPerSuccessfulSale` with level-ups (no extra RNG), advances time by `passiveSaleTimeCostMinutes` (20), and emits `PassiveSaleCompleted`, `InventoryChanged`, `MoneyChanged`, `HeatChanged`, progression events, `ClockAdvanced`, then `PoliceEncounterStarted` if triggered. Rejection keeps stock/money/XP/level unchanged, increments `stats.salesRejected`, applies rejected risk, advances time, and emits `PassiveSaleRejected`, `NotificationRaised` (`code: 'PASSIVE_SALE_REJECTED'`), `HeatChanged`, `ClockAdvanced`, then encounter if triggered.
- **Daily upkeep:** after any successful domain command whose result status remains `playing` and whose `clock.day` is greater than the pre-command day, `applyDailyUpkeep` runs in `transition` for each elapsed day. Iterating channels in content order, each unlocked channel with `upkeepCostPerDay > 0` pays from money when affordable (`UpkeepCharged { channelId, amount, money }`) or becomes locked when unaffordable (`ChannelLocked { channelId, reason: 'Unpaid upkeep.' }`). If any upkeep was paid across the elapsed days, one aggregate `MoneyChanged` with the net negative delta is appended after handler events (which end with `ClockAdvanced`). Upkeep consumes no RNG or extra time and is skipped for invalid commands, frame-sync commands, and commands ending in `policeEncounter` or `jailed` (matching autosave eligibility). Jail booking (ending `jailed`) never charges upkeep, but `PAY_BAIL`/`SERVE_JAIL_TIME` releases that end in `playing` after a day rollover charge upkeep for elapsed days in content order and may autosave; passive heat decay runs after upkeep and is skipped for those releases because they started in `jailed`. An unaffordable channel can be unlocked again later by paying its unlock requirements.
- **Capacity:** `getInventoryCapacity(state, content) = balance.maxInventoryPerItem + sum(capacityBonus ?? 0 for unlocked channels)`; `BUY_CANDY_STOCK` enforces this cap. Loaded-state validation accepts inventory quantities up to `getMaxPossibleInventoryCapacity(content) = balance.maxInventoryPerItem + sum(capacityBonus ?? 0 for all channels)` (60 with shipped content) so a repossessed channel never invalidates a save. New games start at base cap `30` because no passive channel is unlocked by default.

### 7.9 Progression and skill learning rules

- New games start at level `1`, XP `0`, skill points `0`, empty skills. `player.xp` is current-level progress; at level `L`, the threshold to reach `L + 1` is `xpPerLevel * L` (default `100 * L`). `applyXpGain` adds the integer award and loops while `xp >= threshold`, subtracting the threshold, incrementing `level`, incrementing `skillPoints`, and counting the level-up; the remainder carries forward and one award can trigger multiple level-ups.
- Successful `SELL_CANDY` awards flat `balance.xpPerSuccessfulSale` (default `20`) once per successful sale regardless of quantity, with no additional RNG draw. Rejected and invalid sales award no XP. Successful sale events append `XpGained { amount, xp, level }` (post-award values, emitted when `amount > 0`) then one `LevelUp { level, skillPoints }` per level gained in ascending order, before `ClockAdvanced`.
- `LEARN_SKILL` (`{ skillId }`) validates in order: `status === 'playing'`, known skill string, current rank (`player.skills[skillId] ?? 0`) `< maxRank`, and `skillPoints >= 1`. Invalid commands return an error with unchanged state/clock/RNG/events. Valid learning clones state, spends one skill point, sets rank to `currentRank + 1`, advances the clock by `learnSkillTimeCostMinutes` (default `15`, with day rollover and existing day-rollover autosave), consumes no RNG, and emits `SkillLearned { skillId, rank, skillPoints }` then `ClockAdvanced`; because it starts and ends in `playing`, an hour-boundary passive heat decay can follow after `ClockAdvanced`/upkeep (no RNG).
- Existing `calculateSkillSuccessBonus` sums `rank * saleSuccessBonusPerRank` for learned skills and feeds the sale preview `skillBonus` and `successChance` (clamped to `minSuccessChance..maxSuccessChance`), so learning a skill immediately updates sale previews. Loaded-state validation rejects unknown skill IDs, ranks outside `0..maxRank`, and `player.xp >= xpPerLevel * level` (when level/xp/balance are otherwise valid); no save schema bump is required.

---

## 8. Simulation systems

| System | Responsibility |
|---|---|
| Inventory | Item quantities, stacking, add/remove operations, supplier purchase validation, insufficient-stock errors |
| Economy | Prices, district/channel/NPC modifiers, demand, integer currency |
| Sales | Sale offers, all-or-nothing seeded outcome, quantity validation, outcomes, sales stats |
| Restock | Supplier stock purchases, cost/stock-cap validation, time cost |
| Risk | Heat changes, clamping, risk sources, deterministic action-time passive decay (`HeatDecayed`/`HeatChanged`) |
| Police | Threshold detection from any risk source, encounter state, encounter bribe/surrender resolution |
| Justice | Proactive `BRIBE_POLICE`, jail booking/confiscation (`jailed`/`jail`), deterministic `PAY_BAIL`/`SERVE_JAIL_TIME`, and justice events |
| Charity / Reputation | Integer-scaled charity formula, bounded reputation, future trust effects |
| Channels | Unlock requirements and costs, channel-specific price/risk/success modifiers, passive order previews, daily upkeep/locking, capacity bonuses |
| Progression | XP/level thresholds, skill points, deterministic `LEARN_SKILL`, skill bonus, and progression events; stats remain reserved |
| Time | Action-based day/minute advancement and rollover |
| Travel | Deterministic district travel validation, spawn placement, visited flag, travel time cost, clearing interior state, events |
| Buildings | Deterministic building enter/exit validation, interior placement/exterior return, `BuildingEntered`/`BuildingExited` events |
| NPC | Relationship, trust/preferences, interaction counts, future schedules |
| Save | Envelope serialization, slot metadata, validation, migrations, import/export, corrupt-slot isolation |
| Content | Lookup and validation of immutable definitions, balance, and map marker references |

Systems are small functions/modules rather than one large `GameState` class. The engine facade composes them, but business rules are testable without Phaser or the DOM.

---

## 9. Phaser presentation and canvas UI

### 9.1 Scenes

- **BootScene:** Configure pixel rendering, WebGL checks, and generate any required placeholder textures (including the `tileset-16` texture matching the Tiled contract).
- **PreloadScene:** Loads every configured district Tiled map (`queueDistrictMaps`) and every building interior Tiled map (`queueInteriorMaps`) via the pure relative URL helper (`assets/maps/<tilemapKey>.tmj`, never leading-slash `/assets/...`) plus the bitmap font (`tileset-16` runtime texture via Boot) using relative asset URLs; show a loading bar.
- **MainMenuScene:** Title screen with New Game, Continue, and Load Game (no settings placeholder in the slice). This provides the first user gesture needed to unlock audio. New Game reads `?seed=<value>` when present (and a dev-only canvas seed input is shown when `import.meta.env.DEV`).
- **WorldScene:** Builds/rebuilds the active location from state/content via pure `buildDistrictWorld` (district tilemap, player, NPCs, supplier, charity, collision, interaction targets including city-object/building targets with content prompts but no separate entity sprites, camera bounds) or `buildInteriorWorld` when `player.interiorId` is set (interior tilemap, collision, single exit target, interior bounds, no entities). On new game, load, travel, enter, or exit it disposes prior map layers/entities/controllers/subscriptions, creates destination entities/targets/prompts, sets camera bounds, and emits interaction prompt changes (`candyland:prompt-changed`) for the HUD; the prompt is drawn by the HUD, not world-space text. It reloads when either `districtId` or `interiorId` differs from the active location and re-syncs on scene resume.
- **UIScene:** Runs above `WorldScene` and owns the HUD, dialogue, menus, modals (including City Map, Skills, Channels, Bribe, Jail, Court, and city-object inspect/rest), toasts, and save/load screens. Activating an `object` world target opens `CityObjectScreen` as a `cityObject` modal keyed by object ID: `inspect` objects offer Close only; `rest` objects show the clock preview and dispatch `REST_OR_ADVANCE_TIME`, closing on success with a toast/confirm tone and inline errors on failure while staying open. Escape closes only the `cityObject` modal back to the world with no new global hotkey. Activating a `building` world target dispatches `ENTER_BUILDING`; activating an interior `exit` target dispatches `EXIT_BUILDING`; errors show an error toast and `BuildingEntered`/`BuildingExited` show info toasts with confirm/cancel tones while `WorldScene` reloads the target map. HUD `selectHudStatus` displays the building name while inside and the exterior district name otherwise. After successful travel dispatch it closes City Map and Pause only on success and refreshes both HUD and world; on rejection it keeps the map open with a readable error. Travel feedback adds a toast and confirm tone. The pause-menu Skills screen uses `selectSkillsView` and dispatches `LEARN_SKILL`; on success it stays open and refreshes (toast/audio via `SkillLearned`/`LevelUp` events), and on failure it stays open with an inline error. The pause-menu Channels screen uses `selectChannelsView`/`selectChannelOrderView` and dispatches `UNLOCK_CHANNEL`/`RUN_PASSIVE_SALE`; it stays open and refreshes on success and shows inline errors on failure. The pause-menu Bribe screen uses `selectProactiveBribeView` and dispatches `BRIBE_POLICE`; it stays open and refreshes on success/failure outcomes that remain `playing`, shows inline outcomes/errors, and Escape closes only Bribe back to Pause; a failed proactive bribe that starts `policeEncounter` lets `syncStatusScreens` clear modals and open the police screen. `syncStatusScreens` replaces open modals with the police screen for `policeEncounter`, the non-dismissible Jail screen for `jailed`, or the non-dismissible Court screen for `court` after any order, upkeep/rollover, proactive bribe, trial request/argument/verdict, or load/import transition; when bail/serve or a trial dismissal resolves to `playing`, it closes the modal and returns world control. On the Jail screen, Request Trial dispatches `REQUEST_TRIAL`; on the Court screen, Present Argument dispatches `PRESENT_ARGUMENT` with the selected approach, refreshes in place after non-final arguments, closes on dismissal, and transitions to Jail on a jailed verdict. Channel events (`ChannelUnlocked`, `ChannelLocked`, `UpkeepCharged`, `PassiveSaleCompleted`, `PassiveSaleRejected`), heat/justice/trial events (`HeatDecayed` optional info/tone, `ProactiveBribeAccepted`/`ProactiveBribeRejected`, `JailBooked`, `BailPaid`, `JailTimeServed`, `TrialRequested`/`TrialArgumentPresented`/`TrialVerdictReached`), and existing events map to toasts/audio. `currentInputContext` treats `jail`/`court`/`bribe` as blocked/modal contexts appropriately and world input remains blocked while `jailed` or `court`.

The UI scene must not duplicate simulation rules. It renders view models and dispatches commands/session operations.

The bootstrap checks for WebGL support before creating the game. With Phaser 4.3, the game uses `Phaser.WEBGL` explicitly; if unavailable, the app shows an accessible DOM message explaining that WebGL is required. MVP avoids WebGL-only mask/filter APIs (no `Filter` or `GeometryMask` usage).

### 9.2 Bridge and store

`GameStore` owns the current `GameState` and exposes:

- `getState()`
- `hasActiveSession()`
- `subscribe(listener)` — domain-state listeners
- `select<T>(selector, listener, equals?)` — selector subscriptions using `Object.is` by default and a shallow-equality helper for view models
- `dispatch(command)` — pure domain/frame commands
- `flushPlayerTransform()` — synchronously commits the latest player position/facing into state before reading for save, interaction, pause, or scene shutdown
- Session delegation: `newGame(seed)`, `continue()`, `save(slotId)`, `load(slotId)`, `deleteSave(slotId)`, `exportSave(slotId)`, `importSave(json, targetSlotId)`, `listSlots()`, `exportActiveSession()`, `recordPlaytime(ms)`, `getPlaytimeMs()`, `canSave()`, and `getLastAutosaveError()`

`PhaserEventBridge` converts core events into Phaser scene events or direct UI callbacks. Scenes and UI components must not mutate `state` directly.

Performance requirement: walking/movement (`SYNC_PLAYER_TRANSFORM`) must not re-render HUD or static panels. Selector subscriptions with equality checks ensure listeners only run when their selected view model changes. `GameStore`/the session facade invokes `flushPlayerTransform()` synchronously before `save`, interaction activation (`INTERACT`), pause entry, and scene shutdown so a save immediately after stopping movement stores the exact final coordinate. `PhaserEventBridge` forwards core events and interaction activations as `candyland:core-event` / `candyland:core:<EventType>` and `candyland:interaction-activated` scene events; `candyland:prompt-changed` forwards interaction prompt text to the HUD; `candyland:input-blocked-changed` synchronizes modal input blocking.

### 9.3 Canvas UI toolkit

The first version builds a small reusable toolkit instead of creating every menu ad hoc:

- `Panel` with nine-slice or simple pixel borders
- `Button` with mouse, hover, focus, and keyboard activation
- `Label` and bitmap-font typography helpers
- `ProgressBar` for heat, XP, and health-like meters
- `QuantitySelector`
- `ListView` for inventory, save slots, dialogue choices, City Map district rows (current/visited badges, disabled current district), Skills rows (rank/bonus/status badges), and Channels rows (active/locked/owned badges); Bribe, Jail, Court, and City Object screens use buttons/labels plus availability, clock preview, approach grids, and inline message text
- `Modal` with focus trapping and input blocking on a modal stack (`src/ui/ModalStack.ts` stores previous focus tokens so closing a modal restores focus to the control/screen underneath)
- `Toast` plus the pure `ToastQueue` presenter for transient feedback
- `TextInput` canvas field for numeric charity entry and the DEV-only seed override
- Tabs for future inventory/skills/map categories

The theme centralizes palette colors, bitmap font key/sizes, border thickness, spacing scale, focus outline, and disabled/error/success states.

**File picker contract (`src/platform/browser/read-file.ts`):** Canvas UI cannot open an OS file picker directly. The adapter maintains a hidden `<input type="file" accept="application/json,.json">` in the DOM and `click()`s it synchronously inside the trusted pointer/key handler that selects Import (delayed/async invocation is blocked by Safari/Firefox). It clears `input.value` after selection or cancel so re-importing the same file fires `change`, resolves a typed result, and restores focus to the Import control/screen after the dialog closes.

**Fonts:** Use a bitmap font (`.fnt` + `.png`) loaded in `PreloadScene`; all canvas text uses bitmap fonts, so drawing never races against `document.fonts.ready`. If a future web font is used, await `document.fonts.ready` before creating canvas text.

### 9.4 Input and navigation

- Movement: WASD and arrow keys
- Interact/confirm: `E`, `Enter`, or `Space`
- Cancel/close: `Escape`
- Inventory: `I` (primary) or `Tab`
- Pause: `Escape` when no modal is open, or `P`
- Mouse: clickable UI, dialogue choices, and interaction prompts

**Modal precedence table:**

| Context | `Escape` | `Enter`/`E`/`Space` | `P` | `I`/`Tab` |
|---|---|---|---|---|
| Top non-blocking modal/dialogue open (dialogue, sale, inventory, supplier, charity, save/load, City Map, Skills, Channels, Bribe, City Object) | Close/cancel top modal (skips dialogue actions); City Map/Skills/Channels/Bribe Escape returns to Pause; City Object Escape returns to the world | Activate focused control / confirm | Ignored (never opens Pause over another modal) | Ignored |
| Pause menu open | Close pause and resume | Activate focused control | Close pause and resume | Ignored |
| Police encounter modal open | Ignored (must resolve via Bribe or Accept Arrest; never opens Pause) | Activate focused control (Bribe/Accept Arrest) | Ignored | Ignored |
| No modal, `status === 'playing'` | Open pause menu | World Interact | Open pause menu | Toggle inventory screen |
| Title screen | Ignored | Activate focused title action | Ignored | Ignored |
| Jail screen (`status === 'jailed'`) | Ignored (non-dismissible) | Activate focused jail action (Pay Bail/Serve Time/Request Trial/Load Game/New Game) | Ignored | Ignored |
| Court screen (`status === 'court'`) | Ignored (non-dismissible) | Select focused approach / activate Present Argument | Ignored | Ignored |

- Pressing `Escape` closes the topmost non-blocking modal first; Pause opens only when the modal stack is empty and `status === 'playing'`, and Pause itself closes on `Escape`. City Map, Skills, Channels, and Bribe are `cityMap`/`skills`/`channels`/`bribe` modals pushed on top of Pause from pause-menu buttons; `Escape` closes only the submenu/popup back to Pause, and no new global hotkey or input-precedence rule is added. City Object is a `cityObject` modal pushed from world interaction while `playing`; `Escape` closes only that modal back to the world, and no new global hotkey or input-precedence rule is added. Bribe is pushed over `pause`; a proactive-bribe failure that starts `policeEncounter` clears the modal stack and opens the police screen. The pause panel has nine buttons in order (`Resume`, `City Map`, `Skills`, `Channels`, `Bribe`, `Save Game`, `Load Game`, `Sound`, `Return to Title`) laid out inside `640×360` with `PAUSE_MENU_BUTTON_COUNT = 9` and no overlap; screens use selector/layout helpers rather than hardcoded coordinates. `Escape` never dismisses the police encounter, Jail screen, or Court screen, and world actions/saving remain blocked while `jailed` or `court`. `REQUEST_TRIAL` replaces Jail with the non-dismissible `court` modal; a court dismissal closes back to the world and a jailed verdict replaces Court with Jail, with no new global hotkey or precedence rule.
- `P` opens or closes Pause only with an empty modal stack in `playing`; it is ignored in dialogue, all other modals, `policeEncounter`, `jailed`, `court`, and title.
- `I`/`Tab` toggles the inventory screen only while `status === 'playing'` with no blocking modal; it is ignored inside dialogue, all other modals, `policeEncounter`, `jailed`, `court`, and title.
- Action keys are edge-triggered (`JustDown`) and consumed by the active context. After a modal/dialogue closes, a short input suppression (`150 ms` or until key-up) prevents the closing key press from re-triggering world Interact on a nearby NPC.
- `preventDefault()` is applied to game keys (`Arrow*`, `Space`, `Tab`, and other handled keys) so `Tab` does not traverse browser focus and arrows/space do not scroll the page.
- Held keys are cleared on `window.blur`, on `document.visibilitychange` when hidden, and when opening the native file picker, so keys do not stick after Alt-Tab or dialogs.
- Movement is 8-direction. Diagonal velocity is normalized by `1 / √2` so diagonal speed equals cardinal speed. Facing uses 4 directions: if any horizontal input is held, facing is `left`/`right` from the horizontal component (horizontal priority on diagonals); otherwise `up`/`down`.
- When any modal is open, world movement and interaction input is disabled. The UI toolkit maintains a modal stack and returns focus to the previously focused control when a modal closes.

### 9.5 Visual presentation

- Use nearest-neighbor texture filtering (`pixelArt: true`, `antialias: false`, `roundPixels: true`) for pixel art.
- **Logical canvas resolution:** `640×360` (16:9). The world camera uses `2×` zoom, giving a `320×180` logical pixel-art world view; UI renders at native `640×360` logical units. Phaser Scale `FIT`/`CENTER_BOTH` fits the canvas into the full-viewport `#game-root`, so at `1280×720` the canvas scales exactly `2×`, and at `1920×1080` exactly `3×`; other viewports use aspect-preserving fit with letterboxing. All MVP screens—including the nine-button pause menu, Bribe screen, Jail screen (five actions), Court screen, Skills, Channels, and City Object screen—are laid out to fit within `640×360` without scrolling, clipping, or overlap (automated layout contract in `tests/ui/font-layout.test.ts`; visual verification at `1280×720`/`1920×1080` is part of the pending host/manual QA pass).
- Bitmap pixel font (`.fnt` + `.png`) for headings, HUD, dialogue, and menu text; `public/assets/fonts/candyland.fnt` is an XML-format AngelCode descriptor (Phaser 4's bitmap-font loader parses XML) pointing at `candyland.png`, preloaded in `PreloadScene` via relative URLs before any labels are created. Consistent 16-bit palette and pixel-bordered panels (see `src/ui/theme/`).
- Placeholder shapes/colored rectangles are acceptable until final art is available.
- Avoid Phaser 4 deprecated Canvas rendering, `GeometryMask`, and `Filter` in the MVP.

---

## 10. Persistence

### 10.1 Storage port

The port lives in `src/core/ports/SaveStorage.ts`; browser/test implementations live in `src/platform/storage/`.

```ts
interface SaveStorage {
  listSlots(): Promise<SaveSlotMetadata[]>;
  read(slotId: SaveSlotId): Promise<SaveEnvelope | null>;
  write(slotId: SaveSlotId, save: SaveEnvelope): Promise<void>;
  delete(slotId: SaveSlotId): Promise<void>;
}

interface SaveSlotMetadata {
  slotId: SaveSlotId;
  kind: 'manual' | 'autosave';
  exists: boolean;
  corrupt: boolean;
  error?: string;
  saveId?: string;
  schemaVersion?: number;
  contentVersion?: string;
  savedAt?: string;
  playtimeMs?: number;
  summary?: {
    day: number;
    money: number;
    heat: number;
    districtName: string;
  };
}
```

Fixed slot inventory: `slot-1`, `slot-2`, `slot-3` (manual) and `autosave`.

- `listSlots()` always returns an entry for each fixed slot. A corrupt/unparseable stored slot is reported as `{ exists: true, corrupt: true, error }` and never prevents other slots from listing.
- `read()` returns `null` for an empty slot and rejects/throwing a typed storage error for a corrupt slot.
- Storage failures use typed error codes (`unavailable`, `quota`, `corrupt`, `io`) so the UI can show readable messages. A failed write must not alter an existing slot as observed by subsequent reads.
- The first implementations are `LocalStorageSaveStorage` (namespaced keys, e.g. `candyland:save:<slotId>`) and `InMemorySaveStorage` for tests.
- The browser adapter reads each of the four fixed keys independently inside per-slot `try/catch`; no separate metadata index can drift out of sync.
- An `IndexedDbSaveStorage` can be added later behind the same port.

### 10.2 Save manager and session behavior

- **Can save:** `canSave(state)` is true only when `status === 'playing'`. Manual save is blocked in `policeEncounter`, `jailed`, and `court`.
- **Manual save:** writes envelope to selected manual slot. If the slot is occupied, the UI requires explicit overwrite confirmation; the saved envelope gets a new `saveId`, current `savedAt`, and accumulated `playtimeMs`; stored saves use schema version `6` and content version `1.7.0`.
- **Autosave:** after any valid domain command (for example `REST_OR_ADVANCE_TIME`, a sale, passive order, restock, donation, successful bribe, `BRIBE_POLICE` success, valid district travel, valid `LEARN_SKILL`, a `PAY_BAIL`/`SERVE_JAIL_TIME` release that advances into a new day, or a court dismissal that advances into a new day) increments `clock.day` and ends in `status === 'playing'`, `GameSession` writes the post-command state (including any upkeep deductions/locks) to the dedicated `autosave` slot. Autosave never overwrites manual slots, never runs in `policeEncounter`/`jailed`/`court`, and never runs on jail booking or jailed verdicts.
- **Load:** reads, validates, migrates if supported, validates content references (including unknown skill IDs, out-of-range skill ranks, XP at/above the current level threshold, inventory above total possible channel capacity, `jailed`/`jail` invariants: `jail` present iff `jailed`, integer `releaseDay >= clock.day` and `>= 1`, nonnegative integer `bailAmount`, boolean `trialUsed`; `court`/`trial` invariants: `trial` present iff `court`, round `1..rounds`, nonnegative integer persuasion, unique known `usedApproachIds` with length `round - 1`, release day `>= 1`, nonnegative bail, mutual exclusion with `jail`; and `player.interiorId` known/matching exterior district), sanitizes position (out-of-bounds/solid exterior → district spawn fallback; invalid interior → building `interiorSpawn` fallback), restores state/progression/jail/interior/accumulated playtime, and emits `GameLoaded`. Unknown/invalid content IDs or malformed state are rejected with a user-facing error and leave the current session/storage untouched.
- **Delete:** deletes a slot after explicit confirmation; other slots are unaffected.
- **Continue:** selects the most recent valid save across all fixed slots by highest `savedAt`; corrupt/invalid slots are ignored. Ties on equal `savedAt` are broken deterministically by slot priority `slot-1` > `slot-2` > `slot-3` > `autosave`. If no valid save exists, Continue is disabled/shows an empty-state message.
- **Export:** exports the selected slot's envelope JSON as a file download using relative/browser APIs; no server involved. Slot-backed export requires readable storage; exporting the active in-memory session envelope remains available when storage is unavailable (see below).
- **Import:** validates and migrates the JSON before writing. Invalid/malformed/unsupported files show an error and never overwrite existing saves. The selected target manual slot overrides `envelope.slotId`, while `saveId` is preserved. If no empty manual slot exists, the player must choose a slot and confirm overwrite; importing into `autosave` is not allowed.
- **Corrupt slots:** listed with an error badge, cannot be loaded, and can be deleted or overwritten after confirmation.
- **Storage unavailable/quota:** Quota failures surface a readable error and preserve existing slots. When storage is unavailable, slot listing, reading, writing, deleting, and slot-backed import/export fail with a typed `unavailable` error; the save/load screen shows a readable warning with slot actions disabled, existing storage contents remain untouched, and the app remains usable for unsaved play. Import requires storage to write a target slot and is unavailable until storage returns. Exporting the active in-memory session envelope (a separate action available while a session is active, using the session's current state and generated metadata with `slot-1` as fallback `slotId`) remains available because it does not require storage.
- **Playtime:** `GameSession` tracks visible active play time while `playing` (paused on the title, hidden tab, `jailed`, and `court`) and adds it to loaded `playtimeMs`; saves persist the total.

### 10.3 Migrations

`schemaVersion` lives on the save envelope only. Each migration transforms version `n` to `n + 1` atomically for envelope metadata and state, with a test from the previous version. Unsupported future versions are rejected without modifying the stored save. During early development, breaking save changes are expected, but the migration mechanism exists from the first persisted format.

**Schema v2 (`add-city-districts`):** `migrateV1ToV2` (registered in `defaultMigrationRegistry` from `1`) clones the envelope, backfills missing runtime entries for every content district (`{ visited: false }`), NPC (`{ relationship: 0, interactions: 0 }`), and channel (`{ unlocked: definition.unlockedByDefault, salesCompleted: 0 }`) while preserving all existing entries/progress/RNG and leaving unknown entries for post-migration validation to reject.

**Schema v3 (`add-passive-sales-channels`):** Migration functions receive a `MigrationContext` containing the active `ContentRegistry`, and `SaveManager` passes its injected content on both load and import. The default `2 -> 3` migration (`migrateV2ToV3`, registered from `2`) clones the envelope, adds `{ unlocked: definition.unlockedByDefault, salesCompleted: 0 }` for every active-content channel missing from `state.channels` (so schema v2 saves gain locked `internet`/`home`/`car` while existing channel entries are preserved), keeps unknown entries for validation rejection, preserves `contentVersion`/progress/RNG/envelope metadata, and sets `schemaVersion` to `3`. Schema v1 saves migrate through `1 -> 2 -> 3 -> 4 -> 5 -> 6` today.

**Schema v4 (`add-heat-justice-mechanics`):** Schema v4 introduced `CURRENT_SCHEMA_VERSION` `4` at that change. `migrateV3ToV4(envelope, context)` is registered from `3`, requires `context.content` for `balance.jail` (throwing `SaveError('migration-missing', ...)` if absent), clones the envelope/state, and converts any schema v3 `status === 'arrested'` state via deterministic booking using the active content balance: set `status = 'jailed'`, set `jail = { releaseDay: clock.day + jail.sentenceDays, bailAmount: jail.bailCost }` (later `5 -> 6` adds the mandatory `trialUsed: false` flag), apply floor-percent money and candy confiscation in content item order (removing zero stacks), and clamp heat to `jail.heatAfterBooking`; preserve RNG, `contentVersion`, envelope metadata, and progress with no clock advance or RNG draw. Legacy states with malformed fields needed for booking are left untouched for post-migration validation to reject rather than throwing unexpectedly. For `playing` and `policeEncounter` states, preserve state/progress unchanged and do not add `jail`; preserve unknown runtime entries so post-migration validation still rejects; set `schemaVersion = 4`. Schema v1/v2 saves chain through `1 -> 2 -> 3 -> 4 -> 5 -> 6`, and schema v3 playing/encounter saves pass through `3 -> 4 -> 5 -> 6` with no `jail` field. `SaveEnvelope` remains the sole owner of `schemaVersion`; `GameState` has no `schemaVersion`. Imports migrate then validate before writing the target slot; legacy exports preserve raw stored envelope data and stored saves are untouched until a new save; active-session export and new saves emit schema version `6` / content version `1.7.0`. Old-schema `listSlots` metadata still reports the stored schema version before load migration.

**Schema v5 (`add-enterable-buildings`):** `migrateV4ToV5(envelope)` is registered from `4`, clones the envelope/player/state, preserves all schema v4 fields/progress/RNG/contentVersion/envelope metadata, and sets `schemaVersion = 5`; it does not add `player.interiorId`, so legacy saves load outside buildings. Schema v1/v2/v3 saves chain through `1 -> 2 -> 3 -> 4 -> 5 -> 6`; schema v4 saves pass through `4 -> 5 -> 6`; post-migration validation accepts optional `player.interiorId` only when it names a known building whose `districtId` matches `player.districtId`, and load sanitization resets invalid interior positions to the building `interiorSpawn` with `POSITION_RESET`.

**Schema v6 (`add-court-trial`):** `CURRENT_SCHEMA_VERSION` is `6`. `migrateV5ToV6(envelope)` is registered from `5`, clones the envelope/player/state, and adds `trialUsed: false` only when `status === 'jailed'` and `jail` is an object without touching other fields (existing `jail.trialUsed` and non-jailed states are preserved unchanged); progress/RNG/contentVersion/envelope metadata and unknown entries are preserved for validation. Schema v1/v2/v3/v4 saves chain through `1 -> 2 -> 3 -> 4 -> 5 -> 6` (and `2->3->4->5->6`, `3->4->5->6`, `4->5->6` respectively), while schema v5 states pass through `5 -> 6`. Post-migration validation requires `jail` present iff `jailed` with boolean `trialUsed`, and `trial` present iff `court` with valid round/persuasion/used approaches/release/bail and mutual exclusion with `jail`; new saves emit schema `6`/content `1.7.0` and stored raw saves remain untouched until a new save.

---

## 11. Browser platform and non-functional requirements

### Performance

- Target 60 FPS on current desktop Chromium and Firefox for the vertical slice.
- Core command processing for MVP actions should take less than 1 ms in normal cases.
- Save/load for MVP-sized state should complete within 100 ms.
- Avoid per-frame allocations in hot movement/render paths where practical.
- Selector-based subscriptions must prevent HUD/menu re-renders on walking/transform sync.

### Compatibility and deployment

- Support current evergreen Chrome, Edge, Firefox, and Safari.
- Phaser 4.3 uses `Phaser.WEBGL`; bootstrap verifies WebGL and shows an explicit DOM message if unavailable. If Phaser 4 has a blocking compatibility or typing issue, the fallback is the latest stable Phaser 3 release, with this spec updated accordingly.
- Vite config sets `base: './'` and all asset URLs are relative (`assets/...`, not `/assets/...`) so the build works under nested paths such as `/candyland/` and in itch.io iframes.
- Node floor is `>= 22.20.0` (`package.json` engines + `.nvmrc`). Dev/preview scripts bind `0.0.0.0` for the Docker environment.
- Startup content/map validation failures are handled before any Phaser game is constructed; `src/main.ts` renders an accessible DOM error screen with the issue list (`describeStartupError` in `src/platform/browser/startup-errors.ts`) and starts no playable session. WebGL unavailability still shows the separate explicit WebGL fallback.

### Browser behavior

- Clamp frame delta to avoid large jumps after stalls.
- Tab visibility pauses/suspends rendering, audio, and input timers and clears held keys. Gameplay time is action-based, so there is no real-time clock to pause; if real-time schedules are added later, they must enter via discrete fixed-step commands excluded from persisted logs.
- Start audio only after the first trusted user gesture on the title screen (New Game/Continue/click/key). Audio suspends when hidden and supports a session mute toggle; browsers without usable Web Audio fail silently without breaking gameplay.
- HTTP serving only; do not rely on opening `index.html` via `file://`.
- Compress JS and assets with the static host's gzip/Brotli support.
- File picker import follows the synchronous user-gesture contract in §9.3.

### Accessibility and usability

- All MVP actions must be keyboard-operable.
- Focus states must be clearly visible.
- Heat must not rely on color alone. The HUD displays the numeric heat value and a text label (see bands below).
- Bribe, Jail, and Court screens expose actionable controls, approach chances/points, and availability/blocked reasons as text, remain keyboard-operable, and use the same focus/trapping rules as other modals.
- **Heat label bands** (used by selectors and HUD): `0–24` → `Low`; `25–49` → `Watch`; `50–74` → `High`; `75–99` → `Critical`; `100` → `Bust`.
- Text must meet readable contrast against panels.
- Avoid rapid full-screen flashing.
- Full screen-reader support is not expected for canvas UI in the first slice. Startup/WebGL error fallbacks may use accessible DOM overlays.

---

## 12. Testing and verification

### Automated tests

**Core unit tests**

- Inventory add/remove, stacking, zero quantities, insufficient stock
- Supplier restock: sufficient/insufficient funds, stock cap, validation, time/events, `flags.metSupplier` set only on valid purchases
- Sale price rounding/integer outputs, success-chance clamping, tag affinity, heat penalty, skill bonus
- Progression helpers (thresholds, remainder carry, multiple level-ups, invalid inputs), flat sale XP on success only, rejected/invalid sale XP isolation, `LEARN_SKILL` validation/time/rollover/events/no RNG, and learned skill rank preview bonus
- Passive channel content/validation, `UNLOCK_CHANNEL` requirement aggregation/costs/errors, passive preview formula (unit price, success chance, risk, no NPC/tag terms, clamping, time cost), `RUN_PASSIVE_SALE` success/rejection/bulk/one-RNG/XP/level/encounter/invalid isolation, daily upkeep paid/locked/order/multi-day/playing-only guards, capacity helpers/restock/load maximum, and channel selectors/screen wiring
- All-or-nothing sale uses exactly one RNG draw; success/rejection state changes including `npc.interactions`/`relationship`, stats, channel sales count, and `flags.firstSaleCompleted`
- Zero-stock sale rejection and no state change
- Heat clamping at 0 and 100; heat label bands
- Police trigger from any heat-increasing action (including rejected sales and failed proactive bribes)
- Passive heat decay: hour-boundary decrement, clamp at 0, day-rollover ordering after upkeep (`HeatDecayed` then `HeatChanged`), non-playing/invalid/frame-sync/encounter/jail-start/jail-release guards, no RNG, deterministic replay, and save/load schedule preservation
- Proactive `BRIBE_POLICE`: success (money/heat/time/stats/events), failure (money kept/heat increase/time/stats/events), threshold-triggered encounter ordering (`ClockAdvanced` before `PoliceEncounterStarted`, no decay), invalid/non-playing/low-heat/unaffordable isolation, and one-RNG-draw accounting
- Encounter bribe success/failure/unaffordable; `ACCEPT_ARREST`; post-bribe heat `< 100`; no money deduction on failed encounter bribe; `stats.bribesAttempted`; booking on failure/accept with default and zero-percent confiscation, floor rounding, candy content order, heat clamp, post-advance release day, and event ordering
- Jail resolution: `PAY_BAIL` success/unaffordable/invalid status/time/events/no RNG; `SERVE_JAIL_TIME` day calculation, 0-day release, day-rollover upkeep/autosave/events/no RNG; all blocked jail commands (domain and frame-sync) reject unchanged; loaded-state `jailed`/`jail` invariant validation
- Court/trial content and logic: `balance.court`/`trialApproaches` validation invariants and reachability; `REQUEST_TRIAL` validity/one-shot/`trialUsed`/no-time/no-RNG; `PRESENT_ARGUMENT` chance formula with reputation scaling, one-RNG-draw accounting, used-approach rejection, non-final/final event order, all four verdicts, floor/ceil bail math, release-day clamping, jailed `trialUsed: true`, invalid isolation, day-rollover upkeep/autosave/dismissal rules, court-start decay guard, loaded-state `court`/`trial` invariants, and schema v5→v6/jailed-only migration chains
- Charity validation, integer formulas, strict split-donation scenario (`$8 + $8` gives +2 reputation vs `$16` gives +3; both reduce heat by 16), reputation clamp, `stats.totalDonated`
- Action-based clock advancement and day rollover (including `LEARN_SKILL` rollover/autosave eligibility and eligible passive decay)
- Deterministic `TRAVEL_TO_DISTRICT`: successful spawn/facing/visited/time/events, invalid unknown/same/blocked-status isolation, RNG isolation, time rollover, autosave eligibility, replay determinism, and save/load restoration in Uptown
- Autosave trigger from any valid command that increments `clock.day` while ending `playing` (including a non-rest sale, travel crossing midnight, jail release with upkeep, or a court dismissal crossing midnight), never in `policeEncounter`/`jailed`/`court`, and never on jail booking or jailed verdicts
- Save eligibility (blocked in encounter/jailed/court), Continue selection with timestamp tie-break, schema v1→v2→v3→v4→v5→v6 / v2→v3→v4→v5→v6 / v3→v4→v5→v6 / v4→v5→v6 / v5→v6 content-aware migrations on load and import (legacy arrested→jailed conversion with terms/confiscation/heat reset, playing/encounter preservation with no `jail`, real legacy fixture chain, backfill defaults, v4→v5 exterior preservation without adding `interiorId`, v5→v6 jailed-only `trialUsed: false` injection, preserved progress/RNG/contentVersion/saveId/envelope metadata/target slot, unknown-entry rejection), corrupt/future rejection, content/version validation, out-of-bounds exterior/interior position fallback
- Building/interior content and map checks (four shipped buildings, district `buildingIds`, marker placement/exterior-walkability/duplicate/missing/mismatch cases, `.tmj`/dataset parity, interior layer/tileset/bounds/empty-objects/walkable spawn/exit validation)
- Enterable building runtime checks (`ENTER_BUILDING`/`EXIT_BUILDING` success/invalid status/unknown/wrong-district/already-inside/not-inside/no-time/no-RNG/no-autosave, travel clearing interior, interior HUD name, interior-state validation/wrong-district/unknown, blocked interior position sanitization, save/load inside and legacy v4 migration)
- Shipped two-district content/map validation and Uptown rejection cases; map URL helper/preload list; pure district-world markers/collision/targets; City Map selector/HUD district updates
- Expanded city map checks (`44×26` downtown / `52×30` uptown 4–5× area, buildings/roads/parks/plazas/alleys tile variety and landmark GIDs, solid building/prop footprints, full walkable flood-fill connectivity from spawn, marker reachability, `.tmj`/dataset/script parity)
- Interactive city object content/validation (eight `inspect`/`rest` objects, district membership/duplicate/unknown/foreign references, empty fields, invalid actions, `cityObjects` array requirement), `object` marker extraction/validation (missing/unknown/foreign/duplicate/out-of-bounds rejection, adjacent-walkable approach, unchanged existing marker coordinates/order), world target prompts, interaction activation, pure selector inspect/rest/unknown/jailed views and clock preview, CityObject screen wiring/layout, and core rest reuse for 60-minute time/decay/upkeep/autosave with no RNG
- Shipped skill/balance validation, progression replay/save-load persistence with valid level-ups/learning, invalid progression save rejection, Skills selector and screen-state helpers (initial learnable selection, blocked-row inline reasons, submit-error precedence), source-wiring assertions, and pause nine-button layout
- Passive channel unlock/order/upkeep/capacity integration and replay/save-load flows, status/encounter isolation, invalid-command isolation, and channel selector/screen-wiring tests
- Justice selectors (`selectProactiveBribeView`, `selectJailView` trial availability/reasons, `selectCourtView` round/threshold/reputation/approach chance+availability/action state with safe fallbacks), Bribe/Jail/Court screen wiring, pause nine-button layout, and heat/justice/court integration/replay/save-load sequences across fresh and loaded sessions
- Seeded RNG reproducibility (including documented seed rolls `0.155682`/`0.966211`) and RNG isolation for invalid commands

**Content validation tests**

- Unique IDs including combined charity/supplier `InteractionId` collisions, skill duplicate/empty IDs, cross-references, numeric ranges (including skill ranks/bonuses, progression balance, `heatDecayMinutesPerPoint`, `proactiveBribe` fields including `minHeat 1..99`, and `jail` fields including `heatAfterBooking 0..99`/percent ranges), MVP `ItemKind` (`candy`/`consumable`), and channel skill unlock rank bounds
- Dialogue graph integrity and action references
- Map `.tmj` contract via `node:fs`: layers, object classes including `object` city-object markers, `contentId` references, embedded tileset metadata, tile size, external `.tsx` rejection
- City objects: unique nonempty IDs/names/prompts/descriptions, `inspect`/`rest` action only, known/unique district `cityObjectIds`, no object listed in multiple districts, and `object` marker reference/bounds/uniqueness validation
- Economic sanity: positive expected margin at low heat after restock and charity mitigation

**Boundary tests**

- `tsconfig.core.json` compile without DOM
- Fixture self-tests proving imports of `phaser`, `@content/*`, `@platform/*`, `@game/*`, `@ui/*`, or use of `window`, `localStorage`, `Date`, `Math.random` inside `src/core/` fail lint/boundary check

**Integration tests**

- New game → restock → sale → rejected sale → heat threshold → police encounter → encounter bribe / failed bribe → jail → Pay Bail / Serve Time or Request Trial → dismissed / reduced / upheld / contempt recovery
- New game → passive decay + proactive bribe success/failure + threshold encounter → jail/bail/serve across save/load and fresh deterministic sessions
- New game → charity donation → heat reduction and reputation
- Save → serialize → load → continue with identical state including progression (`level`/`xp`/`skillPoints`/`skills`), `jail` invariants/legacy migration, clock, and RNG continuation
- Sale → level-up → `LEARN_SKILL` → save/load and mid-sequence/fresh two-session replay determinism; invalid learn commands leave state/clock/RNG/autosave unchanged
- Jail release day-rollover upkeep/autosave integration (serve/pay bail), court request/argument/verdict/save-block/replay integration (including dismissed midnight rollover and reduced-bail payment), and blocked-status isolation
- Cross-slot import target override and saveId preservation
- Corrupt slot listing isolation, storage quota/unavailable error propagation, unavailable-storage degraded path where slot operations fail typed `unavailable` while active-session export still produces a valid envelope
- Same seed + command sequence → strict deep-equal `GameState` and `GameEvent[]`

**Selector tests**

- Inventory view models
- Heat percentage and label bands
- Sale preview (integer price/total, success %, risk, heat preview)
- Clock formatting (`Day 1 08:00`)
- Dialogue view model with choices/actions
- Save-slot metadata and Continue selection
- Skills view-model (level, XP-to-next, progress fraction, skill points, learn time, rank/bonus/min-max availability reasons) and screen state helpers (initial selection, selection preservation/preference, blocked-row messages, submit-error precedence, bounded wrapping wiring, and pause nine-button layout)
- Channels view-model (row status/badges, unlock requirement text/blocked reasons, capacity, initial passive selection, order previews/clamps/out-of-stock errors) and screen wiring assertions
- Justice view-models (proactive bribe cost/success/reduction/failure/eligibility/reasons; jail bail/release-day/trial-used/affordability/summary/safe fallback; court round/threshold/reputation/approach chance/availability/action state) and Bribe/Jail/Court screen wiring assertions
- City object view-models (inspect description/Close-only, rest 60-minute clock preview, playing-only availability reason, safe unknown-object validation fallback) and CityObject screen wiring assertions

**Automated browser E2E (Playwright)**

- `tests/e2e/` drives the production build at `/candyland/` using the read-only `?qa=1` bridge and deterministic seed/save fixtures; 42 tests across 11 files cover AC1–AC26 including pause/City Map/Skills/Channels/Bribe/Jail/Court flows, city-object inspect/rest interactions, building enter/exit/load flows, legacy save migrations (v1→v6 and v3 arrested→v6 jailed), and console/network-error checks. `npm run test:e2e:list` verifies spec discovery without a browser; live runs require a Chromium binary (`npx playwright install chromium`). See `docs/qa/browser-automation.md`.

### Manual browser verification

> **Container note (2027-01-01):** this checklist (extended for `add-city-districts`, `add-progression-and-skills`, `add-passive-sales-channels`, `add-heat-justice-mechanics`, `expand-city-maps`, `add-interactive-city-objects`, `add-enterable-buildings`, and `add-court-trial`) was verified with automated test/typecheck/lint/boundary/build/OpenSpec-validation checks, but a browser binary is not installed in the agent container. Live browser execution (including expanded `44×26`/`52×30` map rendering/buildings/landmarks under a nested subpath, City Map travel, Uptown interactions, city-object inspect/rest modals, building interior map rendering/enter-exit transitions, pause-menu Skills learning/refresh/inline errors, pause-menu Channels unlock/order/visual checks, nine-button pause/Bribe/Jail/Court visual checks, and browser save migration) remains a host-side manual QA pass (with updated Playwright E2E specs available for live runs where Chromium is installed) and is recorded as skipped/pending in `docs/qa/vertical-slice-checklist.md`. Docker CLI is also unavailable in the agent container, so Dockerfile/compose validation is static only.

- `npm run dev` starts the game locally (binding `0.0.0.0` in the container).
- `npm run build` produces a static `dist/` bundle.
- The production build loads from a nested subpath (for example `/candyland/`) with no 404s.
- WebGL-unavailable fallback displays a readable message.
- Refresh after save restores the correct state including level, XP, skill points, skill ranks, and jail invariants; corrupt slot/quota errors behave; unavailable storage disables slot actions but active-session export still downloads.
- Pause → Skills shows level/XP/skill points, skill rows, and disabled/blocked reasons; learning updates rank/points/bonus and clock with toast/audio; Escape returns to Pause.
- Pause → Bribe shows heat/money/cost/success/reduction/failure/eligibility with disabled/inline reasons; Offer Bribe updates state and refreshes in place, failure at heat 100 opens the police encounter, and Escape returns only to Pause. Jail screen shows bail/release-day/trial-used terms and blocks world actions/saving/Escape; Pay Bail/Serve Time release to playing, Request Trial opens the non-dismissible Court screen, and Load Game/New Game recover. Court shows round/persuasion/thresholds/reputation/approaches with computed chances and Present Argument, refreshes each round with toast/audio, closes on dismissal, returns to Jail with verdict terms on jailed verdict, and blocks Escape/P/I/Tab/saving.
- Expanded `downtown` (`44×26`) and `uptown` (`52×30`) maps render buildings, roads, parks, plazas, alleys, and props with solid building/prop footprints and walkable paths; spawn/markers remain reachable at their unchanged coordinates.
- Interactive city objects show prompts near benches/fountains/clocks and open the `cityObject` modal; inspect shows description/Close only, rest previews 60 minutes and dispatches `REST_OR_ADVANCE_TIME` (advancing time, optional decay/upkeep/autosave, no RNG), Escape closes back to the world, P/I/Tab are ignored, and the screen fits at `1280×720`/`1920×1080`.
- Enterable building prompts show near the four door fronts; entering swaps to the matching generated interior map (HUD shows building name, exit prompt appears near the interior exit), exiting returns to the exterior position facing down, saved interiors restore on load, invalid interior positions sanitize to the building spawn, and no time/RNG/money changes occur on enter/exit.
- Keyboard and mouse both work in menus; `Escape`/`P`/`I`/`Tab` precedence and input suppression behave, including `P` and `I`/`Tab` being ignored in modals, dialogue, `policeEncounter`, `jailed`, `court`, and title; the nine-button pause and five-action Jail/Court screens fit at `1280×720`/`1920×1080` without overlap.
- Movement is blocked by collisions; diagonal speed matches cardinal; facing follows horizontal priority.
- Modals block world movement; blur/visibility clears held keys.
- Audio unlocks only after title gesture; mute works; hidden tab suspends audio.
- Import file picker opens synchronously from the user gesture and re-importing the same file works.
- The browser console has no unexpected errors.

---

## 13. Acceptance criteria

### AC1: Start a new game

**Given** the player opens the game and selects New Game,  
**When** loading completes,  
**Then** the player appears at the district spawn point, the district map renders, the HUD shows the starting money (`$30`), heat (`0 / Low`), day/time (`Day 1 08:00`), and district name, and the inventory screen shows the starting inventory (`10` candies).

### AC2: Move and collide

**Given** the player is in the district,  
**When** they press movement keys,  
**Then** the character moves in the requested direction at normalized 8-direction speed, faces left/right/up/down with horizontal priority on diagonals, and cannot pass through collision tiles or solid objects.

### AC3: Discover interactions

**Given** the player is near an NPC, supplier, charity point, or interactive city object, **When** they enter its interaction radius, **Then** an interaction prompt appears; when they leave, the prompt disappears.

### AC4: Talk to an NPC and choose an option

**Given** the interaction prompt is visible for an NPC,  
**When** the player presses Interact,  
**Then** the dialogue panel opens with the NPC's name and first node with choices (`Sell candy`, `Talk`, `Leave`), world movement is blocked, selecting `Sell candy` opens the street-sale screen directly without restoring world movement in between, and Cancel closes dialogue without triggering any action.

### AC5: Complete a candy sale

**Given** the player has candy and opens a valid sale interaction,  
**When** they choose a quantity and confirm an all-or-nothing successful sale,  
**Then** inventory quantity decreases, money increases by the integer `unitPrice * quantity`, heat increases by the integer computed risk, time advances, XP increases by the flat `xpPerSuccessfulSale` (with level-ups/skill points as thresholds are met), and success/XP/level feedback is shown.

### AC6: Handle a rejected sale

**Given** the player attempts a sale and the seeded outcome is failure,  
**When** the sale resolves,  
**Then** candy is not removed, money does not increase, XP/level do not increase, the rejection risk is applied (and can trigger the police encounter), time advances, and a rejection message is shown.

### AC7: Prevent invalid sales and handle zero stock

**Given** the player requests zero/negative/non-integer quantity, more candy than they own, or owns zero candy,  
**When** they open or confirm the sale,  
**Then** the command is rejected, state (including RNG) is unchanged, and the UI shows a readable validation/out-of-stock message; zero stock disables confirmation.

### AC8: Trigger the police threshold

**Given** the player's heat is below 100,  
**When** any valid action (including a rejected sale or a failed proactive bribe) makes heat reach or exceed 100,
**Then** heat is clamped to 100, the game enters the police encounter state, world movement is blocked, the police modal appears, and manual save is unavailable.

### AC9: Resolve an encounter with a bribe

**Given** a police encounter is active and the player has enough money,  
**When** the bribe check succeeds (one RNG draw),  
**Then** money decreases by the bribe cost, heat decreases by `heatReduction` and is strictly below 100, the encounter closes, time advances, and world control returns.

### AC10: Fail a bribe or accept arrest

**Given** a police encounter is active,  
**When** the encounter bribe check fails or the player chooses Accept Arrest (including when the bribe is unaffordable),
**Then** a failed encounter bribe does not deduct the bribe fee, the game enters non-terminal `jailed` (clearing the encounter; failed bribe advances 5 minutes, Accept Arrest advances no clock/RNG), sets `jail = { releaseDay: clock.day + jail.sentenceDays, bailAmount: jail.bailCost, trialUsed: false }` (defaults release next day / `$100`), confiscates `floor(money * 25%)` and `floor(candy stack * 50%)` per candy stack in content order, clamps heat to `jail.heatAfterBooking` (`25`), and emits `PlayerArrested`/`JailBooked` plus booking events (and `BribeRejected` on failed bribe); the non-dismissible Jail screen shows run summary, bail/release-day/trial-used terms, Pay Bail (disabled with reason when unaffordable), Serve Time, Request Trial (disabled with reason when used), Load Game, and New Game; world actions and saving are blocked, Escape does not dismiss it, `PAY_BAIL`/`SERVE_JAIL_TIME` release to `playing`, and Load Game/New Game remain available as recovery.

### AC11: Donate to charity

**Given** the player is at the charity interaction,  
**When** they donate a valid integer amount at least `minDonation`,  
**Then** money decreases by the amount, heat decreases by `floor(amount / moneyPerHeatPoint)` (capped at current heat), reputation increases by `floor(amount / moneyPerReputationPoint)` (capped at 100), time advances, and the HUD reflects the new values. Invalid donations do not change state, and splitting donations never yields more than donating the sum.

### AC12: Save and load

**Given** the player has made progress while `playing`,  
**When** they save to a slot, refresh the browser, and load that slot,  
**Then** money, heat, reputation, inventory, player position/facing, district/interior location, clock, flags, stats, status, progression (`level`/`xp`/`skillPoints`/`skills`), and RNG state are restored; event-log-dependent state no longer exists; new saves use schema `6`/content `1.7.0` and supported older schemas migrate on load/import (including v3 legacy `arrested` → booked `jailed` with terms/confiscation/heat reset, playing/encounter preserved without `jail`, v4 exterior state preserved without `interiorId`, v5 jail gaining `trialUsed: false`, and v1/v2/v3/v4/v5 chaining to v6); loaded-state validation enforces `jail` present iff `jailed` with integer `releaseDay >= clock.day`, nonnegative integer `bailAmount`, and boolean `trialUsed`; `trial` present iff `court` with round `1..rounds`, nonnegative integer persuasion, unique known `usedApproachIds` of length `round - 1`, release day `>= 1`, and nonnegative bail; `jail`/`trial` mutual exclusion; and known/matching `player.interiorId` when inside; saving is blocked in `policeEncounter`/`jailed`/`court` while Load Game/New Game remain available, autosave fires on valid playing day-rollover commands including jail releases and court dismissals, and out-of-bounds/solid saved positions fall back to the district spawn point or building interior spawn.

### AC13: Export and import a save

**Given** the player exports a save,  
**When** they import the resulting JSON file into a selected manual slot,  
**Then** the target slot always wins over the exported `slotId`, `saveId` is preserved, the save appears in the save list and can be loaded, and malformed/unsupported files show an error without overwriting existing saves. Corrupt stored slots appear as error entries without breaking other slots.

### AC14: Deterministic simulation

**Given** the same seed and the same sequence of valid commands,  
**When** two game instances process those commands,  
**Then** they produce strict deep-equal final `GameState` and emitted `GameEvent[]`; invalid commands (including invalid `LEARN_SKILL`, `BRIBE_POLICE`, `PAY_BAIL`, `SERVE_JAIL_TIME`, `REQUEST_TRIAL`, and `PRESENT_ARGUMENT`) consume no RNG draws; saves continue the same RNG sequence, including mid-sequence progression/learning, passive heat decay, proactive bribery, jail/bail/serve, and court/trial sequences.

### AC15: Core/UI boundary

**Given** the simulation core source files,  
**When** the boundary check and test suite run,  
**Then** the core compiles without DOM types and has no Phaser, browser-DOM, `@content`, `@platform`, `@game`, `@ui`, `Date`, or `Math.random` usage; boundary fixture violations fail; all core tests pass; typechecking passes; the production build succeeds.

### AC16: Browser production build

**Given** the production build has been created,  
**When** it is served from a static HTTP server under a nested subpath and opened in a supported browser,  
**Then** with WebGL available the game loads all assets with zero 404s, starts after a user gesture, unlocks audio only after that gesture, remains playable, and can save/load without server-side APIs; without WebGL a readable fallback message is shown.

### AC17: Buy candy stock

**Given** the player is near the supplier,  
**When** they purchase a valid quantity,  
**Then** money decreases by `unitCost * quantity`, inventory increases up to `maxInventoryPerItem`, time advances, and the updated stock/money appear in the HUD; insufficient funds, invalid quantities, or stock cap violations leave all state unchanged.

### AC18: Invalid content fails fast

**Given** content definitions or map markers are invalid,  
**When** the game starts,  
**Then** startup validation fails with a readable error listing the issues, and no playable session starts.

### AC19: City Map travel and second district (add-city-districts)

**Given** the player is in `downtown` and opens `City Map` from the pause menu,
**When** they confirm travel to `uptown`,
**Then** `TRAVEL_TO_DISTRICT` validates and resolves deterministically with no RNG draw, places the player at Uptown's spawn facing down, marks Uptown visited, advances the clock by `travelTimeCostMinutes` (30), emits `DistrictTraveled` and `ClockAdvanced`, closes City Map and Pause only after success, renders Uptown's map/NPC/supplier/charity entities, and updates the HUD to `Uptown`; current-district selects/cancels and blocked/unknown travel leave state/time/RNG unchanged, and schema v1 saves continue via content-aware v1→v2→v3→v4→v5→v6 migration.

### AC20: Progression and skills (add-progression-and-skills)

**Given** the player is playing with shipped content (`xpPerSuccessfulSale` 20, `xpPerLevel` 100, `learnSkillTimeCostMinutes` 15, skills Smooth Talker and Cold Reader),
**When** they complete successful sales, level up, and learn a skill from the pause-menu Skills screen,
**Then** successful sales award flat XP with no extra RNG draw and rejected/invalid sales award none; level thresholds `xpPerLevel * L` carry remainder, support multiple level-ups, grant +1 skill point per level, and emit `XpGained`/`LevelUp`; Skills shows level/XP progress/skill points/rows with rank, bonus, and availability reason; `LEARN_SKILL` validates playing/known skill/max rank/skill points, spends one point, raises rank, advances time with rollover/autosave, consumes no RNG, and emits `SkillLearned`/`ClockAdvanced`; learned ranks increase sale preview skill bonus; invalid learning leaves state/clock/RNG unchanged and keeps the screen open with an inline error; Escape returns to Pause; progression persists through current schema 6 save/load and deterministic replay.

### AC21: Passive sales channels (add-passive-sales-channels)

**Given** the player is playing with shipped content (`contentVersion` 1.7.0; `street` active default; passive `internet` unlock `$80`/price `x0.9`/risk `x0.5`/success `+0.10`; `home` unlock `$120`/price `x1.0`/risk `x0.5`/success `+0.05`/upkeep `$10/day`/capacity `+10`; `car` unlock `$200`/price `x1.1`/risk `x0.75`/success `+0`/upkeep `$5/day`/capacity `+20`; `passiveSaleTimeCostMinutes` 20),
**When** they open `Channels` from Pause, unlock a passive channel, select owned candy and quantity, preview and confirm a passive order, and roll over a day while playing,
**Then** `UNLOCK_CHANNEL` validates/all-or-nothing pays aggregated money/item costs and skill prerequisites with no RNG/time and emits `ChannelUnlocked` plus cost events; locked/unknown/duplicate/invalid unlocks leave state/clock/RNG unchanged; `RUN_PASSIVE_SALE` requires an unlocked passive channel and positive integer stock-limited quantity, uses one seeded RNG draw with the no-NPC price/success/risk formula, applies proceeds/stock/heat/XP/levels/statistics and `passiveSaleTimeCostMinutes` time, triggers police at heat 100, and emits `PassiveSaleCompleted` or `PassiveSaleRejected`; invalid orders leave state/clock/RNG unchanged; valid day-rollover commands while playing charge unlocked channel upkeep in content order (`UpkeepCharged` plus aggregate `MoneyChanged`) and lock unaffordable channels (`ChannelLocked`), while invalid/frame-sync/encounter/`jailed` outcomes charge nothing (jail releases into `playing` after day rollover do charge upkeep and can autosave); unlocked capacity bonuses expand restocking and save validation accepts up to total possible capacity; `Channels` shows channel badges/requirements/upkeep/capacity, disables active/unavailable actions with inline reasons, previews orders, refreshes in place after success, shows inline errors, and Escape returns to Pause with no new hotkey; schema v2 saves migrate through v2→v3→v4→v5→v6 by backfilling new channel runtime entries and preserving playing/encounter state without `jail`, while v1 saves migrate through v1→v2→v3→v4→v5→v6 preserving progress/RNG/contentVersion; passive orders/upkeep replay deterministically and autosave on day rollover with post-upkeep state.

### AC22: Passive heat decay, proactive bribery, and jail/justice (add-heat-justice-mechanics)

**Given** the player is playing with shipped content (`contentVersion` 1.7.0; `heatDecayMinutesPerPoint` 60; proactive bribe `cost` 30/`successChance` 0.6/`heatReduction` 25/`failureHeatIncrease` 20/`minHeat` 1; jail `sentenceDays` 1/`bailCost` 100/`bailTimeCostMinutes` 10/`confiscateMoneyPercent` 25/`confiscateCandyPercent` 50/`heatAfterBooking` 25; nine-button pause menu including `Bribe`),
**When** they advance action time while playing, use the pause-menu `Bribe` screen for `BRIBE_POLICE`, fail an encounter bribe or `ACCEPT_ARREST`, resolve jail via `PAY_BAIL` or `SERVE_JAIL_TIME`, and load/import legacy or malformed saves,
**Then** valid commands that start and end in `playing` apply deterministic passive decay after handler/upkeep effects using the absolute action clock (`min(heat, floor(absMinutes(next)/heatDecayMinutesPerPoint) - floor(absMinutes(prev)/heatDecayMinutesPerPoint))`, `HeatDecayed` then `HeatChanged` only on a drop, no RNG/time; no decay for invalid/frame-sync/encounter/jail/court paths or jail releases; save/load preserves the schedule); `Bribe` opens a blocking `bribe` modal over Pause showing heat/money/cost/success/reduction/failure/eligibility with Offer Bribe disabled and inline reason when heat < `minHeat` or money < `cost`, stays open and refreshes in place for non-encounter outcomes, ignores P/I/Tab, and Escape closes only Bribe back to Pause with no new hotkey; valid `BRIBE_POLICE` consumes one seeded RNG draw, increments `stats.bribesAttempted`, advances `5` minutes, and on success deducts `$30`/reduces heat by `25` with `ProactiveBribeAccepted`, `MoneyChanged`, `HeatChanged`, `ClockAdvanced`, or on failure keeps money/adds `20` heat with `ProactiveBribeRejected`, `HeatChanged`, `ClockAdvanced` (and `PoliceEncounterStarted` after `ClockAdvanced`, replacing modals with the Police Encounter screen when heat reaches 100, with no decay), while invalid attempts leave state/clock/RNG/events unchanged; failed encounter `OFFER_BRIBE` (no fee deducted, +5 min) and `ACCEPT_ARREST` (no RNG/fee/time) book `jailed` with `jail = { releaseDay: clock.day + sentenceDays, bailAmount: bailCost, trialUsed: false }`, floor-percent money (`25%`) and per-candy-stack (`50%`, content order) confiscation, heat clamped to `25`, and `PlayerArrested`, `JailBooked`, then applicable booking cost/heat events; the non-dismissible `Jail` screen replaces the arrest screen, shows summary/bail/trial terms/Pay Bail (disabled with reason when unaffordable)/Serve Time/Request Trial (disabled with reason when used, entering `court` per AC26)/Load Game/New Game, blocks world actions/saving and ignores Escape/P/I/Tab, and closes with world control restored after successful `PAY_BAIL` (deducts bail, advances 10 minutes, `BailPaid`/`MoneyChanged`/`ClockAdvanced`, no RNG) or `SERVE_JAIL_TIME` (advances `max(0, releaseDay - clock.day) * 1440` minutes, `JailTimeServed`/`ClockAdvanced`, no RNG; day-rollover upkeep and post-release autosave apply); only `PAY_BAIL`/`SERVE_JAIL_TIME`/`REQUEST_TRIAL` are valid while `jailed` (with `court` allowing only `PRESENT_ARGUMENT`) and all other commands reject unchanged; schema v4 migrations convert legacy schema v3 `arrested` saves to booked `jailed` with terms/confiscation/heat reset while preserving RNG/contentVersion/metadata, preserve schema v3 `playing`/`policeEncounter` states without `jail`, chain v1/v2 saves through `1 -> 2 -> 3 -> 4 -> 5 -> 6`, leave stored data untouched until a new save, and emit schema `6`/content `1.7.0` for new saves; loaded-state validation rejects malformed `jail` invariants; no new dependencies/hotkeys/Docker changes are introduced, and host/manual browser QA remains pending. AC26 covers the court/trial extension to these jail terms and screens.

### AC23: Expanded city maps with buildings and landmarks (expand-city-maps)

**Given** the shipped game with `tileset-16` and the expanded content dataset (`downtown` `44×26` tiles / `704×416` px, `uptown` `52×30` tiles / `832×480` px),
**When** either district loads and the player explores it,
**Then** each map is 4–5× the original tile area, contains visible multi-tile buildings (roofs/chimneys, walls/windows/doors/storefronts/awnings/signs), roads/crosswalks/props, parks/ponds/trees/benches, marble/fountain plazas, alleys, and civic forecourts using existing tileset GIDs; building/prop footprints block movement while spawn, existing marker coordinates/order, and every walkable tile remain reachable in one connected component; `npm run generate:maps` regenerates identical `.tmj` files and `src/content/district-maps.ts` contracts that match dataset bounds/validation; and the map expansion itself required no save schema, content version, dependency, or Docker/Compose change.

### AC24: Interactive city objects (add-interactive-city-objects)

**Given** the shipped content (`contentVersion` 1.7.0) with eight city objects (`downtown-plaza-bench`, `downtown-park-bench`, `downtown-plaza-fountain`, `downtown-plaza-clock`, `uptown-garden-bench`, `uptown-pond-bench`, `uptown-garden-fountain`, `uptown-civic-clock`) and the generated district maps,
**When** the player approaches an object marker, opens its `cityObject` modal, inspects a landmark, rests on a bench, or loads invalid content/markers,
**Then** content validation accepts nonempty unique objects with `inspect`/`rest` actions and district membership while rejecting invalid actions/fields/duplicates/unknown references/cross-district membership and invalid `object` markers; each map has its four `object` markers next to visible landmarks with a reachable adjacent walkable tile and unchanged existing markers; prompts use the content prompt; activating opens a `cityObject` modal showing name/description; `inspect` offers Close only with no state/clock/RNG changes; `rest` previews `restTimeCostMinutes` (`60`) and dispatches existing `REST_OR_ADVANCE_TIME` so time advances 60 minutes with normal decay/upkeep/autosave rules, no RNG, no new core command/event/save schema, modal closes on success and stays open with an inline error/disabled reason on failure; Escape closes only the object modal back to the world, P/I/Tab are ignored, no new global hotkey is added, and the panel/controls fit in `640×360`.

### AC25: Enterable buildings and interiors (add-enterable-buildings)

**Given** the shipped content (`contentVersion` 1.7.0) with four enterable buildings (`downtown-sweet-spot`, `downtown-civic-hall`, `uptown-confectionery`, `uptown-marble-gallery`) and their generated interior maps,
**When** the player approaches a building entrance, enters, exits, saves/loads inside, travels from inside, or loads invalid content/markers/legacy saves,
**Then** content validation accepts unique nonempty buildings with valid districts/bounds/maps/walkable exterior/spawn/exit points and rejects invalid fields/unknown districts/missing or mismatched interior maps/non-walkable points/duplicate or missing/unknown/foreign/mismatched/out-of-bounds/solid `building` markers; each district map has its two building markers at the configured exterior positions while existing markers/order/connectivity remain intact and interior maps have exact layers/tileset, matching bounds, empty objects, solid walls/props, and walkable spawn/exit; `ENTER_BUILDING`/`EXIT_BUILDING` are playing-only deterministic commands with no time/RNG/money/heat/inventory/stat changes that set/clear `player.interiorId`, place at interior spawn facing up/exterior position facing down, and emit `BuildingEntered`/`BuildingExited` while invalid statuses/IDs/districts/already-inside/not-inside reject unchanged; `WorldScene` loads the matching interior map/collision/exit target, preloads all interior maps via relative URLs, HUD shows the building name while inside, and `TRAVEL_TO_DISTRICT` clears `player.interiorId`; save schema `6` persists interior state, validates known/current-district interiors, sanitizes invalid interior positions to building spawn, migrates schema `4` saves through `4->5->6` preserving state/metadata (v1/v2/v3 chain to `6`), and new saves emit schema `6`/content `1.7.0`; no new dependencies/hotkeys/modal precedence/Docker changes are introduced and host/manual browser QA remains pending.

### AC26: Optional court trial from jail (add-court-trial)

**Given** the shipped content (`contentVersion` 1.7.0) with `balance.court` (`rounds` 3, `persuasionToDismiss` 4, `persuasionToReduce` 2, `argumentTimeCostMinutes` 10, `bailReductionPercent` 50, `bailIncreasePercent` 25, `extraSentenceDays` 1) and three trial approaches (`calm-testimony` `0.75`/0/1, `character-witness` `0.45`/0.4/1, `procedural-motion` `0.35`/0.1/2) and a jailed state with `jail.trialUsed === false`,
**When** the player requests a trial from the Jail screen, presents unused arguments across three rounds, receives a verdict, loads a legacy or malformed save, or attempts a second trial,
**Then** `REQUEST_TRIAL` is valid only while `jailed` with valid `jail` and `trialUsed === false`, moves release day/bail into `trial` (`round: 1`, `persuasion: 0`, `usedApproachIds: []`), clears `jail`, sets status `court`, emits `TrialRequested`, and consumes no clock/RNG; `PRESENT_ARGUMENT` requires a known unused approach, consumes exactly one seeded roll against `clamp01(successChance + reputationSuccessBonus * clamp01(reputation / maxReputation))`, adds `persuasionPoints` on success, records the approach, advances `argumentTimeCostMinutes`, increments rounds, emits `TrialArgumentPresented` then `ClockAdvanced` (and `TrialVerdictReached` before `ClockAdvanced` on the final round), and rejects invalid/used/unknown commands unchanged with no RNG/time; final verdicts are `dismissed` at `>= 4` (return to `playing`, clear `trial`), `reduced` at `>= 2` (jailed with bail reduced by floor `50%`), `upheld` at `>= 1` (jailed with original terms), or `contempt` at `0` (jailed with `+1` day and bail increased by ceil `25%`), with jailed verdicts setting `trialUsed: true` and clamping `releaseDay` to `max(originalReleaseDay, clock.day)` before contempt days; `court` commands never apply passive heat decay, day-rollover upkeep/autosave run only for a day-incrementing command ending in `playing` (including a midnight dismissal), jailed verdicts never autosave, and manual saving and playtime are blocked in `court`; the non-dismissible `court` modal and five-action Jail screen (Request Trial disabled with readable reason when used) show round/thresholds/reputation/approach chances/points and Present Argument, refresh/transition correctly (dismissal to world, jailed verdict to Jail), block world/Escape/P/I/Tab/save with no new hotkey, and fit in `640×360`; loaded-state validation enforces mutually exclusive `jail`/`trial`, `jail` iff `jailed` with boolean `trialUsed`, and `trial` iff `court` with round `1..rounds`, nonnegative integer persuasion, unique known `usedApproachIds` length `round - 1`, release day `>= 1`, and nonnegative bail; save schema `6` migrates v1→v2→v3→v4→v5→v6 and v5→v6 adds `trialUsed: false` only to jailed states while preserving metadata/progress/RNG/unknown entries; no new dependencies, hotkeys, modal precedence rules, or Docker changes are introduced and host/manual browser QA remains pending.

### AC-to-capability mapping

| AC | Primary capability/capability area | Owning change |
|---|---|---|
| AC1 | `game-shell` (start flow), `simulation-core` (initial state) | `add-canvas-ui-and-saves` / `add-simulation-core` |
| AC2 | `world-exploration` | `add-world-exploration` |
| AC3 | `world-exploration` | `add-world-exploration` |
| AC4 | `npc-dialogue`, `world-exploration`, `candy-sales` | `add-canvas-ui-and-saves` / `add-world-exploration` |
| AC5 | `candy-sales` | `add-simulation-core` (rules), `add-canvas-ui-and-saves` (screen) |
| AC6 | `candy-sales`, `risk-and-consequences` | `add-simulation-core` |
| AC7 | `candy-sales` | `add-simulation-core` (rules), `add-canvas-ui-and-saves` (UI) |
| AC8 | `risk-and-consequences` | `add-simulation-core` |
| AC9 | `risk-and-consequences` | `add-simulation-core` |
| AC10 | `risk-and-consequences`, `heat-and-justice` | `add-simulation-core` (rules), `add-canvas-ui-and-saves` (screens), `add-heat-justice-mechanics` (jail booking/confiscation/Jail screen), `add-court-trial` (Request Trial action) |
| AC11 | `risk-and-consequences` | `add-simulation-core` (rules), `add-canvas-ui-and-saves` (screen) |
| AC12 | `save-management`, `heat-and-justice`, `building-interiors`, `court-trial` | `add-simulation-core` (manager), `add-canvas-ui-and-saves` (browser adapter/UI), `add-heat-justice-mechanics` (schema v4/jail invariants/migration), `add-enterable-buildings` (schema v5/interior persistence/migration), `add-court-trial` (schema v6/trial persistence/migration) |
| AC13 | `save-management` | `add-simulation-core` (validation/override), `add-canvas-ui-and-saves` (UI) |
| AC14 | `simulation-core` | `add-simulation-core` |
| AC15 | Boundary tooling | `bootstrap-project` |
| AC16 | `game-shell` | `bootstrap-project` (WebGL/boot), `add-canvas-ui-and-saves` (audio/static verification) |
| AC17 | `inventory-management` | `add-simulation-core` (rules), `add-canvas-ui-and-saves` (screen) |
| AC18 | `simulation-core`, `game-shell` | `add-simulation-core` (validation), `add-canvas-ui-and-saves` (error screen), `add-city-districts` (two-map validation) |
| AC19 | `city-districts` | `add-city-districts` |
| AC20 | `progression-and-skills` | `add-progression-and-skills` |
| AC21 | `sales-channels` | `add-passive-sales-channels` |
| AC22 | `heat-and-justice` | `add-heat-justice-mechanics` |
| AC23 | `city-maps` | `expand-city-maps` |
| AC24 | `city-objects` | `add-interactive-city-objects` |
| AC25 | `building-interiors` | `add-enterable-buildings` |
| AC26 | `court-trial`, `heat-and-justice`, `game-shell`, `save-management` | `add-court-trial` |

---

## 14. Delivery plan

The original oversized single change was split into four sequential OpenSpec changes.

### Change 1 — `bootstrap-project`

**Deliverables**

- Vite + TypeScript + Phaser 4.3 WebGL project with pinned dependencies and Node `>=22.20.0`
- `base: './'`, npm scripts (`dev`/`preview` binding `0.0.0.0`), path aliases
- `tsconfig.core.json`, ESLint boundary rules, fixture-based `check:boundaries`
- Docker/compose alignment (executable cache mount, published ports)
- Blank Phaser canvas with WebGL fallback message
- README setup/run/test/build/OpenSpec instructions

**Exit criteria**

- `npm run build` succeeds; nested-subpath static serve has no 404s.
- `npm run test`, `npm run typecheck`, `npm run lint`, and `npm run check:boundaries` pass.
- Boundary fixture violations fail as expected.

**Status:** Implemented.

### Change 2 — `add-simulation-core`

**Deliverables**

- Core ports (`SaveStorage`, `Clock`, `IdGenerator`) and `TransitionDependencies` (`transition` receives `content` only; `Clock`/`IdGenerator` stay in session/save dependencies)
- Typed state/envelope/content schemas, content validation, action-based clock
- Seeded RNG, deterministic IDs, RNG isolation
- Inventory, supplier restock, sales formula, risk/police/bribe/jail, charity/reputation
- Save envelope/manager, migrations, in-memory adapter, import/export validation, corrupt-slot/storage error handling
- Unit/content/integration/determinism/economic-sanity tests

**Exit criteria**

- Full sale → restock → heat → police → bribe/jail flow works headlessly.
- Save/load round-trips; deterministic replay passes strict deep equality.
- `openspec validate add-simulation-core --strict` passes.

**Status:** Implemented.

### Change 3 — `add-world-exploration`

**Deliverables**

- Tiled `.tmj` contract, map, placeholder tileset contract, relative asset loading
- Boot/Preload/World scenes, spawn, player, NPC, supplier, charity entities
- Normalized 8-direction movement, 4-direction facing, collision, camera
- Proximity prompts and context interaction activation
- `GameStore` selector subscriptions and synchronous `flushPlayerTransform()`

**Exit criteria**

- Player moves/collides/camera follows/interactions activate for all markers.
- Transform flush guarantees latest position on save/interact/pause/shutdown boundaries.
- Map contract tests reject missing layers, external tilesets, and bad `contentId`s.

**Status:** Implemented.

### Change 4 — `add-canvas-ui-and-saves`

**Deliverables**

- 640×360 canvas UI theme/widgets, bitmap font, modal stack
- Input precedence, edge-triggered consumption, key clearing, file-picker gesture
- Title/Continue/New Game (with `?seed=`/dev seed), HUD with heat labels, pause, dialogue choices/actions
- Inventory, supplier, sale (zero-stock), charity, police/jail (arrest later replaced by jail), save/load screens
- localStorage adapter, Continue selection with tie-break, overwrite/delete confirmations, corrupt-slot badges, quota/unavailable errors, active-session export fallback
- Audio manager, startup content-validation error screen
- QA checklist with seeds, manual browser pass, doc sync

**Exit criteria**

- AC1–AC18 pass or have documented exceptions (AC19 is added by `add-city-districts`, AC20 by `add-progression-and-skills`, AC21 by `add-passive-sales-channels`, AC22 by `add-heat-justice-mechanics`, AC23 by `expand-city-maps`, AC24 by `add-interactive-city-objects`, AC25 by `add-enterable-buildings`, and AC26 by `add-court-trial`).
- Production build works under a nested subpath with WebGL fallback and audio gesture behavior.
- `README.md`, `NOTES.md`, `docs/architecture.md`, and `AGENTS.md` reflect the implemented architecture.

**Status:** Implemented; automated verification passes. Host/manual browser checklist execution is pending because the agent container has no browser binary (recorded in `docs/qa/vertical-slice-checklist.md`).

### Change 5 — `add-city-districts`

**Deliverables**

- Uptown content/map (`public/assets/maps/uptown.tmj` 24×14, district multipliers `1.25`/`1.2`/`0.05`, Salted Caramel, Jules dialogue, `uptown-supplier`, `uptown-charity`, content version `1.1.0`)
- `travelTimeCostMinutes` balance config (default `30`), deterministic `TRAVEL_TO_DISTRICT` command and `DistrictTraveled` event, no RNG draws
- Save schema v2, `MigrationContext` carrying active `ContentRegistry`, default content-aware `1 -> 2` migration and real v1 fixture load/import tests
- Multi-map relative URL preload for all districts, `WorldScene` district rebuild/disposal, pure `buildDistrictWorld` helpers and built output containing both `.tmj` assets
- Pause-menu `City Map` entry, `CityMapScreen`, pure City Map selectors, UIScene travel dispatch/feedback, HUD/title/save behavior in Uptown
- Updated architecture/NOTES/README/AGENTS/QA docs, automated checks, and documented host/manual QA skip notes

**Exit criteria**

- `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, and `npx openspec validate add-city-districts --strict` pass.
- Host/manual browser checks (both maps under nested subpath, City Map travel interactions, visual checks, browser saves) remain pending/skipped in the agent container because no browser binary exists; Docker-level checks are skipped because the `docker` CLI is unavailable.

**Status:** Implemented; automated verification passes. Host/manual browser QA pending per the QA checklist; archive after review.

### Change 6 — `add-progression-and-skills`

**Deliverables**

- Two shipped skills (`smooth-talker`, `cold-reader`), content validation for skill definitions/unlock ranks and progression balance, `CONTENT_VERSION` `1.2.0`
- `xpPerSuccessfulSale`/`xpPerLevel`/`learnSkillTimeCostMinutes` balance defaults, deterministic XP/level helper (threshold `xpPerLevel * L`, remainder, multiple level-ups, +1 skill point per level), and `XpGained`/`LevelUp` events on successful sales only
- `LEARN_SKILL` command/time cost/validation, `SkillLearned` event, no-RNG isolation, day-rollover autosave, and sale skill-bonus preview integration
- Pure Skills selectors and pause-menu `Skills` screen/modal with learning, inline errors, refresh, and no new global hotkey
- Progression unit/integration/fresh two-session valid-replay/save-load/selector/Skills-screen-state tests, pause seven-button layout test, updated README/NOTES/AGENTS/architecture/QA checklist, and AC20

**Exit criteria**

- `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, and `npx openspec validate add-progression-and-skills --strict` pass.
- Host/manual browser checks (Skills learn flow/visual fit, live toast/audio) remain pending/skipped in the agent container because no browser binary exists; Docker-level checks are skipped because the `docker` CLI is unavailable. No dependency/container changes are needed.

**Status:** Implemented and archived at `openspec/changes/archive/2026-12-31-add-progression-and-skills/`; automated verification passes. Host/manual browser QA pending per the QA checklist.

### Change 7 — `add-passive-sales-channels`

**Deliverables**

- Passive `internet`/`home`/`car` channel definitions and validation, `passiveSaleTimeCostMinutes` (`20`), `CONTENT_VERSION` `1.3.0`
- `UNLOCK_CHANNEL` and `RUN_PASSIVE_SALE` commands, new passive/upkeep/lock events, deterministic no-NPC preview and order resolution with one RNG draw, XP/levels/heat/encounter/time behavior
- Daily upkeep charged on valid playing day rollover (content order; lock unaffordable channels), capacity bonuses for restocking/load validation, and channel requirement helpers
- Save schema v3 with content-aware `migrateV2ToV3` channel backfill (v1 saves migrate through v1→v2→v3)
- Pure channel selectors, pause-menu `Channels` screen with unlock/order controls/previews/inline errors/refresh, eight-button pause layout (later expanded to nine by `add-heat-justice-mechanics`), and UIScene dispatch/events/feedback
- Unit/content/migration/integration/replay/selector/screen tests, updated README/NOTES/AGENTS/architecture/QA checklist, and AC21

**Exit criteria**

- `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, and `npx openspec validate add-passive-sales-channels --strict` pass.
- Host/manual browser checks (Channels unlock/order/visual fit, live toast/audio, schema v2→v3 browser migration) remain pending/skipped in the agent container because no browser binary exists; Docker-level checks are skipped because the `docker` CLI is unavailable. No dependency/container changes are needed.

**Status:** Implemented and archived at `openspec/changes/archive/2026-12-31-add-passive-sales-channels/`; automated verification passes. Host/manual browser QA pending per the QA checklist.

### Change 8 — `add-heat-justice-mechanics`

**Deliverables**

- Content version `1.4.0` with validated `heatDecayMinutesPerPoint` (`60`), `proactiveBribe` (`cost` `30`/`successChance` `0.6`/`heatReduction` `25`/`failureHeatIncrease` `20`/`minHeat` `1`), and `jail` (`sentenceDays` `1`/`bailCost` `100`/`bailTimeCostMinutes` `10`/`confiscateMoneyPercent` `25`/`confiscateCandyPercent` `50`/`heatAfterBooking` `25`) balance fields and validation
- Deterministic passive heat decay in `transition` post-processing (`HeatDecayed`/`HeatChanged`, absolute-clock interval formula, playing-only, after upkeep, no RNG/time, save/load-preserving)
- `BRIBE_POLICE` proactive bribery outside encounters (one RNG draw, +5 minutes, stats increment, success/failure outcomes and events, threshold encounter on failure) plus `Bribe` pause-menu entry and `BribeScreen` (`bribe` modal over Pause)
- Non-terminal `jailed` status with `jail` runtime state; booking helper with deterministic terms, floor-percent money/candy confiscation in content order, heat clamp, and ordered events used by failed `OFFER_BRIBE` and `ACCEPT_ARREST`
- `PAY_BAIL` and `SERVE_JAIL_TIME` jailed-only commands with no RNG, day-rollover upkeep/autosave on release, loaded-state jail validation, non-dismissible `JailScreen` replacing `ArrestScreen` (Pay Bail/Serve Time/Load Game/New Game), and blocked saving/world/Escape
- Save schema v4 with content-aware `migrateV3ToV4` converting legacy `arrested` states to booked `jailed` states while preserving playing/encounter states, progress/RNG/contentVersion/envelope metadata, and unknown entries; v1/v2 chain through `1 -> 2 -> 3 -> 4`
- Pure `justice-selectors.ts`, nine-button pause layout (`PAUSE_MENU_BUTTON_COUNT = 9`), UIScene Bribe/Jail wiring/events/toasts/audio, unit/content/migration/integration/replay/selector/screen/E2E updates, synchronized README/NOTES/AGENTS/architecture/QA/browser-automation docs, and AC22

**Exit criteria**

- `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npx openspec validate add-heat-justice-mechanics --strict`, `npm run test:e2e:list`, and `git diff --check` pass.
- Live browser checks (nine-button pause layout, Bribe/Jail flows, schema v3→v4 browser migration, live toast/audio) remain pending/skipped in the agent container when no browser binary is available; Playwright specs are updated and listable without a browser. Docker-level checks are skipped because the `docker` CLI is unavailable and no dependency/container changes are needed.

**Status:** Implemented and archived at `openspec/changes/archive/2026-12-31-add-heat-justice-mechanics/`; automated verification passes. Host/manual browser QA pending per the QA checklist.

### Change 9 — `expand-city-maps`

**Deliverables**

- `downtown` grown from `20×12` to `44×26` tiles (`704×416` px, `4.77×` area) and `uptown` from `24×14` to `52×30` tiles (`832×480` px, `4.64×` area), retaining 16px tiles, embedded `tileset-16`, unchanged spawn/marker coordinates, and matching district bounds.
- Deterministic `scripts/generate-district-maps.mjs` / `npm run generate:maps` writing both shipped `.tmj` maps and `src/content/district-maps.ts`, imported/re-exported by `src/content/dataset.ts`.
- Multi-tile brick/shop/marble/warehouse/civic buildings (roofs, chimneys, windows, doors, storefronts, awnings, signs, banners/neon), road grids with arrows/crosswalks/manholes/drains/puddles, sidewalk blocks, parks/ponds/trees/benches/flowerbeds, marble/gold plazas with fountains/clocks, alley yards with dumpsters/crates/graffiti/hazard/puddles, and solid building/prop collision footprints.
- Map expansion/landmark/connectivity tests in `tests/content/tiled-map.test.ts` plus updated bounds/dimension expectations in content/world tests; synchronized README/NOTES/AGENTS/architecture/QA docs and AC23.
- No save schema bump, content version bump, dependency change, or Dockerfile/Compose change.

**Exit criteria**

- `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npx openspec validate expand-city-maps --strict`, `npx openspec validate --specs --strict`, and `git diff --check` pass.
- Host/manual browser visual checks of the expanded maps/buildings/landmarks and Docker-level verification remain pending/skipped where no browser binary or `docker` CLI is available.

**Status:** Implemented and archived at `openspec/changes/archive/2026-12-31-expand-city-maps/`; automated verification passes. Host/manual browser QA pending per the QA checklist.

### Change 10 — `add-interactive-city-objects`

**Deliverables**

- `CityObjectId`/`CityObjectAction`/`CityObjectDefinition` content types, `cityObjects` dataset entries (four per district: inspect fountains/clocks, rest benches), `DistrictDefinition.cityObjectIds`, `CONTENT_VERSION` `1.5.0`, `ContentRegistry` getters/listers, and validation for object fields/actions/district membership/references
- Tiled `object` marker support in core map validation and runtime marker extraction, deterministic generator placements on visible benches/fountains/clocks (ids 5–8 after existing markers), regenerated `.tmj` maps and `src/content/district-maps.ts`, adjacency/parity/validation tests
- District-world city-object targets using content prompts (no new sprites), pure `city-object-selectors.ts`, `CityObjectScreen` (`cityObject` modal) with inspect description/Close-only, rest clock preview and `REST_OR_ADVANCE_TIME` dispatch, inline errors/disabled reasons, and Escape back to the world
- `UIScene` object interaction routing/modal push, rest confirmation closing on success/refreshing status screens with toast/confirm audio, updated unit/content/world/selector/layout tests and Playwright `city-objects.spec.ts`, synchronized README/NOTES/AGENTS/architecture/QA/browser-automation docs, and AC24
- No new core command/event, save schema bump, dependencies, or Docker/Compose changes

**Exit criteria**

- `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npm run test:e2e:list`, `npx openspec validate add-interactive-city-objects --strict`, `npx openspec validate --specs --strict`, and `git diff --check` pass.
- Live browser checks (city-object modal inspect/rest, P/I/Tab/Escape behavior, visual layout) and Docker-level verification remain pending/skipped when no browser binary or `docker` CLI is available; no dependency/container changes are needed.

**Status:** Implemented and archived at `openspec/changes/archive/2026-12-31-add-interactive-city-objects/`; automated verification passes. Host/manual browser QA pending per the QA checklist.

### Change 11 — `add-enterable-buildings`

**Deliverables**

- `BuildingId`/`BuildingDefinition`, `buildings` dataset entries for four buildings, `DistrictDefinition.buildingIds`, `ContentRegistry` building accessors/interior walkability, `CONTENT_VERSION` `1.6.0`, and building/interior-map validation
- `building` Tiled markers (ids 9–10) at walkable exterior positions, four generated `*-interior` maps with matching `src/content/building-maps.ts` contracts, updated `.tmj`/dataset parity, and interior map preload/URL helpers
- `PlayerState.interiorId`, deterministic `ENTER_BUILDING`/`EXIT_BUILDING` commands and `BuildingEntered`/`BuildingExited` events, travel clearing interior, loaded-state interior validation/sanitization, save schema `5` with `migrateV4ToV5`, and chained v1/v2/v3/v4 migrations
- `buildInteriorWorld`, `WorldScene` interior loading/camera/exit targets, `UIScene` enter/exit dispatch and event toasts/audio, HUD building name, and no new modal/hotkey
- Core/content/map/migration/integration/world/selector/UI tests and Playwright `buildings.spec.ts`; synchronized README/NOTES/AGENTS/architecture/QA/browser-automation docs and AC25
- No new dependencies or Docker/Compose changes

**Exit criteria**

- `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npm run test:e2e:list`, `npx openspec validate add-enterable-buildings --strict`, `npx openspec validate --specs --strict`, and `git diff --check` pass.
- Live browser checks (interior map rendering/transitions, loaded-interior flow, visual checks) and Docker-level verification remain pending/skipped when no browser binary or `docker` CLI is available; no dependency/container changes are needed.

**Status:** Implemented and archived at `openspec/changes/archive/2026-12-31-add-enterable-buildings/`; automated verification passes. Host/manual browser QA pending per the QA checklist.

### Change 12 — `add-court-trial`

**Deliverables**

- Content version `1.7.0` with validated `balance.court` (`rounds` 3, `persuasionToDismiss` 4, `persuasionToReduce` 2, `argumentTimeCostMinutes` 10, `bailReductionPercent` 50, `bailIncreasePercent` 25, `extraSentenceDays` 1) and three `trialApproaches` (`calm-testimony` `0.75`/0/1, `character-witness` `0.45`/0.4/1, `procedural-motion` `0.35`/0.1/2) with `ContentRegistry` accessors and field-specific/reachability validation
- `court` status, `TrialRuntimeState`/optional `trial`, mandatory `JailRuntimeState.trialUsed`, and deterministic `REQUEST_TRIAL`/`PRESENT_ARGUMENT` commands with `TrialRequested`/`TrialArgumentPresented`/`TrialVerdictReached` events and `court-system.ts` rules (one-RNG-draw reputation-scaled chances, 10-minute arguments, dismissed/reduced/upheld/contempt verdicts, floor/ceil bail math, release-day clamp, jailed `trialUsed: true`)
- Transition/save/status gates: jailed-only `PAY_BAIL`/`SERVE_JAIL_TIME`/`REQUEST_TRIAL`, court-only `PRESENT_ARGUMENT`, save blocked in `court`, day-rollover upkeep/autosave only for day-incrementing commands ending `playing` (midnight dismissal), no passive decay for court-starting commands, and jailed/court event ordering
- Loaded-state validation for mutually exclusive `jail`/`trial`, boolean `trialUsed`, and `trial` round/persuasion/known-unique-used-approaches/release/bail bounds; save schema `6` with `migrateV5ToV6` adding `trialUsed: false` only to jailed states and chained v1→v2→v3→v4→v5→v6 migrations
- Pure `selectJailView` trial fields/reason and `selectCourtView` round/threshold/reputation/approach-chance/availability views, five-action `JailScreen` (Request Trial disabled with readable reason when used), non-dismissible `CourtScreen` (`court` modal, approach grid, Present Argument, refresh/verdict transitions), blocking `court` input context, and UIScene lifecycle/actions/toasts/audio with no new global hotkey or precedence rule
- Core/content/migration/integration/replay/UI/layout/input tests and Playwright `court.spec.ts`; synchronized README/NOTES/AGENTS/architecture/QA/browser-automation docs and AC26
- No new dependencies or Docker/Compose changes

**Exit criteria**

- `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npm run test:e2e:list`, `npx openspec validate add-court-trial --strict`, `npx openspec validate --specs --strict`, and `git diff --check` pass.
- Live browser checks (Jail Request Trial, Court rounds/verdicts, input blocking, visual layout) and Docker-level verification remain pending/skipped when no browser binary or `docker` CLI is available; no dependency/container changes are needed.

**Status:** Implemented and archived at `openspec/changes/archive/2027-01-01-add-court-trial/`; automated verification passes. Host/manual browser QA pending per the QA checklist.

---

## 15. Risks and mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Canvas UI becomes difficult for complex menus | Slower development of skills/map/inventory | Keep UI components data-driven and separated from rules; 640×360 logical resolution; add a DOM overlay later if canvas UI becomes a bottleneck |
| Phaser 4.3 requires WebGL and changes APIs | Bootstrap or upgrade friction | Thin WebGL spike in `bootstrap-project`; explicit DOM fallback; avoid deprecated Canvas/filter/mask APIs; fall back to Phaser 3 if necessary |
| Simulation and Phaser state become duplicated | Bugs and save inconsistencies | Core owns persistent state; Phaser owns only transient render data; selectors and one-way commands; transform flush before save/interact |
| Save format changes during development | Broken test saves | Single schemaVersion on envelope + migrations from first format; contentVersion and content-ID validation |
| Balance formulas are guessed | Gameplay may feel unfair or trivial | Keep numbers in config/content; deterministic tests assert integer outputs and economic viability; tune after playable slice |
| Scope expands to all districts/channels/skills early | Vertical slice never ships | Sequential changes; implement one playable slice at a time and leave placeholders/types only for deferred systems |
| Static subpath hosting breaks asset URLs | Blank game on itch.io/GitHub Pages | `base: './'`, relative URLs, nested-path server verification in bootstrap and QA |
| File picker blocked by browser gesture rules | Import unusable | Hidden input clicked synchronously in pointer/key handler; clear value; restore focus |
| Save corruption/quota errors | Lost progress or blocked UI | Typed storage errors, per-slot isolation, corrupt badges, no overwrite on invalid import, active-session export fallback while slot import/export require storage |
| Legacy fixtures/assertions hardcode `arrested`, schema `3`, content `1.3.0`, eight pause buttons | Stale tests/docs or false failures | Migrated fixtures/assertions to `jailed`/`court`, schema `6`, current content `1.7.0`, nine buttons; keep explicit v1→v6/v2→v6/v3→v6/v4→v6/v5→v6 and legacy arrested conversion tests |
| Interior marker/point or map drift leaves building unreachable or spawn blocked | Soft-lock or unusable interior | Validate marker==exteriorPosition, exterior/interior walkability, bounds/layers/tileset, empty objects, parse all generated `.tmj` parity; tests cover entry/exit and invalid state sanitization |
| Schema v6 touches many hardcoded save assertions | Stale tests or false migration expectations | Update current schema assertions/E2E helpers to 6, retain explicit v4→v5 no-op and v5→v6 jailed-only tests and full v1→v6 chain; legacy saves load outside unchanged |
| Interior state save/load inside building | Lost location or blocked reload | Persist optional `player.interiorId`, validate known/current-district building, sanitize blocked positions to interior spawn, clear interior on travel, and test session save/load inside |
| Interactive object marker placed on solid landmark tile with no reachable approach | Unusable interaction or unreachable prompt | Authoritative generator points on visible bench/fountain/clock tiles; tests assert each object marker has an adjacent walkable tile within the 24 px interaction radius and full walkable/marker connectivity; regenerate `.tmj`/dataset parity via `npm run generate:maps` |
| Failed-bribe booking confiscation changes money/inventory expectations | Surprising player/test outcomes | Document that failed encounter bribe deducts no fee but booking confiscation still applies; test both default 25%/50% and zero-percent configurations with floor arithmetic |
| Court verdict math or one-shot trial consumption drifts | Wrong bail/release terms or repeatable trials | Centralize verdict rules in `court-system.ts`; test floor/ceil bail math, release-day clamping, `usedApproachIds` length, jailed `trialUsed: true`, and one-shot rejection; validate loaded `trial`/`jail` invariants |
| Court rejection permanently consumes an approach | Stale options or blocked trial | Enforce unique known `usedApproachIds` in validation/selectors/commands and refresh the Court screen after each round |
| Midnight court dismissal contrasts with jailed verdicts for upkeep/autosave | Unexpected charges, saves, or decay | Gate rollover upkeep/autosave on day increment and ending `playing`; test midnight dismissal vs jailed verdicts and ensure court-starting commands never decay heat |
| Jail release day rollover triggers upkeep/autosave | Missed deductions or saves on release | Centralize post-command order (handler → upkeep → decay), test `PAY_BAIL`/`SERVE_JAIL_TIME` across midnight with unlocked upkeep channel, confirm booking never autosaves/charges upkeep and release skips passive decay |
| Pause nine buttons may overlap hint/panel | Clipped or unusable pause controls | Adjust `getPauseMenuButtonRect`/`PAUSE_MENU_BUTTON_COUNT` within `640×360`, add layout bounds/no-overlap tests, and update E2E to use layout/selector helpers instead of raw coordinates |
| Schema v3 `arrested` migration applies confiscation | Unexpected progress loss on old saves | Deterministic documented booking conversion preserving RNG/contentVersion/metadata; stored data untouched until next save; validation rejects malformed conversions |
| Absolute-clock decay interval triggers on hour boundaries | Slight timing difference from "N minutes after heat gain" | Accepted trade-off documented in design/spec; no extra state/migration, exact save/load preservation and replay determinism |
| Large expanded map arrays increase `.tmj` size | Slower parse/load or drift | Deterministic generator writes both `.tmj` and TS contracts (~28–37 KB maps), tests assert parity/connectivity/collision; asset loading stays relative |
| Large Phaser bundle slows first load | Poor demo experience | Compress assets, code-split where practical, exclude unused assets, measure initial load in QA |

---

## 16. Open questions for later decisions

1. Should heat decay passively over in-game time? (Implemented in `add-heat-justice-mechanics` as deterministic action-time decay, `heatDecayMinutesPerPoint` default `60`; real-time ticks are not planned.)
2. Should proactive bribery outside encounters be added? (Implemented in `add-heat-justice-mechanics` via `BRIBE_POLICE`/pause `Bribe` screen while keeping encounter-only `OFFER_BRIBE` distinct.)
3. Should police heat become district-specific? (Deferred.)
4. What additional branching skill-tree prerequisites and non-sale skill effects should be added later? (Basic XP/levels/skill points and two sale-success skills are implemented in `add-progression-and-skills`; further effects are deferred.)
5. How should future channel upgrades, district-specific availability, or automated real-time income be added? (Basic internet/home/car passive channels are implemented in `add-passive-sales-channels`; further channel systems are deferred.)
6. Should jail/bail become more elaborate (court mini-game, prison interactions, dynamic bail, lawyer skills)? (Non-terminal jail/bail/confiscation is implemented in `add-heat-justice-mechanics` and an optional one-shot court/trial mini-game is implemented in `add-court-trial`; prison interactions, dynamic bail, lawyer skills, and repeat/multi-trial gameplay remain future work.)
7. What pixel font and art/audio assets will be used, and what are their licenses? (Placeholder/bitmap font required for slice.)
8. Should mobile touch controls be added after the desktop slice?
9. At what simulation size, if any, would a Rust/WASM core provide a measurable benefit?
10. Should the city map be canvas-rendered, SVG/DOM, or a Phaser tilemap overlay? (Not in slice.)

---

## 17. Decision log

- **2026-12-31:** Selected the web-first TypeScript path over Godot and Rust/Bevy for the first implementation.
- **2026-12-31:** Selected Phaser over PixiJS for the first slice because scenes, tilemaps, input, audio, and collision reduce bootstrap time.
- **2026-12-31:** Selected in-canvas Phaser UI over React/Svelte for the first version to preserve a unified 16-bit presentation and input model. A DOM overlay remains a future option.
- **2026-12-31:** Deferred Rust/WASM. The initial simulation is expected to be small and menu-driven; TypeScript improves iteration and testing.
- **2026-12-31:** Chose a modular single-package Vite project over an immediate monorepo, while preserving a core boundary that can later become a package or WASM module.
- **2026-12-31:** Applied architecture critique decisions: action-based clock; deterministic mulberry32 PRNG + counters; integer whole-dollar currency; sales formula fixes and explicit field names; supplier restock loop; explicit `OFFER_BRIBE`/`ACCEPT_ARREST` contract with failed bribe keeping money and saves blocked in encounter/arrest; scaled charity formula and bounded reputation; core ports moved to `src/core/ports/`; no `eventLog`/`schemaVersion` in `GameState`; 640×360 UI with 320×180 world camera, bitmap font, file-picker gesture contract; `base: './'`; embedded Tiled contract; WebGL with DOM fallback; minimal audio; 3 manual + 1 autosave slot; content validation fail-fast.
- **2026-12-31:** Split the oversized `add-vertical-slice` plan into `bootstrap-project`, `add-simulation-core`, `add-world-exploration`, and `add-canvas-ui-and-saves`.
- **2026-12-31:** Applied architecture critique Round 2 follow-ups: standardized autosave on any valid day-incrementing domain command while playing; corrected charity worked-example math (`$8 + $8` vs `$16`) and strict subadditivity test; clarified storage-unavailable degradation (slot actions require storage; active-session export remains available); split pure tileset constants from Phaser placeholder texture generation; specified exact NPC/flag/stat deltas, `P` and `I`/`Tab` input precedence, `transition` dependencies narrowed to `{ content }`, deterministic Continue tie-breaker and autosave-row actions, combined `InteractionId` uniqueness with deferred `key` item kind, Docker Node version assertion and staged `PreloadScene` assets, and `Math.imul`/`>>> 0` RNG guidance.
- **2026-12-31:** Implemented the complete vertical slice (`bootstrap-project`, `add-simulation-core`, `add-world-exploration`, `add-canvas-ui-and-saves`): bitmap font + 640×360 UI/modal stack, central input precedence and suppression, title/HUD/dialogue/all screens, localStorage adapter and browser file picker/download, gesture-gated audio, startup content-validation error screen, and automated selector/controller/storage/audio/input tests. No new npm/runtime dependencies or container changes were required. Host/manual browser QA was not executable in the agent container (no browser binary) and remains recorded as pending in the QA checklist.
- **2026-12-31:** Implemented `add-city-districts`: second district `uptown` (24×14 Tiled map, Uptown modifiers, Salted Caramel/Jules/uptown-supplier/uptown-charity, content `1.1.0`), deterministic `TRAVEL_TO_DISTRICT` with 30-minute `travelTimeCostMinutes` and `DistrictTraveled` event, save schema v2 with content-aware v1→v2 runtime backfill, multi-map preload and WorldScene rebuild via pure district-world helpers, pause-menu City Map screen/selectors and travel dispatch/feedback, schema/migration/travel/UI/map tests, and synchronized docs/QA. No new dependencies or Docker changes; host/manual browser QA and Docker-level verification remain skipped as documented.
- **2026-12-31:** Implemented `add-progression-and-skills`: skill content/validation (`smooth-talker`, `cold-reader`, content `1.2.0`), balance progression defaults (`20` XP/sale, `100` XP/level, `15` min learn time), deterministic XP/level-ups (`xpPerLevel * L`, remainder, multiple level-ups, +1 skill point/level, `XpGained`/`LevelUp` events), `LEARN_SKILL`/`SkillLearned` with no RNG and rollover autosave, learned skill bonus in sale previews, pure Skills selectors and pause-menu `SkillsScreen`/modal with inline errors and refresh, progression replay/save-load/selector/content tests, and synchronized docs/QA/AC20. No save schema bump, dependencies, or Docker changes; host/manual browser QA and Docker-level verification remain skipped as documented.
- **2026-12-31:** Implemented `add-passive-sales-channels`: passive `internet`/`home`/`car` channels and content validation (content `1.3.0`), `passiveSaleTimeCostMinutes` `20`, `UNLOCK_CHANNEL`/`RUN_PASSIVE_SALE` with new passive/upkeep/lock events and no-NPC deterministic formulas, daily upkeep/locking on playing day rollover, capacity bonuses for restocking/load validation, save schema v3 with content-aware v2→v3 channel backfill, pure channel selectors and pause-menu `ChannelsScreen` with eight-button pause layout (later expanded to nine by `add-heat-justice-mechanics`), channel unit/content/migration/integration/replay/selector/screen tests, and synchronized docs/QA/AC21. No new dependencies or Docker changes; host/manual browser QA and Docker-level verification remain skipped as documented.
- **2026-12-31:** Implemented `expand-city-maps`: expanded `downtown` (`44×26`/`704×416` px, `4.77×` area) and `uptown` (`52×30`/`832×480` px, `4.64×` area) with buildings, road grids, parks/ponds, marble/fountain plazas, alley yards, civic forecourts, and props using existing `tileset-16` GIDs; added deterministic `scripts/generate-district-maps.mjs` (`npm run generate:maps`) writing both `.tmj` files and `src/content/district-maps.ts`; kept spawn/marker anchors unchanged and validated full walkable/marker connectivity, solid building/prop footprints, area growth, and map/dataset parity; updated tests/docs and added AC23. No save schema/content version/dependency/Docker changes; host/manual visual map QA and Docker verification remain skipped/pending as documented.
- **2026-12-31:** Implemented `add-enterable-buildings` and archived it at `openspec/changes/archive/2026-12-31-add-enterable-buildings/`: content `1.6.0` adds four enterable buildings (`downtown-sweet-spot`, `downtown-civic-hall`, `uptown-confectionery`, `uptown-marble-gallery`), district `buildingIds`, `building` markers at walkable exterior positions, and four generated interior `.tmj`/`building-maps.ts` contracts; deterministic `ENTER_BUILDING`/`EXIT_BUILDING` commands and `BuildingEntered`/`BuildingExited` events update optional `player.interiorId`/spawn/exterior position with no time/RNG/money changes; `buildInteriorWorld`/`WorldScene`/`PreloadScene` load interior maps/collision/exit targets, HUD shows the building name, travel clears interiors, and save schema v5 (`migrateV4ToV5`) persists/validates/sanitizes interior state with v1/v2/v3 chained migrations; tests/E2E `buildings.spec.ts`, docs, and AC25 added. No new dependencies, hotkeys, modal precedence rules, or Docker changes; host/manual browser and Docker verification remain skipped/pending as documented.
- **2026-12-31:** Implemented `add-interactive-city-objects` and archived it at `openspec/changes/archive/2026-12-31-add-interactive-city-objects/`: content `1.5.0` adds eight `inspect`/`rest` city objects and district `cityObjectIds`; map `object` markers reference district objects and are generated on visible benches/fountains/clocks with adjacent walkable approaches; pure `city-object-selectors.ts` and `CityObjectScreen` provide a `cityObject` modal (inspect description/Close only; rest 60-minute preview dispatching existing `REST_OR_ADVANCE_TIME`, close on success, inline errors, Escape back to world, P/I/Tab ignored, fit layout); `UIScene` routes `object` interactions and no new command/event/save schema/RNG/hotkey/dependency/Docker changes are introduced. Host/manual browser and Docker checks remain skipped/pending as documented.
- **2027-01-01:** Implemented `add-court-trial`: content `1.7.0` adds validated `balance.court` and three `trialApproaches`; `court` status/`trial` runtime state and mandatory `jail.trialUsed` back `REQUEST_TRIAL`/`PRESENT_ARGUMENT` with one-RNG-draw reputation-scaled rolls, 10-minute arguments, and dismissed/reduced/upheld/contempt verdicts (floor/ceil bail math, release-day clamp, one-shot `trialUsed: true`); transition/save gates block saving/decay in court and run upkeep/autosave only for a day-incrementing command ending `playing`; loaded-state validation and save schema v6 (`migrateV5ToV6` jailed-only `trialUsed: false`, chained v1→v6) match the court rules; pure jail/court selectors, five-action Jail screen, non-dismissible Court screen, blocking `court` input context, and UIScene lifecycle/toasts/audio add no new global hotkey; core/content/migration/integration/replay/UI/layout/input tests, Playwright `court.spec.ts` (42 tests in 11 files), synchronized docs/QA, and AC26 added. No new dependencies or Docker changes; host/manual browser QA and Docker-level verification remain skipped/pending because the agent container lacks a browser binary and `docker` CLI.
- **2026-12-31:** Implemented `add-heat-justice-mechanics` and archived it at `openspec/changes/archive/2026-12-31-add-heat-justice-mechanics/`: content `1.4.0` with validated `heatDecayMinutesPerPoint` `60`, `proactiveBribe` (`30`/`0.6`/`25`/`20`/`minHeat 1`), and `jail` (`sentenceDays 1`/`bailCost 100`/`bailTimeCostMinutes 10`/`25%`/`50%`/`heatAfterBooking 25`); deterministic absolute-clock passive decay after upkeep (`HeatDecayed`/`HeatChanged`, no RNG/time, non-playing/jail guards); `BRIBE_POLICE` with one RNG draw/+5 min/stats and proactive success/failure events; non-terminal `jailed` booking with floor-percent money/candy confiscation, heat clamp, and ordered events for failed `OFFER_BRIBE` and `ACCEPT_ARREST`; `PAY_BAIL`/`SERVE_JAIL_TIME` recovery with day-rollover upkeep/autosave and loaded-state jail invariants; save schema v4 with content-aware `migrateV3ToV4` (legacy `arrested`→booked `jailed`, playing/encounter preserved without `jail`, v1/v2 chained to v4); pure `justice-selectors.ts`, `BribeScreen`/`JailScreen` replacing `ArrestScreen`, nine-button pause layout, UIScene wiring/events/toasts/audio, updated unit/content/migration/integration/replay/selector/screen tests and Playwright E2E (`risk.spec.ts`, `saves.spec.ts`, `justice.spec.ts`), synchronized README/NOTES/AGENTS/architecture/QA/browser-automation docs, and AC22. No new dependencies or Docker changes; host/manual browser QA and Docker-level verification remain skipped/pending because the agent container lacks a browser binary and `docker` CLI.
