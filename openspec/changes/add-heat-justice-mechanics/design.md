# Design

## Context

See `proposal.md` — Why. CandyLand currently has `GameStatus = 'playing' | 'policeEncounter' | 'arrested'`, heat bounded `0..100`, encounter-only `OFFER_BRIBE`/`ACCEPT_ARREST`, and terminal arrest whose only recovery is loading a save or starting a new game (`NOTES.md` explicitly defers passive heat decay, proactive bribery, and jail/bail/confiscation). Time is action-based (`clock.day` / `clock.minutes`), RNG is seeded (`mulberry32`), saves are at schema `3` with content-aware migrations and `CONTENT_VERSION` `1.3.0`, and pause submenus (`City Map`, `Skills`, `Channels`) use pure selectors over a `ModalStack` with no new hotkeys.

## Goals / Non-Goals

**Goals:**

- Add deterministic passive heat decay driven only by action-based game time while playing.
- Add proactive bribery outside police encounters via `BRIBE_POLICE`, with one seeded RNG draw and clear success/failure consequences.
- Replace terminal arrest with a non-terminal `jailed` state: deterministic bail and sentence terms, confiscation of money/candy, `PAY_BAIL`, and `SERVE_JAIL_TIME`.
- Keep every rule deterministic, integer-safe, and free of wall-clock/random/browser APIs in `src/core`.
- Persist the new jail state through schema v4 with a real v3→v4 migration and preserve load/new-game recovery.
- Surface proactive bribery and jail in canvas UI with pure selectors, modal focus/input rules, and a fitting pause layout.
- Keep environment requirements unchanged; record Docker verification skipping.

**Non-Goals:**

- No new districts, NPCs, map objects, items, skills, sales channels, or supplier/charity content.
- No real-time heat ticker, wall-clock decay, background timers, or per-frame decay.
- No court/trial mini-game, prison cell interaction, lawyer skills, dynamic bail negotiation, or reputation-based bail formula.
- No new global hotkey or input-precedence rule; no new external dependencies.
- No live browser or Docker runtime verification in the agent container.

## Decisions

### 1. Balance content and validation (`CONTENT_VERSION` `1.4.0`)

Add to `BalanceConfig` and `src/content/dataset.ts`:

| Field | Default | Validation |
| --- | --- | --- |
| `heatDecayMinutesPerPoint` | `60` | integer `>= 1` |
| `proactiveBribe.cost` | `30` | integer `>= 1` |
| `proactiveBribe.successChance` | `0.6` | finite `0..1` |
| `proactiveBribe.heatReduction` | `25` | integer `>= 1` |
| `proactiveBribe.failureHeatIncrease` | `20` | integer `>= 1` |
| `proactiveBribe.minHeat` | `1` | integer `1..99` (`<= heatThreshold - 1`) |
| `jail.sentenceDays` | `1` | integer `>= 1` |
| `jail.bailCost` | `100` | integer `>= 1` |
| `jail.bailTimeCostMinutes` | `10` | integer `>= 0` |
| `jail.confiscateMoneyPercent` | `25` | integer `0..100` |
| `jail.confiscateCandyPercent` | `50` | integer `0..100` |
| `jail.heatAfterBooking` | `25` | integer `0..99` (`<= heatThreshold - 1`) |

Validation reports readable issues naming the offending field. Existing `bribe` and `charity` validation is unchanged. Bump `src/content/content-version.ts` to `1.4.0`; new saves record `contentVersion` `1.4.0`.

**Alternative considered:** Using fractional rates for confiscation. Rejected because integer percentages keep formulas exact and prevent floating-point drift in replay/persistence.

### 2. Passive heat decay on action-based time

No new state accumulator is needed: derive decay from the absolute action clock, replacing the starter 08:00 offset naturally by including the full day count:

```text
absoluteMinutes(clock) = (clock.day - 1) * 1440 + clock.minutes
decayPoints = floor(absoluteMinutes(nextClock) / heatDecayMinutesPerPoint)
            - floor(absoluteMinutes(prevClock) / heatDecayMinutesPerPoint)
heatReduced = min(state.heat, max(0, decayPoints))
```

