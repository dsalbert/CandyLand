# Tasks

## 1. Channel content, validation, and time cost

- [x] 1.1 Add `internet`, `home`, and `car` passive channel definitions plus `passiveSaleTimeCostMinutes` (`20`) to `src/content/dataset.ts` and bump `CONTENT_VERSION` to `1.3.0`; verify content-validation tests cover the shipped channel set and version.
- [x] 1.2 Extend `BalanceConfig`/validation and channel content validation rules (passive/locked unlock requirements, active vs passive upkeep/capacity restrictions, passive order time); verify tests cover valid shipped data and each rejection case.
- [x] 1.3 Update `docs/architecture.md` content/balance tables and channel formulas with the shipped values; verify documented values match dataset/tests.

## 2. Channel unlock, passive orders, upkeep, and capacity

- [x] 2.1 Add `UNLOCK_CHANNEL` and `RUN_PASSIVE_SALE` command types/catalogs/time mapping and new events (`PassiveSaleCompleted`, `PassiveSaleRejected`, `UpkeepCharged`, `ChannelLocked`); verify typecheck and catalog/time-cost tests.
- [x] 2.2 Implement shared unlock-requirement checks and `UNLOCK_CHANNEL` handler (money/item consumption, skill checks, no RNG/time, all-or-nothing errors, emitted events); verify unit tests for success and each rejection.
- [x] 2.3 Add `computePassiveSalePreview` and `RUN_PASSIVE_SALE` handler (passive/unlocked/stock validation, one RNG draw, no-NPC formula, success/rejection state, XP/levels, heat/encounter, time, events); verify unit tests for preview, success, rejection, each invalid input, and encounter threshold.
- [x] 2.4 Implement daily upkeep in `channel-system.ts` and wire it in `transition.ts` after successful day-incrementing commands that remain `playing`; verify tests for paid upkeep, insufficient funds locking, multiple channels/order, encounters/arrest, invalid commands, and RNG isolation.
- [x] 2.5 Implement `getInventoryCapacity`/`getMaxPossibleInventoryCapacity`, update `BUY_CANDY_STOCK` capacity checks and loaded-state validation; verify tests for expanded cap, cap rejection, and post-repossession load validation.
- [x] 2.6 Add integration/replay/save-load tests including passive orders and upkeep, and update existing tests for new initial channel runtime entries/content version; verify `npm run test -- tests/core tests/content tests/integration` passes.

## 3. Schema v3 migration

- [x] 3.1 Bump `CURRENT_SCHEMA_VERSION` to `3`, add content-aware `migrateV2ToV3` channel backfill and register it from version `2`; verify migration tests for v2→v3, v1→v3, preserved progress/RNG/contentVersion, and unknown-entry rejection.
- [x] 3.2 Update save/import/export/manager/integration/E2E fixtures and assertions from schema `2`/content `1.2.0` to schema `3`/content `1.3.0` as appropriate; verify `npm run test` passes.

## 4. Channel selectors and pause-menu UI

- [x] 4.1 Add pure `src/ui/selectors/channel-selectors.ts` (channel rows, badges, unlock requirements/reasons, capacity, initial selection, order view/preview/error) and export from `src/ui/index.ts`; verify selector unit tests cover locked/unlocked/active/requirements/orders/empty stock/errors.
- [x] 4.2 Build `ChannelsScreen` with four-channel list, details, unlock and passive order controls (change candy, quantity, preview), inline errors, in-place refresh after success, Escape/cancel back to Pause, bounded wrapping, and layout within `640×360`; verify screen wiring/source tests and layout contract.
- [x] 4.3 Add `Channels` pause button (8-button layout), update pause panel/button geometry and `'channels'` modal kind, wire `UIScene` dispatch/refresh/toasts/audio and event handling; verify typecheck, input/modal tests, pause layout test, and new UI tests.
- [x] 4.4 Update `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, and `docs/qa/vertical-slice-checklist.md` for passive channels, schema v3, AC21, controls, and host/browser QA steps; verify docs are consistent with defaults and commands.

## 5. Verification and environment review

- [x] 5.1 Confirm no new dependencies/services/runtime requirements were introduced and `Dockerfile`/`docker-compose.yml` remain unchanged and statically aligned; record Docker-level verification skipped because `docker` is unavailable.
- [x] 5.2 Run `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npx openspec validate add-passive-sales-channels --strict`, and `git diff --check`; verify all succeed and record skipped browser/Docker manual QA in the QA checklist results log.

## Workflow follow-up

- [x] Review, sync specs into main specs, and archive the change after verification.
