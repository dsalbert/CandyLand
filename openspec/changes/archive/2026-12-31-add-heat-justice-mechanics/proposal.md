# Proposal

## Why

CandyLand's risk loop currently has only two heat levers: risky actions raise heat, and charity or an encounter bribe lower it. Heat never cools through careful play, proactive bribery is unavailable outside a threshold encounter, and arrest is a terminal dead end that only load/new-game recovery can leave. This leaves the police/heat fantasy incomplete and forces a full run reset on any failed bribe or accepted arrest. This change adds deterministic passive heat decay, proactive bribery outside encounters, and a non-terminal jail/bail/confiscation cycle with full UI and save-migration coverage.

## What Changes

- Add `heatDecayMinutesPerPoint` (default `60`, positive integer) and deterministic action-time passive heat decay for valid commands that start and end in `playing`: subtract `min(heat, floor(absoluteMinutes(next)/minutesPerPoint) - floor(absoluteMinutes(prev)/minutesPerPoint))` from heat, emit `HeatDecayed` then `HeatChanged` when heat decreases, and never decay on invalid, frame-sync, encounter, or jail paths.
- Add proactive bribery outside encounters via `BRIBE_POLICE`: valid only while `playing`, heat at least `proactiveBribe.minHeat` (default `1`), and money at least `proactiveBribe.cost` (default `30`); consume exactly one seeded RNG draw, increment `stats.bribesAttempted`, advance `bribeTimeCostMinutes` (5), and apply deterministic success (deduct cost, reduce heat by `20` default) or failure (keep money, add `failureHeatIncrease` `20` heat, potentially triggering an encounter). Defaults: `successChance` `0.6`, `heatReduction` `25`, `minHeat` `1`.
- Replace terminal `arrested` status with non-terminal `jailed` status and booking: failed encounter bribe or `ACCEPT_ARREST` enters `jailed`, stores `jail = { releaseDay: clock.day + jail.sentenceDays, bailAmount: jail.bailCost }` (defaults `sentenceDays` `1`, `bailCost` `100`), clears the encounter, confiscates floor percentage of money (`25%` default) and each candy stack (`50%` default) in content order, and clamps heat to `jail.heatAfterBooking` (`25` default).
- Add `PAY_BAIL` and `SERVE_JAIL_TIME` as the only valid commands while `jailed`: bail requires and deducts `bailAmount`, advances `bailTimeCostMinutes` (default `10`), clears jail, and returns to `playing`; serving advances by remaining sentence days (`releaseDay - clock.day`, 1440 minutes per day), clears jail, and returns to `playing`; neither consumes RNG, and both allow normal day-rollover upkeep/autosave when release advances a day.
- Add events `HeatDecayed`, `ProactiveBribeAccepted`, `ProactiveBribeRejected`, `JailBooked`, `BailPaid`, and `JailTimeServed`; keep `PlayerArrested`, `BribeAccepted`, and `BribeRejected` for existing flows.
- Bump `CONTENT_VERSION` to `1.4.0` for the new balance fields and bump `CURRENT_SCHEMA_VERSION` to `4`; add content-aware `migrateV3ToV4` converting legacy schema v3 `arrested` saves into valid `jailed` states with booking terms/confiscation/heat reset, while preserving playing/policeEncounter states, progress, RNG, metadata, and unknown entries for validation; v1/v2 saves migrate through `1 -> 2 -> 3 -> 4`.
- Add pure `justice-selectors.ts`, a pause-menu `Bribe` entry and `BribeScreen` (`bribe` modal over `pause`), and a `JailScreen` (`jail` modal replacing `ArrestScreen`), with 9-button pause layout fitting `640×360`; no new global hotkey or input-precedence rule.
- Add unit, content-validation, migration, integration, replay, selector, and screen/layout tests; update `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, `docs/qa/vertical-slice-checklist.md`, and add AC22.
- No new npm packages, system packages, services, ports, volumes, or environment variables are required.

## Capabilities

### New Capabilities

- `heat-and-justice`: deterministic passive heat decay, proactive bribery outside encounters, jail booking/bail/serving-time/confiscation rules, related balance validation and events, and the Bribe/Jail UI screens and selectors.

### Modified Capabilities

- `risk-and-consequences`: encounter bribe failure and accepted arrest now book the non-terminal `jailed` state with confiscation/bail/sentence rules; the old terminal-arrest requirement and old arrest-screen requirement are removed.
- `save-management`: schema version bumps to `4` with content-aware v3→v4 jail migration; manual saves and autosave explicitly treat `jailed` like the former `arrested` blocked state while preserving day-rollover autosave after jail release.

## Impact

- **Core:** `content/content-schemas.ts`, `content/validate-content.ts`, `types/common.ts`, `state/GameState.ts`, `state/initial-state.ts`, `state/SaveEnvelope.ts`, `commands/Command.ts`, `commands/command-catalog.ts`, `events/GameEvent.ts`, `events/event-catalog.ts`, `engine/transition.ts`, `engine/validate-loaded-state.ts`, `engine/save-eligibility.ts`, `systems/risk-system.ts`, `systems/police-system.ts`, new `systems/justice-system.ts`, `systems/time-system.ts`, `save/migrations/migration-registry.ts`, and `src/core/index.ts`.
- **Content:** `src/content/dataset.ts` (new balance defaults) and `src/content/content-version.ts` (`1.4.0`).
- **UI/Game:** new `src/ui/selectors/justice-selectors.ts`, `src/ui/screens/BribeScreen.ts`, `src/ui/screens/JailScreen.ts` (replacing `ArrestScreen.ts`), `src/ui/ModalStack.ts`, `src/ui/theme/layout.ts`, `src/ui/screens/PauseMenuScreen.ts`, `src/game/scenes/UIScene.ts`, and related selector/screen/layout tests.
- **Docs:** `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, and `docs/qa/vertical-slice-checklist.md`.
- **Acceptance criteria:** adds AC22 (passive heat decay, proactive bribery, jail/bail/confiscation, schema v4 migration, Bribe/Jail UI) in `docs/architecture.md`; existing AC1–AC21 remain covered except the terminal-arrest behavior explicitly replaced here (AC10/AC12 jail recovery wording updated during docs sync).
- **Environment Impact:** No new dependencies, native modules, browser tooling, system packages, services, ports, volumes, tmpfs mounts, or environment variables. `Dockerfile` and `docker-compose.yml` remain unchanged; Docker-level verification is skipped in the agent container because the `docker` CLI is unavailable, verified by static review only. Live browser QA remains a host-side step because no browser binary is required/available in the default agent environment.