- Runs in `transition` post-processing only when the command has no error, `previousState.status === 'playing'`, and `result.state.status === 'playing'`, and only when the clock advanced.
- Applied after handler events and after any day-rollover upkeep events; consumes no RNG and no extra time.
- When `heatReduced > 0`, decrement `heat` and append `HeatDecayed { amount: heatReduced, heat: nextHeat }` then `HeatChanged { heat, delta: -heatReduced, label }` after existing events.
- Invalid commands, frame-sync commands, commands ending in `policeEncounter` or `jailed`, and commands starting in `policeEncounter` or `jailed` (including encounter bribe success/failure and jail release) never apply passive decay.
- Because decay is derived from the persisted clock, save/load at any minute preserves the exact decay schedule with no migration field.

With defaults (`60` minutes/point), a valid command advancing one hour while staying `playing` reduces heat by 1; a 60-minute rest at 08:00 reduces heat by 1. `heatDecayMinutesPerPoint` remains configurable and validated.

**Alternative considered:** Storing a `heatDecayProgressMinutes` accumulator in `GameState`. Rejected because clock-derived elapsed intervals are simpler, save-compatible, and deterministic; the only trade-off is that decay triggers on interval boundaries rather than exactly N minutes after the last heat gain.

### 3. Proactive bribery outside encounters

Add `BribePoliceCommand { type: 'BRIBE_POLICE' }` (domain command) and handler in `justice-system.ts`:

1. Validate `state.status === 'playing'` (`INVALID_STATUS`), `state.heat >= balance.proactiveBribe.minHeat` (`HEAT_TOO_LOW`), and `state.money >= balance.proactiveBribe.cost` (`INSUFFICIENT_FUNDS`). Any failure returns unchanged state/clock/RNG/events.
2. Clone state, consume exactly one seeded RNG draw against `proactiveBribe.successChance`, and increment `stats.bribesAttempted`.
3. Always advance clock by `bribeTimeCostMinutes` (5) via `getActionTimeCostMinutes('BRIBE_POLICE', balance)`.
4. On success: subtract `cost`, reduce heat by `heatReduction` clamped `0..100`, emit `ProactiveBribeAccepted { cost, heatReduction, heat, money }`, `MoneyChanged`, `HeatChanged`, `ClockAdvanced` (in that order).
5. On failure: do not deduct money; apply `failureHeatIncrease` through shared `applyHeatGainInPlace` (clamps and may trigger `PoliceEncounterStarted`); emit `ProactiveBribeRejected { message, heatIncrease, heat }`, `HeatChanged`, `ClockAdvanced`, then `PoliceEncounterStarted` if triggered (matching sale event ordering). The failed attempt still counts in `stats.bribesAttempted`.
6. Post-processing heat decay runs only if the command ends in `playing` (so a failure that triggers an encounter does not decay, and day-rollover rules still apply if time crosses midnight).

**Alternative considered:** Reusing `OFFER_BRIBE` for proactive use. Rejected because `OFFER_BRIBE` has distinct encounter-only validation, cost, success chance, heat reduction, failure-to-jail behavior, and existing requirements; a distinct command and events keep both paths explicit and testable.

### 4. Jail booking, confiscation, bail, and serving time

Replace `GameStatus` member `'arrested'` with `'jailed'`. Add optional state field:

```ts
interface JailRuntimeState {
  releaseDay: number; // integer >= clock.day at booking; release at this day
  bailAmount: number; // nonnegative integer stored at booking (defaults to jail.bailCost)
}

interface GameState {
  // ...
  jail?: JailRuntimeState; // present iff status === 'jailed'
}
```

`cloneGameState` clones `jail` when present. Initial states have no `jail` property.

**Booking helper `enterJail(state, content, { encounterId?, message }): GameEvent[]`** mutates a cloned draft deterministically:

