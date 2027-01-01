# Design

## Context

See `proposal.md` for motivation. The current justice loop (save schema `5`, content `1.6.0`) resolves jail only through `PAY_BAIL` or `SERVE_JAIL_TIME`. Core logic lives in framework-agnostic modules under `src/core` (commands, events, state, content validation, systems, save migrations, loaded-state validation), while confined Phaser/DOM presentation lives in `src/ui` plus `src/game/scenes/UIScene.ts`. `src/core` must remain deterministic, DOM-free, and content-registry-driven; only valid probability rolls consume seeded RNG draws. The shell has a nine-button pause menu and non-dismissible blocking modals for police encounter (`policeEncounter`) and jail (`jailed`).

## Goals / Non-Goals

**Goals:**
- Add a deterministic, optional court/trial mini-game reachable once per jail booking, with seeded argument rolls, time cost, and four verdicts.
- Keep all trial mechanics in core with content-validated balance and approaches, explicit command/event contracts, save schema `6` migration, and strict loaded-state validation.
- Present a non-dismissible `640×360` Court screen and extend the Jail screen without changing pause-button count, global hotkeys, or precedence rules.

**Non-Goals:**
- Real-time trial timers, dialogue-tree trials, lawyer skills, dynamic bail negotiation, reputation-based bail formulas, prison-cell gameplay, or multiple trial attempts per booking.
- New maps, assets, district content, UI dependencies, containers, or toolchain changes.
- Changing existing booking, bail, serving-time, heat-decay, or encounter-bribe semantics beyond the `trialUsed` flag and court status guards.

## Decisions

### State model: `court` status plus mutually exclusive `trial` runtime state

- Extend `GameStatus` with `'court'`; add `TrialRuntimeState { round, persuasion, usedApproachIds, releaseDay, bailAmount }` and optional `GameState.trial`, present if and only if `status === 'court'`.
- Extend `JailRuntimeState` with `trialUsed: boolean`; booking (`ACCEPT_ARREST`, failed encounter bribe) sets `trialUsed: false`; jailed verdicts set `true`. `REQUEST_TRIAL` moves `releaseDay`/`bailAmount` into `trial` and clears `jail`. `trial` and `jail` are never both set.
- Alternatives considered: keeping `status === 'jailed'` with a modal sub-state (rejected: shell/input/save guards and status screens key off `status`, and a distinct status gives deterministic command gating); storing trial state inside `jail` (rejected: would allow invalid mixed states and complicate validation).
- Loaded-state validation requires `status === 'jailed'` iff `jail` is present, `status === 'court'` iff `trial` is present, `trialUsed` boolean, `trial.round` in `1..rounds`, nonnegative integer `persuasion`, unique known `usedApproachIds` with length `round - 1`, nonnegative integer `releaseDay`/`bailAmount`, and `trialUsed` preserved as a boolean. When a jailed verdict returns to jail after trial time crossing the original release day, `releaseDay` is clamped to `max(originalReleaseDay, clock.day)` (before adding contempt days) so loaded jailed states always satisfy `releaseDay >= clock.day`.

### Content and balance contract (content `1.7.0`)

- Add `balance.court`: `rounds` (positive integer, default `3`), `persuasionToDismiss` (positive integer, default `4`), `persuasionToReduce` (positive integer, default `2`, `< persuasionToDismiss`), `argumentTimeCostMinutes` (nonnegative integer, default `10`), `bailReductionPercent` (`0..100` integer, default `50`), `bailIncreasePercent` (`0..100` integer, default `25`), `extraSentenceDays` (nonnegative integer, default `1`).
- Add `trialApproaches: TrialApproachDefinition[]` with unique nonempty IDs, nonempty name/description, finite `successChance` in `0..1`, finite nonnegative `reputationSuccessBonus`, and positive integer `persuasionPoints`. Shipped approaches: `calm-testimony` (`0.75`, `0`, `1`), `character-witness` (`0.45`, `0.4`, `1`), `procedural-motion` (`0.35`, `0.1`, `2`).
- Validation requires at least `rounds` approaches and that the sum of the `rounds` largest `persuasionPoints` is at least `persuasionToDismiss`, guaranteeing a dismissal is reachable with all successful arguments.
- Alternatives considered: hardcoding trial math in core (rejected: violates content-driven balance and content validation conventions); weighted random selection of arguments (rejected: removes player agency).

