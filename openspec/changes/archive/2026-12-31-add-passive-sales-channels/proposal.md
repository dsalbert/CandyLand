# Proposal

## Why

CandyLand already models `SalesChannelDefinition.mode`, `upkeepCostPerDay`, `capacityBonus`, `unlockRequirements`, and per-channel runtime state, but the shipped game still exposes only the default active `street` channel. Players can only sell in person and cannot invest money into the internet, home, or car channels described in `NOTES.md`. Adding deterministic passive channels gives earnings a meaningful sink, adds daily upkeep pressure, expands inventory capacity, and turns the reserved channel model into playable mechanics.

## What Changes

- Add three passive channel definitions to the shipped content dataset and bump `CONTENT_VERSION` to `1.3.0`:
  - `internet` — `$80` unlock, price `x0.9`, risk `x0.5`, success bonus `+10%`, no upkeep or capacity bonus.
  - `home` — `$120` unlock, price `x1.0`, risk `x0.5`, success bonus `+5%`, `$10/day` upkeep, `+10` per-item capacity.
  - `car` — `$200` unlock, price `x1.1`, risk `x0.75`, success bonus `+0%`, `$5/day` upkeep, `+20` per-item capacity.
- Add `passiveSaleTimeCostMinutes` (default `20`) to `BalanceConfig` with integer validation.
- Add the deterministic, playing-only `UNLOCK_CHANNEL` command (`{ channelId }`): validates the locked channel and all unlock requirements, deducts money/item costs, checks skill ranks, consumes no RNG or time, and emits `ChannelUnlocked` plus `MoneyChanged`/`InventoryChanged` when costs are paid.
- Add the deterministic, playing-only `RUN_PASSIVE_SALE` command (`{ channelId, candyId, quantity }`): requires an unlocked passive channel, validates stock, resolves one seeded RNG roll for the whole quantity with a no-NPC passive sale formula, applies money/stock/heat/time/XP/level/stat updates, and emits passive sale events. Adds `PassiveSaleCompleted`, `PassiveSaleRejected`, `UpkeepCharged`, and `ChannelLocked` events.
- Add daily upkeep and capacity bonuses: when a valid domain command advances `clock.day` while still `playing`, unlocked channels with `upkeepCostPerDay` are charged in content order or locked when unaffordable; unlocked `capacityBonus` expands per-item inventory capacity used by restocking; loaded-state validation permits up to total possible channel capacity.
- Add pure channel selectors and a pause-menu `Channels` screen for viewing channels, unlocking them, selecting owned candy/quantity, previewing passive orders, and running orders, with inline errors, refresh after success, and no new global hotkey.
- Bump the save schema to version `3` and add a content-aware `migrateV2ToV3` migration that backfills runtime entries for newly added channels while preserving existing progress/RNG/contentVersion; schema v1 saves still migrate through v2 to v3.
- Add unit, content, migration, integration, replay, selector, and screen tests; update `README.md`, `NOTES.md`, `docs/architecture.md`, `AGENTS.md`, and the manual QA checklist (including a new AC21).
- No new npm packages, system packages, services, ports, volumes, or environment variables are required.

## Capabilities

### New Capabilities

- `sales-channels`: passive channel content and validation, channel unlock requirements and costs, deterministic passive order preview/resolution, daily upkeep and grace/repossession behavior, capacity bonuses, channel events/time costs, and the Channels view-model and pause-menu screen.

### Modified Capabilities

- `save-management`: schema version bumps to `3`; schema v2 saves migrate to v3 by content-aware channel runtime backfill, and v1 saves migrate through both steps without changing stored data on disk until saved.

## Impact

- **Core:** `content/content-schemas.ts`, `content/validate-content.ts`, `commands/Command.ts`, `commands/command-catalog.ts`, `events/GameEvent.ts`, `events/event-catalog.ts`, `engine/transition.ts`, `engine/validate-loaded-state.ts`, `systems/time-system.ts`, `systems/economy-system.ts`, `systems/channel-system.ts`, `systems/restock-system.ts`, new `systems/passive-sales-system.ts`, `state/SaveEnvelope.ts`, `save/migrations/migration-registry.ts`, and tests.
- **Content:** `src/content/dataset.ts` (three passive channels and passive order time), `src/content/content-version.ts` (`1.3.0`), validation tests.
- **UI/Game:** new `src/ui/selectors/channel-selectors.ts`, new `src/ui/screens/ChannelsScreen.ts`, `src/ui/theme/layout.ts`, `src/ui/ModalStack.ts`, `src/ui/screens/PauseMenuScreen.ts`, `src/game/scenes/UIScene.ts`, and UI tests.
- **Docs:** `README.md`, `NOTES.md`, `docs/architecture.md`, `AGENTS.md`, `docs/qa/vertical-slice-checklist.md`.
- **Acceptance criteria:** adds AC21 (passive channels, upkeep, capacity bonus, Channels screen) and extends AC12/AC17/save-migration coverage for schema v3 and capacity-aware restocking.
- **Environment Impact:** No new npm dependencies, system libraries, services, ports, volumes, or environment variables. `Dockerfile` and `docker-compose.yml` remain unchanged; Docker-level verification is skipped in the agent container because the `docker` CLI is unavailable, and live browser QA remains a host-side step because no browser binary is required/available in the default agent environment.