1. Clear `police.encounterId`, set `status = 'jailed'`, and set `jail = { releaseDay: clock.day + jail.sentenceDays, bailAmount: jail.bailCost }`.
2. Confiscate money using integer floor: `moneyConfiscated = floor(money * confiscateMoneyPercent / 100)`; subtract and clamp at 0.
3. Confiscate each candy stack in content item order: for each `item.kind === 'candy'` with owned `quantity > 0`, `candyConfiscatedForItem = floor(quantity * confiscateCandyPercent / 100)`; remove that amount (removing zero stacks) and emit `InventoryChanged` for affected items.
4. Clamp heat: `heat = min(heat, heatAfterBooking)` (booking normally starts at 100 and lands at 25).
5. Events in deterministic order: `PlayerArrested { encounterId?, message }`, `JailBooked { bailAmount, releaseDay, moneyConfiscated, candyConfiscated, heat, message }`, then `MoneyChanged` if money was confiscated, then `InventoryChanged` per affected candy stack in content item order, then `HeatChanged` if heat changed.
6. No RNG is consumed and no time is added by booking itself.

**Entry paths:**

- `ACCEPT_ARREST` (encounter only): clone, call `enterJail` with `encounterId` and message, return booking events. No RNG, no bribe fee, no clock advance (same timing as current acceptance), but now confiscates and resets heat per booking rules.
- `OFFER_BRIBE` failure (encounter only): clone, roll RNG once, advance clock by `bribeTimeCostMinutes` (capture `ClockAdvanced`), call `enterJail` using the post-advance clock day (so midnight rollover affects `releaseDay`), emit `BribeRejected`, booking events, then `ClockAdvanced` last. Failed bribe still does not deduct the bribe fee; confiscation still applies during booking. No bribe success path changes.

**`PAY_BAIL` (`{ type: 'PAY_BAIL' }`):**

- Valid only while `jailed` with a `jail` state and `money >= jail.bailAmount`; invalid/unaffordable returns state/clock/RNG unchanged (`INVALID_STATUS`, `INVALID_STATE`, `INSUFFICIENT_FUNDS`).
- Clone, deduct `jail.bailAmount`, delete `jail`, set `status = 'playing'`, advance clock by `bailTimeCostMinutes` (10) via time mapping, and emit `BailPaid { amount, money }`, `MoneyChanged`, `ClockAdvanced` in order. No RNG.

**`SERVE_JAIL_TIME` (`{ type: 'SERVE_JAIL_TIME' }`):**

- Valid only while `jailed` with a `jail` state (`INVALID_STATUS`/`INVALID_STATE`).
- `daysRemaining = max(0, jail.releaseDay - clock.day)`; clone, delete `jail`, set `status = 'playing'`, advance clock by `daysRemaining * 1440` minutes, and emit `JailTimeServed { daysServed: daysRemaining, releaseDay }`, `ClockAdvanced`. No RNG.
- Existing post-command rules apply because the final status is `playing`: if `clock.day` increased, daily upkeep is charged/locks channels and `shouldAutosave` triggers as for any valid playing day-rollover command. Passive heat decay is skipped because the command started in `jailed`. Serving from a release day already reached advances 0 minutes and still releases.

**Status gates in `transition`:**

- `jailed`: only `PAY_BAIL` and `SERVE_JAIL_TIME` are accepted; every other domain/frame-sync command rejects with unchanged state/clock/RNG.
- `policeEncounter`: only `OFFER_BRIBE` and `ACCEPT_ARREST` remain accepted.
- `playing`: `OFFER_BRIBE`, `ACCEPT_ARREST`, `PAY_BAIL`, and `SERVE_JAIL_TIME` reject as invalid status.
- `unknown/legacy arrested` statuses reject as unsupported after migration.

**Loaded-state validation:**

- Status must be `playing`, `policeEncounter`, or `jailed`; `police.encounterId` remains present iff `policeEncounter`.
- `jail` must be present iff `status === 'jailed'`; when present, `releaseDay` must be an integer `>= clock.day` and `>= 1`, and `bailAmount` must be a nonnegative integer.
- Existing heat/money/inventory/stat/runtime invariants remain.

