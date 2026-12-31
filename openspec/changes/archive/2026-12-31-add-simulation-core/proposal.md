# Proposal

## Why

CandyLand needs trustworthy, deterministic gameplay rules before any Phaser scenes or canvas menus are built. The architecture critique found missing restock flow, ambiguous police/bribe resolution, an exploitable charity formula, an undefined time driver, inconsistent sales field names, and save-model defects. Implementing a headless, strongly typed simulation core first lets those contracts be verified with fast tests and keeps the rules independent of rendering.

This is the second of four sequential changes replacing `add-vertical-slice`.

## What Changes

- Add core ports (`SaveStorage`, `Clock`, `IdGenerator`), `TransitionDependencies` (transition receives `{ content }` only; clock/IDs stay in session/save dependencies), branded IDs, typed `GameState`, `SaveEnvelope`, runtime state interfaces, and initial state (no `eventLog`, single `schemaVersion` on the envelope, `contentVersion` included).
- Add seeded `mulberry32` RNG with deterministic string hashing, persisted `RngState`, deterministic game/encounter IDs, and RNG isolation for invalid commands.
- Add action-based game clock (day 1, 08:00, action minute costs, 1440-minute rollover) and 24-hour formatting.
- Add content schemas, `ContentRegistry`, balance defaults, and startup validation (unique IDs, references, numeric ranges, dialogue graphs/actions, bribe `heatReduction >= 1`, charity minimums, map marker references).
- Add inventory operations and the supplier `BUY_CANDY_STOCK` restock loop with money/stock-cap validation.
- Add the corrected integer, all-or-nothing sales formula and outcomes; add zero-stock rejection semantics.
- Add bounded heat with text label bands, threshold encounters from any heat-increasing action, explicit `OFFER_BRIBE` and `ACCEPT_ARREST` commands, failed-bribe-no-deduction, arrest terminal behavior, and action-based save restrictions.
- Add integer-scaled charity donation and bounded reputation with a split-donation anti-exploit guarantee.
- Add `SaveManager` with fixed slots (three manual + autosave), corrupted-slot isolation, storage errors, overwrite/delete/continue selection with deterministic timestamp tie-break, unavailable-storage degradation with active-session export, migrations, import target-slot override, content/position validation, and export/import validation.
- Add headless unit, content-validation, integration, determinism, and economic-sanity tests with an in-memory storage adapter.

## Capabilities

### New Capabilities

- `simulation-core`: Deterministic simulation invariants, action-based time, seeded RNG, deterministic identifiers, and content validation.
- `inventory-management`: Inventory quantities, stack rules, supplier stock purchases, and separation of channel unlocks from item stacks.
- `candy-sales`: Sale validation, integer pricing/success/risk formulas, all-or-nothing resolution, success/rejection outcomes, and zero-stock handling.
- `risk-and-consequences`: Bounded heat and labels, police encounters, bribe/surrender resolution, terminal arrest, and scaled charity/reputation.
- `save-management`: Versioned save envelopes, fixed slots, continue selection, storage errors, corrupt-slot isolation, migrations, import/export semantics, and deterministic restore.

### Modified Capabilities

None. These are new capabilities; no existing main specs exist yet.

## Environment Impact

- Adds simulation/core test dependencies already planned for the toolchain (`vitest`, TypeScript); no new system packages, services, ports, volumes, or runtime tools are introduced.
- No Dockerfile or docker-compose.yml changes are required by this change beyond the environment established in `bootstrap-project`. If implementation discovers a new tool or dependency needing system support, update both files in the same change.

## Impact

- Creates core source modules, content schemas/dataset, core ports, and extensive tests under `tests/core`, `tests/content`, and `tests/integration`.
- Defines behavioral contracts in five new capability specs that later world/UI changes will build upon and extend.
- Updates no browser-facing code; keeps `src/core` free of Phaser and DOM APIs.