### Deterministic command/event and RNG contract

- `REQUEST_TRIAL {}`: valid only in `jailed` with valid `jail` and `trialUsed === false`. Moves terms into `trial` (`round: 1`, `persuasion: 0`, `usedApproachIds: []`), clears `jail`, sets `court`, emits `TrialRequested { releaseDay, bailAmount, rounds }`; no clock, RNG, money, or inventory change. Invalid requests return typed errors with unchanged state/clock/RNG/events.
- `PRESENT_ARGUMENT { approachId }`: valid only in `court` with `trial`, a known approach not in `usedApproachIds`. One seeded RNG draw per valid command uses `clamp01(successChance + reputationSuccessBonus * clamp01(reputation / maxReputation))` and the existing seeded-roll comparison convention. Success adds `persuasionPoints`; the approach is recorded; clock advances `argumentTimeCostMinutes`; `round` increments unless the final round ends the trial. Invalid commands consume no RNG/time and leave state/events unchanged.
- Events: add `TrialRequested`, `TrialArgumentPresented { approachId, success, persuasionGained, persuasion, chance }`, and `TrialVerdictReached { verdict, persuasion, releaseDay?, bailAmount? }`, registered in the event catalog and typed `GameEvent` union. Non-final round order is `TrialArgumentPresented`, `ClockAdvanced`; final round is `TrialArgumentPresented`, `TrialVerdictReached`, `ClockAdvanced`. Time and events follow existing post-processing conventions.
- Verdict selection on final round: `persuasion >= persuasionToDismiss` → `dismissed` (`playing`, `trial` cleared, `jail` absent); `>= persuasionToReduce` → `reduced` (`jailed`, `bailAmount = max(0, bailAmount - floor(bailAmount * bailReductionPercent / 100))`, original release day clamped, `trialUsed: true`); `>= 1` → `upheld` (original terms clamped, `trialUsed: true`); `0` → `contempt` (`releaseDay = clampedReleaseDay + extraSentenceDays`, `bailAmount = bailAmount + ceil(bailAmount * bailIncreasePercent / 100)`, `trialUsed: true`). Dismissal leaves `jail` absent and returns world control.
- Post-processing: passive heat decay runs only for valid commands starting and ending in `playing`, so court commands never decay heat. Day-rollover upkeep/autosave run only when a command increments the day and ends in `playing` (thus a final-round dismissal crossing midnight applies upkeep and may autosave; jailed verdicts and invalid/rejected commands do not). Manual save remains disabled outside `playing`.
- Alternatives considered: consuming RNG on `REQUEST_TRIAL` or verdicts (rejected: only probability rolls should consume draws); allowing a second trial (rejected: one-shot choice keeps stakes clear and avoids state growth).

### Save schema `6` and migration

- Increment `CURRENT_SCHEMA_VERSION` to `6`; add `migrateV5ToV6` registered after `migrateV4ToV5` and chained for `1→2→3→4→5→6`. It clones the envelope/state, adds `trialUsed: false` when `status === 'jailed'` and `jail` is an object without touching other fields, preserves non-jailed states and all progress/RNG/contentVersion/envelope metadata, and leaves stored data untouched until a new save. New saves emit schema `6` and content version `1.7.0`.
- Alternatives considered: making `trialUsed` optional (rejected: weakens loaded-state invariants and complicates UI availability); putting `trialUsed` on state root (rejected: jail booking lifetime belongs to jail terms).

### UI, input, and presentation