**Alternative considered:** Making jail an instant release with only a fine, or fixed "serve N clicks". Rejected because a stored release day plus one-command sentence serving keeps time action-based, avoids click loops, gives bail a real money-vs-time choice, and keeps `SERVE_JAIL_TIME` deterministic across saves.

### 5. Commands, events, time mapping, and catalogs

- Add domain commands/catalog entries: `BRIBE_POLICE`, `PAY_BAIL`, `SERVE_JAIL_TIME`; update `KNOWN_COMMAND_TYPES`, `DOMAIN_COMMAND_TYPES`, `COMMAND_TYPES`, `transition` switch, and status gates.
- Add events/catalog entries: `HeatDecayed { amount, heat }`, `ProactiveBribeAccepted { cost, heatReduction, heat, money }`, `ProactiveBribeRejected { message, heatIncrease, heat }`, `JailBooked { bailAmount, releaseDay, moneyConfiscated, candyConfiscated, heat, message }`, `BailPaid { amount, money }`, `JailTimeServed { daysServed, releaseDay }`. Keep `PlayerArrested`, `BribeAccepted`, `BribeRejected`, `PoliceEncounterStarted`.
- `TimeCostCommandType` adds `'BRIBE_POLICE'` (uses `bribeTimeCostMinutes`) and `'PAY_BAIL'` (uses `balance.jail.bailTimeCostMinutes`); `SERVE_JAIL_TIME` computes minutes from stored `jail.releaseDay` and `clock.day` directly and is not in `getActionTimeCostMinutes`.
- `OFFER_BRIBE` failure now ends in `jailed` (not `arrested`), and current tests/fixtures that assert `arrested` are updated to the new jail outcomes.

### 6. Schema v4 and migration

- Bump `CURRENT_SCHEMA_VERSION` to `4` in `src/core/state/SaveEnvelope.ts`.
- Add `migrateV3ToV4(envelope, context)` registered from version `3`; require `context.content` (for `balance.jail`) and throw `SaveError('migration-missing', ...)` if absent, matching existing migrations.
- For any schema v3 state: clone state; if `status === 'arrested'`, convert via deterministic booking using current content `balance.jail`: set `status = 'jailed'`, `jail = { releaseDay: clock.day + sentenceDays, bailAmount: bailCost }`, apply money/candy floor-percent confiscation in content item order (removing zero stacks), and clamp heat to `heatAfterBooking` while preserving RNG/contentVersion/envelope metadata; do not add a clock advance or RNG draw. If legacy state fields needed for booking are malformed, leave them untouched for post-migration validation to reject rather than throwing unexpectedly.
- For `playing` and `policeEncounter` states, preserve state and progress unchanged and do not add `jail`; for unknown runtime entries, preserve them so post-migration validation still rejects. Set `schemaVersion = 4`.
- Schema v1/v2 saves continue through `1 -> 2 -> 3 -> 4` via the existing content-aware migrations. Stored data is not rewritten until a new save; imports validate after migration before writing target slot; legacy exports preserve raw stored envelope data; active-session and new saves emit schema `4` / content `1.4.0`.

**Alternative considered:** Keeping status `arrested` and adding jail fields without a schema bump. Rejected because the status meaning and enum change, old `arrested` saves need conversion into a resolvable jailed state, and schema bump makes old code reject newer saves cleanly.

### 7. UI, selectors, input, and layout

- Add pure `src/ui/selectors/justice-selectors.ts` exported from `src/ui/index.ts`:
  - `selectProactiveBribeView(state, content)` — heat/label, money, cost, success percent, heat reduction, failure heat increase, `minHeat`, affordability/heat eligibility, can-bribe, readable unavailable reason.
  - `selectJailView(state, content)` — clock text, money, heat, reputation, run summary fields (reusing arrest summary data), `bailAmount`, `releaseDay`, `bailAffordable`, can-pay-bail, can-serve-time, release-day text/description; safe fallback values if state lacks jail so screens can render a validation-safe error without crashing.
