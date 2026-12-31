# Tasks

## 1. Balance content, validation, and versioning

- [ ] 1.1 Add `heatDecayMinutesPerPoint` (`60`), `proactiveBribe` (`cost` `30`, `successChance` `0.6`, `heatReduction` `25`, `failureHeatIncrease` `20`, `minHeat` `1`), and `jail` (`sentenceDays` `1`, `bailCost` `100`, `bailTimeCostMinutes` `10`, `confiscateMoneyPercent` `25`, `confiscateCandyPercent` `50`, `heatAfterBooking` `25`) to `BalanceConfig` and `src/content/dataset.ts`; bump `CONTENT_VERSION` to `1.4.0`; verify content-schema/typecheck tests and shipped-dataset assertions.
- [ ] 1.2 Extend `validate-content.ts` with readable range/integer checks for all new balance fields (including `minHeat` `1..99` and `heatAfterBooking` `0..99`); verify content-validation tests cover valid shipped data and each rejection case.
- [ ] 1.3 Update `docs/architecture.md` content/balance tables, state/command/event/persistence sections, and AC22 once implementation lands; verify documented defaults match `dataset.ts` and tests.

## 2. State, commands, events, and core justice rules

- [ ] 2.1 Change `GameStatus` to `'playing' | 'policeEncounter' | 'jailed'`, add optional `jail: { releaseDay: number; bailAmount: number }` to `GameState`, handle cloning in `cloneGameState`, keep initial states without `jail`; verify state/typecheck tests and loaded-state invariant tests.
- [ ] 2.2 Add `BRIBE_POLICE`, `PAY_BAIL`, and `SERVE_JAIL_TIME` command types/catalog entries/time mapping and events `HeatDecayed`, `ProactiveBribeAccepted`, `ProactiveBribeRejected`, `JailBooked`, `BailPaid`, `JailTimeServed`; verify typecheck, command/event catalog, and time-cost tests.
- [ ] 2.3 Implement deterministic passive heat decay in post-processing (`transition` after handler/upkeep events, only when previous and result status are both `playing`, using absolute clock minutes), with no RNG and exact `HeatDecayed` then `HeatChanged` ordering; verify unit tests for hour boundary, clamp at zero, day-rollover order, non-playing paths, and replay determinism.
- [ ] 2.4 Implement `BRIBE_POLICE` in `justice-system.ts` (validation, one RNG draw, time advance, `stats.bribesAttempted`, success/failure state and events, failure-triggered encounter); verify unit tests for success, failure, threshold encounter, invalid/unaffordable/low-heat/non-playing commands, and RNG/clock isolation.
- [ ] 2.5 Implement jail booking helper (terms, floor-percent money/candy confiscation in content order, heat clamp, ordered events) and update `OFFER_BRIBE` failure and `ACCEPT_ARREST` to enter `jailed`; verify unit tests for default and zero-percent confiscation, rounding, post-advance clock release day, and event order.
- [ ] 2.6 Implement `PAY_BAIL` and `SERVE_JAIL_TIME`, update transition status gates for `jailed`/`policeEncounter`/`playing`, and preserve existing post-command upkeep/autosave rules on jail release; verify unit tests for bail affordability/rejection, serve days/time/events, blocked jail commands, day-rollover upkeep, and autosave eligibility.
- [ ] 2.7 Extend loaded-state validation for `jailed`/`jail` invariants (presence iff jailed, integer `releaseDay >= clock.day`, nonnegative integer `bailAmount`) and unknown-status rejection; verify validation tests for valid and invalid jail states.

## 3. Schema v4 migration and persistence

- [ ] 3.1 Bump `CURRENT_SCHEMA_VERSION` to `4` and add content-aware `migrateV3ToV4` (legacy `arrested` -> booked `jailed` with deterministic terms/confiscation/heat reset; preserve playing/policeEncounter, progress, RNG, metadata, and unknown entries; v1/v2 chain through `1 -> 2 -> 3 -> 4`); verify migration tests and fixture coverage for v1/v2/v3 saves including legacy arrested state.
- [ ] 3.2 Update save/import/export/manager/integration fixtures and assertions from schema `3`/content `1.3.0` to schema `4`/content `1.4.0`, including rejected future-version and invalid-jail-state loads; verify save/import/export/load tests pass with stored data untouched until save.
- [ ] 3.3 Add integration/replay/save-load tests for decay + proactive bribe + jail/bail/serve sequences across save/load and fresh deterministic sessions; verify `npm run test -- tests/core tests/content tests/integration` passes.

## 4. Justice selectors and canvas UI

- [ ] 4.1 Add pure `src/ui/selectors/justice-selectors.ts` (`selectProactiveBribeView`, `selectJailView`) and export from `src/ui/index.ts`; verify selector unit tests for affordability, availability/reasons, 9-button pause layout, and safe jail fallback.
- [ ] 4.2 Build `BribeScreen` (`bribe` modal over pause) with stats, availability, Offer Bribe/Back actions, inline errors, in-place refresh, Escape back to Pause, and no new hotkey; verify screen wiring/source tests and layout fit within `640×360`.
- [ ] 4.3 Replace `ArrestScreen` with `JailScreen` (`jail` modal replacing `arrest`) showing run summary, bail cost/eligibility, release day, Pay Bail, Serve Time, Load Game, and New Game with world/saving blocked and Escape disabled; verify screen/recovery tests and modal input tests.
- [ ] 4.4 Add `Bribe` pause button and update 9-button layout/constants, `ModalKind` (`bribe`, `jail`, remove `arrest`), `UIScene` opening/dispatch/status sync/toasts/audio for new events, and accessibility/focus rules; verify pause layout tests, modal/input tests, event handling tests, and E2E selector updates.
- [ ] 4.5 Update `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, and `docs/qa/vertical-slice-checklist.md` (including AC22, schema v4, commands/events/defaults, controls, and host/browser QA steps); verify docs match defaults/commands and `git diff --check`.

## 5. Verification, environment review, and QA notes

- [ ] 5.1 Confirm no new dependencies/services/runtime requirements were introduced and `Dockerfile`/`docker-compose.yml` remain unchanged and statically aligned; verify via static diff/review and record Docker-level verification skipped because `docker` is unavailable.
- [ ] 5.2 Run `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npx openspec validate add-heat-justice-mechanics --strict`, and `git diff --check`; verify all succeed.
- [ ] 5.3 Record host/manual browser QA skip when no browser binary is available (9-button pause layout, Bribe/Jail screens, schema v3->v4 browser migration, live toast/audio) and ensure automated selector/screen/layout tests cover the wiring; verify QA checklist results log updated.

## Workflow follow-up

- [ ] Review, sync delta specs into main specs (including related `game-shell`/`sales-channels`/`browser-qa-automation` wording during implementation/archive), and archive the change only after every task and verification passes.
