# CandyLand

## General idea about the game

CandyLand is a game about a pusher who is selling candy. The game has SNES aesthetics like RPGs from the 16-bit era (Chrono Trigger, Final Fantasy VI, EarthBound, etc.).

The game is set in a city with about two districts. Each district has its own characteristics and people. Gameplay aspects that cannot be shown visually are handled through UI menus, such as inventory, character stats, skill tree, city map, and similar screens.

There is no ending for now. You earn money by selling candy.

### Tone and naming

The tone is playful and slightly satirical 16-bit RPG: candy is treated like a valuable contraband, with whimsical product names (for example `Sour Strawberry`), quirky neighborhood characters, and fictional patrol/authority names. Keep names lighthearted and clearly fictional rather than gritty or tied to real-world substances or real police units. UI copy should feel like a 16-bit RPG menu with short, clear lines.

## Selling channels

Candy sales can eventually happen in several ways:

- **Street:** active, immediate corner sales (the vertical slice implements this).
- **Internet:** first hire a hacker; passive/batch orders with digital risk.
- **Home:** rent an apartment; recurring rent upkeep, safer storage/selling.
- **Car:** buy a car; mobility/capacity, traffic risk.

The data model reserves `mode`, `upkeepCostPerDay`, and `capacityBonus` on sales channels so future channels do not force a rewrite. Only the active street channel is implemented in the vertical slice.

## Police, heat, and charity

There is a police force trying to stop you, so you have to be careful. Each risky interaction adds to a heat counter; once it reaches 100%, you are arrested. You can reduce the counter by being careful and avoiding risky situations, and by doing good things in the city such as donating to charity or helping people. You can also bribe a police officer to reduce the counter or to get away with something; bribing carries its own risk.

Decisions and deferrals for the vertical slice:

- **Heat** is global and bounded `0..100`. Any action that pushes it to 100 triggers a police encounter, including a rejected sale.
- **Bribing during an encounter** is the only bribe path in the slice. A successful bribe costs money and lowers heat below 100; a failed bribe keeps the money but leads to arrest. The player can always choose to accept arrest.
- **Proactive bribery** outside an encounter and **passive heat decay** ("being careful") are intentionally deferred to a later version.
- **Charity** scales heat reduction and reputation with donation amount using integer formulas, so small repeated donations cannot exploit it. Reputation is tracked (`0..100`) for future NPC trust/pricing effects but does not change prices in the slice.
- **Arrest** is terminal for the current run in the vertical slice (load a save or start a new game). A future version may replace this with jail/bail/confiscation.

## Inventory and key items

Inventory stores stackable candy and consumable item quantities. Unlockable assets such as a car, apartment lease, hacker retainer, or channel access are represented as channel unlocks/leases rather than tradeable candy stacks. For the MVP, `ItemDefinition.kind` is `'candy' | 'consumable'`; `'key'` is reserved for future non-channel story items (not car, apartment, or hacker unlocks) and is not part of MVP item definitions or inventory stacks.

## Technology

- **Stack:** TypeScript 7.1 + Vite 8.4 + Vitest 5.1 + Phaser 4.3 (WebGL), with in-canvas Phaser UI for the first version at a `640×360` logical resolution (`320×180` world view) and a bitmap font.
- **Architecture:** Framework-agnostic simulation core using commands, events, serializable state, action-based time, seeded `mulberry32` RNG, content validation, and versioned saves. Ports live in `src/core/ports/`.
- **Presentation:** Phaser scenes/Tiled maps for the city; reusable canvas UI widgets for HUD, dialogue, inventory, sales, supplier, save/load, police, charity, and arrest screens.
- **Persistence:** JSON save envelope behind a storage port; `localStorage` for the MVP, IndexedDB later if needed; JSON export/import with explicit target-slot handling; three manual slots plus one autosave slot.
- **Browser target:** Static production build with no backend for the MVP and `base: './'` for subpath hosting. The in-game internet-sales channel is simulated logic, not real networking.
- **WASM:** Not required initially. A Rust/WASM simulation core can be added later if profiling shows a real need.
- **Environment:** Node `>=22.20.0`; Docker/compose provide the reproducible dev environment with Vite/preview servers bound to `0.0.0.0` inside the container.
- **Architecture spec:** [docs/architecture.md](docs/architecture.md)
- **Architecture critique and resolution map:** [ARCHITECTURE_CRITICE.md](ARCHITECTURE_CRITICE.md)

## OpenSpec changes

The original `add-vertical-slice` plan was split into four sequential changes:

1. [`bootstrap-project`](openspec/changes/bootstrap-project/) — toolchain, `base: './'`, core boundary enforcement, Docker alignment (implemented; archive after review).
2. [`add-simulation-core`](openspec/changes/add-simulation-core/) — pure deterministic rules, clocks, RNG, content validation, inventory/sales/risk/save contracts.
3. [`add-world-exploration`](openspec/changes/add-world-exploration/) — Tiled map contract, movement/collision/camera, interaction targets, transform sync.
4. [`add-canvas-ui-and-saves`](openspec/changes/add-canvas-ui-and-saves/) — canvas UI, dialogue choices, all screens, browser saves, audio, QA.

Each change must pass `npx openspec validate <change-id> --strict` before implementation.