- Replace `ArrestScreen` with `JailScreen`:
  - Blocking non-dismissible modal kind `'jail'` replaces `'arrest'`; shows summary, jail terms (bail cost, release day), Pay Bail (disabled when unaffordable with reason), Serve Time, Load Game (opens save/load with saving disabled), and New Game. Load/new-game recovery remains available. Escape/cancel disabled while jailed; world actions and saving blocked.
  - Successful `PAY_BAIL` or `SERVE_JAIL_TIME` returns status to `playing`; `syncStatusScreens` closes the jail modal and returns world control (or opens encounter/jail if applicable).
- Add `BribeScreen` opened from a new `Bribe` pause-menu button:
  - Modal kind `'bribe'` pushed over `pause`; shows heat/money/cost/success chance/reduction/failure penalty/availability, Offer Bribe button (disabled when unavailable), inline validation/outcome message, Back action; Escape closes only Bribe back to Pause. Successful/failed proactive bribe not starting an encounter stays open, refreshes view, and shows result; a failure starting `policeEncounter` lets `syncStatusScreens` clear modals and open police encounter screen. No new global hotkey or precedence rule.
- Pause menu grows from 8 to 9 buttons (`Bribe` added): update `PAUSE_MENU_BUTTON_COUNT = 9` and `getPauseMenuButtonRect` spacing/height (e.g. 9 rows at 24px pitch, 20px height inside the existing `300×292` panel and `640×360` canvas without overlap). Update layout tests and selector-based E2E button access; no coordinate assumptions beyond layout helper.
- `UIScene`: wire `'bribe'` and `'jail'` modal kinds; open `BribeScreen` from Pause; replace arrest screen opening with jail screen for `status === 'jailed'`; handle new events for toasts/audio (`HeatDecayed` optional info/tone, `ProactiveBribeAccepted`/`Rejected`, `JailBooked`, `BailPaid`, `JailTimeServed`); `currentInputContext` treats `jail`/`bribe` as modal/blocked contexts appropriately, `updateWorldInputBlocked` blocks jailed.
- `HudScreen` already shows heat numeric + label; decay updates existing HUD via state subscription. Pure selectors keep all UI logic DOM/Phaser-free for Node tests.

**Alternative considered:** Adding proactive bribery as a new world interaction/NPC or global hotkey. Rejected because it needs map/content edits and input precedence changes; a pause submenu matches City Map/Skills/Channels and keeps the world layer untouched.

### 8. Related rules and coherence

- Manual saving remains allowed only while `playing`; `jailed` blocks saves like the old `arrested` state, while Load Game/New Game remain available from the jail screen as recovery.
- Autosave remains post-command `status === 'playing'` and day increased; jail booking never autosaves, but a `SERVE_JAIL_TIME` or `PAY_BAIL` release that advances into a new day can autosave the post-release state (including any upkeep deductions/locks).
- Daily upkeep keeps its post-command `status === 'playing'` rule: booking into `jailed` never charges upkeep; serving/bailing into `playing` after day rollover charges upkeep for elapsed days in content order exactly as other day-rollover commands.
- RNG effects: only `OFFER_BRIBE` and `BRIBE_POLICE` consume RNG draws (one each per valid probability attempt); `ACCEPT_ARREST`, booking, `PAY_BAIL`, `SERVE_JAIL_TIME`, and passive decay consume none. Invalid commands consume none and leave state/clock/RNG/events unchanged.
- Event ordering summary: existing commands keep handler event order with `ClockAdvanced` before post-processing (upkeep, then decay where eligible); proactive bribe success/failure, jail booking, bail, and serve emit in the exact orders documented above; `PoliceEncounterStarted` remains appended after `ClockAdvanced` when a heat-gaining command reaches 100.
- Content/validation docs: architecture §6/§7/§10/§13, `NOTES.md` police/heat/charity deferred items, `AGENTS.md` invariants, `README.md` command/config docs, and QA checklist are updated during implementation; existing archival specs that mention `arrested`/8 pause buttons (`game-shell`, `sales-channels`, `browser-qa-automation`, `city-districts`) are synced during implementation/archive.

## Core Boundary Impact