- Add pure selector `selectJusticeView`/extend `selectJailView` with trial availability and reason, and add pure `selectCourtView` (DOM/Phaser-free, exported via `src/ui/index.ts`) exposing round/max, persuasion, thresholds, reputation, approaches with computed effective chance/disabled availability, and action state. Keep chance math in one shared core/selector helper to avoid UI/core drift.
- Add non-dismissible `CourtScreen` and `court` modal kind plus a `court` input context (or jail-equivalent blocking context) in `UIScene`. `REQUEST_TRIAL` replaces the Jail modal with Court; a final verdict closes Court to the world (dismissed) or replaces it with the Jail modal (jailed). Escape/P/I/Tab/save are blocked while court; no new global hotkey or precedence rule. `JailScreen` adds a fifth action, Request Trial, disabled with a readable reason when `trialUsed` or unavailable, fitting within the existing `640×360` layout; screen-layout tests cover all buttons.
- Alternatives considered: making court a sub-panel of `JailScreen` (rejected: court has distinct commands/input blocking and should reuse modal lifecycle cleanly); adding keyboard shortcuts (rejected: menu action pattern is consistent with Bribe/Jail).

### Environment and boundaries

- **Dockerfile / docker-compose.yml:** No changes required. No new npm packages, system libraries, services, ports, volumes, environment variables, or browser/test tooling are introduced; all code uses existing TypeScript/Vite/Vitest/Phaser/Playwright setup. Docker-level verification (`docker compose config`, image build) is skipped in the agent container because the `docker` CLI is unavailable; host operators retain those checks.
- **Core boundary:** New court content config types and validation live under `src/core/content`; pure trial logic under `src/core/systems`; state/commands/events/migrations/validation under their existing core folders. No Phaser, DOM/browser APIs, `@content/@game/@ui/@platform` imports, dynamic imports, or non-deterministic APIs are added to core. `CourtScreen`/Phaser screen code stays in `src/ui/screens` and is not exported from DOM-free `src/ui/index.ts`; `check:boundaries` and `typecheck:core` verify the boundary.
- **UI resolution/input:** Screens render in the `640×360` logical canvas with existing bitmap font/theme tokens; no asset or resolution changes. Modal stack/input context additions are confined to `court`; existing `PAY_BAIL`/`SERVE_JAIL_TIME`/encounter/Bribe behavior is unchanged.

## Risks / Trade-offs

- [Three rounds can end with persuasion 0 and impose contempt on a player who picked risky arguments] → Show computed success chances/points and thresholds in the Court screen and make trial opt-in from jail; balance defaults keep `calm-testimony` at 0.75 so a baseline attempt is favorable.
- [Time advancing during trial could make `releaseDay < clock.day`] → Clamp jailed verdict release day to `max(originalReleaseDay, clock.day)` before contempt days and validate in core tests/loaded-state checks.
- [Schema bump touches many fixtures/assertions] → Add a dedicated `5→6` migration and chain tests, update all schema/content-version expectations and docs in one task, and keep the migration pure/preserving unknown entries for validation rejection.
- [Modal/status synchronization bugs can strand the player in court or block input] → Keep selection/layout pure and test `UIScene`/session transitions for request, non-final refresh, dismissed close, jailed replacement, and save/shortcut blocking.
- [Adding a fifth Jail button could overflow `640×360`] → Update layout tests to assert non-overlap/bounds for all five actions.

## Migration Plan

1. Land content (`1.7.0`, `balance.court`, approaches), schemas/registry/validation, and content tests.
2. Add core state/commands/events/trial system, status gates, validation, schema `6` + `5→6` migration, and core/replay/migration tests.
3. Add selectors, `CourtScreen`, Jail/Court modal wiring, input contexts, and selector/screen/integration tests.
4. Update docs/QA/AC26/E2E spec listing, run full verification, then archive the OpenSpec change and sync specs. Rollback before release is simply reverting the change; after release, schema `6` saves are not readable by a schema `5` build, so downgrade requires discarding or exporting/migrating saves manually.

## Open Questions

None.