- New rules (heat decay, proactive bribe resolution, booking/confiscation, bail/serve) live in `src/core/systems/justice-system.ts` and are wired through `transition`, `Command`, `GameEvent`, `GameState`, `validate-content`, `validate-loaded-state`, and migrations; all remain framework-agnostic, deterministic, and free of Phaser, DOM/browser APIs, `@content/*`, `@game/*`, `@ui/*`, `@platform/*`, `window`, `document`, `localStorage`, `indexedDB`, `navigator`, `crypto`, `Date`, and `Math.random`.
- `src/ui/selectors/justice-selectors.ts` is a pure DOM/Phaser-free module exported via `src/ui/index.ts`; only `BribeScreen`/`JailScreen` import Phaser and are consumed by `UIScene`.
- `npm run typecheck:core` and `npm run check:boundaries` (plus fixture/negative probes) must continue to pass; core imports use only `@core/*` relative sibling imports, and no content/dialogue/map changes are required.
- No new ports or platform adapters are introduced; persistence uses existing `SaveStorage`/`SaveManager`/migration registry paths.

## Risks / Trade-offs

- **Legacy tests and fixtures hardcode `arrested`, schema `3`, content `1.3.0`, 8 pause buttons** → Update assertions/fixtures across core/integration/UI/E2E to schema `4`/content `1.4.0`/`jailed`/9 buttons; keep explicit `v1→v4`, `v2→v4`, `v3→v4` migration tests.
- **Booking confiscation changes expected failure-bribe money outcomes** → Document that failed bribe does not deduct fee but booking confiscation still applies; test both `confiscateMoneyPercent: 0` and default `25%` cases; keep floor arithmetic.
- **Jail release day rollover triggers upkeep/autosave** → Centralize post-command order (handler → upkeep → decay), test serve/bail across midnight with unlocked upkeep channel and autosave assertions; confirm passive decay is skipped when command starts jailed.
- **Pause layout 9 buttons may overlap hint/text** → Adjust layout helper/panel geometry within `640×360`, add layout tests asserting bounds/no overlap, update E2E clicks to use selector IDs.
- **Migration of `arrested` saves applying confiscation can surprise progress expectations** → Documented deterministic booking conversion; preserves RNG/contentVersion/envelope metadata; stored data untouched until next save; tests cover default and zero-confiscation configurations.
- **Decay interval derived from absolute clock** → No extra state/migration, but decay happens on hour boundaries rather than immediately N minutes after heat gain; accepted trade-off documented in design/spec.
- **No browser/Docker in agent container** → Cover core/selectors/screens source/layout with Vitest; record Docker-level verification skipped (`docker` unavailable) and live browser/manual QA as host-side pending.

## Migration Plan

Schema v3 saves migrate through `migrateV3ToV4` (v1/v2 chain through existing migrations first). `playing`/`policeEncounter` states load unchanged; `arrested` states become `jailed` with deterministic terms/confiscation/heat reset. Imports migrate then validate before writing target slot; malformed migrated states or unknown runtime entries fail with readable errors without overwriting saves. New saves emit schema `4` and content version `1.4.0`. Rollback to schema `3`/content `1.3.0` rejects newer saves as future schema; operators should export/back up saves before rollback. No server-side or container migration exists.

## Environment Impact and Verification

- `Dockerfile` and `docker-compose.yml` require **no changes**: no new npm/system packages, native modules, browser tooling, services, ports, volumes, tmpfs mounts, or environment variables. The new JS/TS logic uses existing dependencies only.
- Container verification plan: static review of `Dockerfile`/`docker-compose.yml` diff (expected unchanged) and existing local scripts; record that `docker build`/`docker compose config`/`docker compose up` were skipped because the `docker` CLI is unavailable in the agent container. Host operators may run Docker-level verification separately.
- Live Playwright/visual checks (9-button pause layout, Bribe/Jail screens, schema v3→v4 browser migration) are host-side pending if no browser binary is available; automated unit/UI/layout/build/OpenSpec checks run locally.

## Open Questions

None blocking. Dynamic bail/reputation discounts, jail-specific dialogue/visits, and prison mini-games remain future work.
