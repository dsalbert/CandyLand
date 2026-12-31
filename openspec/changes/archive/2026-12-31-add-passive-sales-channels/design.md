# Design

## Context

See `proposal.md` — Why. `SalesChannelDefinition` already supports `mode: 'active' | 'passive'`, `unlockedByDefault`, `unlockRequirements` (`money`/`item`/`skill`), `priceMultiplier`, `riskMultiplier`, `successBonus`, `upkeepCostPerDay`, and `capacityBonus`. `GameState.channels` already stores `{ unlocked, salesCompleted }` per channel. `unlockChannel` exists as a pure helper but is not wired to a command. The shipped dataset only defines `street` (`active`, unlocked by default), and `CONTENT_VERSION` is `1.2.0`; save schema version is `2`. Time advances only through domain commands (`advanceStateClock`), day-rollover autosave checks `clock.day`, and the pause menu hosts `City Map` and `Skills` submenus with pure selectors and `ModalStack` focus restoration.

## Goals / Non-Goals

**Goals:**

- Make internet/home/car passive channels playable end-to-end with deterministic unlock and order rules.
- Enforce daily upkeep, channel locking on unpaid upkeep, and capacity bonuses for restocking.
- Surface channels in a pause-menu `Channels` screen with previews and inline errors.
- Preserve deterministic replay and provide a tested schema v2 → v3 migration for the new runtime channel entries.

**Non-Goals:**

- No real networking, background timers, or real-time passage of time; passive orders are explicit player actions.
- No district-specific channel sets, channel upgrades/levels, or additional channel modes beyond active/passive.
- No new global hotkey, input-precedence rule, asset, dependency, or container change.
- No live browser visual QA in the agent container.

## Decisions

### 1. Channel content and validation

Bump `CONTENT_VERSION` to `1.3.0` and add three passive channels after `street` so content order is deterministic (`street`, `internet`, `home`, `car`):

| Channel | Unlock | Price | Risk | Success | Upkeep | Capacity |
| --- | --- | --- | --- | --- | --- | --- |
| `internet` (Internet) | `$80` | `x0.9` | `x0.5` | `+0.10` | — | — |
| `home` (Home) | `$120` | `x1.0` | `x0.5` | `+0.05` | `$10/day` | `+10` |
| `car` (Car) | `$200` | `x1.1` | `x0.75` | `+0` | `$5/day` | `+20` |

Tighten content validation so passive channels are coherent: passive channels MUST specify `upkeepCostPerDay` as a nonnegative integer when present (already validated), `capacityBonus` nonnegative integer when present, and locked (`unlockedByDefault: false`) channels MUST have at least one unlock requirement so they are reachable. Active channels MUST NOT define `upkeepCostPerDay` or `capacityBonus`; passive channels MAY define either. `BalanceConfig.passiveSaleTimeCostMinutes` is a nonnegative integer default `20`.

**Alternative considered:** Separate "items" for hacker/apartment/car. Rejected because `NOTES.md` and the reserved channel shape explicitly model these as channel unlocks/leases, not inventory stacks.

### 2. `UNLOCK_CHANNEL` command and requirements

Add `UnlockChannelCommand { type: 'UNLOCK_CHANNEL'; channelId: ChannelId }` to the domain command union/catalog. Validation order (all before mutation): `status === 'playing'`, channel exists (`UNKNOWN_CHANNEL`), channel is locked (`CHANNEL_ALREADY_UNLOCKED`), requirements are met (`REQUIREMENTS_NOT_MET` with a readable message). Requirement semantics:

- `money`: sum all money requirements; state money must cover the total; deduct total.
- `item`: per item, sum required quantities; inventory must cover each; consume required quantities (delete zero stacks).
- `skill`: required skill rank must be met; skills are not consumed.

On success clone state, apply costs, set `channels[channelId].unlocked = true`, and emit `ChannelUnlocked { channelId }` first, then `MoneyChanged` if any money was spent, then `InventoryChanged` per consumed item. Unlocking consumes no RNG and no clock time. Invalid commands leave state, clock, and RNG unchanged with no events.

**Alternative considered:** Paying only the first requirement or silently partial-paying. Rejected; all-or-nothing cost validation matches sales/restock and keeps state consistent.

### 3. Passive order formula and `RUN_PASSIVE_SALE`

Add `RunPassiveSaleCommand { type: 'RUN_PASSIVE_SALE'; channelId: ChannelId; candyId: ItemId; quantity: number }` and `computePassiveSalePreview(state, { candyId, channelId, quantity }, content)` in `economy-system.ts`. There is no NPC, so there is no NPC price multiplier, trust bonus, or tag affinity:

- `unitPrice = max(1, round(candy.basePrice * district.priceMultiplier * channel.priceMultiplier))`
- `totalProceeds = unitPrice * quantity`
- `successChance = clamp(baseSaleSuccess + district.demandBonus + channel.successBonus + skillBonus - heat * heatPenaltyPerHeatPoint - max(0, quantity - 1) * quantityPenaltyPerUnit, minSuccessChance, maxSuccessChance)`
- `perUnitRisk = candy.baseRisk * channel.riskMultiplier * district.riskMultiplier`
- `successRiskAdded`/`rejectedRiskAdded` use the existing `calculateRiskAdded(baseTransactionRisk, perUnitRisk, quantity, multiplier)` rules.

`runPassiveSaleHandler` validates status playing, positive integer quantity, content IDs (all resolved before stock checks), `channel.mode === 'passive'` (`CHANNEL_NOT_PASSIVE`), `channel.unlocked === true` (`CHANNEL_LOCKED`), out-of-stock and quantity-vs-owned stock, then clones and resolves exactly one seeded RNG draw for the whole quantity. On success: remove stock, add proceeds, update `stats.salesCompleted`, `stats.totalEarned`, `flags.firstSaleCompleted`, `channels[channelId].salesCompleted`, award flat `xpPerSuccessfulSale` XP with level-ups (no extra RNG), apply heat risk (potentially triggering a police encounter), advance clock by `passiveSaleTimeCostMinutes`, and emit `PassiveSaleCompleted`, `InventoryChanged`, `MoneyChanged`, `HeatChanged`, progression events, `ClockAdvanced`, then `PoliceEncounterStarted` if triggered. On rejection: no stock/money/XP change, increment `stats.salesRejected`, apply rejected risk, advance the clock, and emit `PassiveSaleRejected`, `NotificationRaised` (`code: 'PASSIVE_SALE_REJECTED'`), `HeatChanged`, `ClockAdvanced`, then encounter if triggered. Invalid commands leave state/clock/RNG unchanged.

**Alternative considered:** Reusing `SELL_CANDY` with a fake NPC. Rejected because passive channels have no NPC, trust, or tag affinity and should not mutate NPC interactions; a dedicated command and events keep the contracts clear.

### 4. Daily upkeep and capacity bonuses

Add to `channel-system.ts`:

- `getInventoryCapacity(state, content) = balance.maxInventoryPerItem + sum(capacityBonus ?? 0 for unlocked channels)`.
- `getMaxPossibleInventoryCapacity(content) = balance.maxInventoryPerItem + sum(capacityBonus ?? 0 for all channels)`.
- `applyDailyUpkeep(state, previousDay, content): GameEvent[]` mutating a fresh draft state.

In `transition`, after a successful handler, if the result status is still `playing` and `result.state.clock.day > state.clock.day`, call `applyDailyUpkeep` and append its events to the result events (after the handler's events, which include `ClockAdvanced`). For each elapsed day (normally one), iterate content channels in order; for each unlocked channel with `upkeepCostPerDay > 0`: if `money >= upkeep`, subtract and push `UpkeepCharged { channelId, amount, money }`; otherwise set `unlocked = false` and push `ChannelLocked { channelId, reason: 'Unpaid upkeep.' }`. If any upkeep was paid across the elapsed days, append one aggregate `MoneyChanged` for the net deduction at the end. Upkeep applies to all valid day-incrementing commands while playing (sale, restock, charity, bribe success, travel, rest, learn, passive order) and never to invalid commands, frame sync, or commands ending in `policeEncounter`/`arrested`. It consumes no RNG and no extra clock time.

`BUY_CANDY_STOCK` uses `getInventoryCapacity(state, content)` for cap checks (error message names the effective cap). Loaded-state validation permits per-item quantities up to `getMaxPossibleInventoryCapacity(content)` so repossessing a channel never invalidates a save; all new games still start with the base cap because no bonus channel is unlocked by default.

**Alternative considered:** Deducting into negative money or suspending upkeep without locking. Rejected because money is a nonnegative integer invariant; locking a channel when its daily fee cannot be paid is deterministic and readable. Guarding upkeep to `playing` matches autosave eligibility and keeps encounter/arrest state transitions simple.

### 5. Schema v3 migration and persistence

Bump `CURRENT_SCHEMA_VERSION` to `3`. Add `migrateV2ToV3(envelope, context)` requiring `context.content`: clone the `channels` map, add `{ unlocked: channel.unlockedByDefault, salesCompleted: 0 }` for every active-content channel not already present, preserve existing entries and unknown entries (so validation still rejects unknowns), preserve envelope metadata/contentVersion/progress/RNG, and set `schemaVersion = 3`. Register it from `2` in the default migration registry alongside `1 -> 2`. Existing v1 saves run `1 -> 2 -> 3` and gain all three new locked channels. The new `contentVersion` written on saves is `1.3.0`.

**Alternative considered:** Making new channels travel through content version checks without a schema bump. Rejected because schema v2 validation strictly requires runtime entries for every content channel; a registered migration keeps old saves loadable.

### 6. Channel selectors and pause-menu screen

Add pure `src/ui/selectors/channel-selectors.ts` (exported from `src/ui/index.ts`):

- `selectChannelsView(state, content)`: rows in content order with `id`, `name`, `mode`, `unlocked`, `active`, `badge` (`ACTIVE` for unlocked active, `LOCKED` for locked, `OWNED` for unlocked passive), `salesCompleted`, `upkeepCostPerDay`, `capacityBonus`, requirement text, `canUnlock`, and `unavailableReason` (first unmet requirement or `Channel is already unlocked.`); includes `money`, `inventoryCapacity`, `passiveSaleTimeCostMinutes`. Use shared core requirement check so UI/handler agree.
- `selectInitialChannelIndex(view)`: first unlocked passive channel, else `0`.
- `selectChannelOrderView(state, content, { channelId, candyId?, quantity? })`: owned candy IDs, default candy (owned preferred; initial candy fallback), clamp quantity to owned stock like sale selectors, and either a confirmable passive preview (`unitPrice`, `totalProceeds`, `successPercent`, `successRiskAdded`, `rejectedRiskAdded`) or a readable `error` when the channel is active/locked/out of stock/over quantity.

Add `ChannelsScreen` following `SkillsScreen`/`CityMapScreen` patterns, framed inside `640×360` (panel `x=64, y=12, width=512, height=336`):

- Title `Channels`, `Esc: Back`, stats line (`Money`, inventory cap, passive order time).
- `ListView` (`channels-list`) of the four channels with badge and concise requirement/status detail; initial selection uses `selectInitialChannelIndex`.
- Details/preview labels for the selected channel; for unlocked passive channels: owned-candy `Change Candy` button (disabled when <=1 owned candy), quantity selector limited by owned stock, and preview line with unit price/total, success %, and success/rejected risk.
- Primary button switches by selection: `Unlock` for a locked channel (disabled when requirements unmet or submitting), `Run Order` for an unlocked passive channel (disabled when order not confirmable or submitting), disabled for active channels. Inline message shows blocked reasons or submit errors; selection changes clear submit errors. Unlock and order successes refresh the view in place and keep the screen open; `UIScene` handles new events with toast/audio, and `syncStatusScreens` still replaces modals with police/arrest screens when an order triggers heat 100. Escape/cancel closes back to Pause.
- Add a `Channels` button to `PauseMenuScreen` (8-button layout) and `'channels'` to `ModalKind`; wire `UIScene` open/`UNLOCK_CHANNEL`/`RUN_PASSIVE_SALE` dispatch. Update layout tests for 8 pause buttons and add Channels frame coverage. No new hotkey/precedence rule.

**Alternative considered:** Separate order modal. Rejected to keep modal depth and Escape behavior simple; a single compact screen fits the 640×360 layout with four rows.

## Risks / Trade-offs

- **Existing tests hardcode schema `2` and content version `1.2.0`** → Update all assertions/fixtures to `CURRENT_SCHEMA_VERSION`/`3` and `1.3.0`; keep explicit migration tests for v1→v3 and v2→v3.
- **Upkeep timing/ordering complexity** → Centralize day-increment detection once in `transition`, guard `status === 'playing'`, process channels in content order, test multiple channels/insufficient funds/encounter/arrest edge cases.
- **Capacity after repossession** → Restock uses unlocked capacity while load validation uses total possible capacity; test both.
- **Pause layout growth to 8 buttons** → Resize/reflow pause panel and button geometry while staying inside `640×360`; update layout test and E2E pause button index map (selector-based clicks avoid hardcoded coords).
- **RNG/order changes breaking deterministic snapshots** → New channels change only `channels` runtime map, not RNG ordering; keep street-first content order and test replay with passive orders/time costs.
- **No browser in agent container** → Cover selectors, screen source wiring, layout, and core rules with Vitest; record live Channels visual/interaction checks as host/manual QA.

## Migration Plan

Schema v2 saves load through `migrateV2ToV3`; schema v1 saves load through `migrateV1ToV2` then `migrateV2ToV3`. Stored data is not rewritten until a save occurs. Imports validate the migrated state before writing the target slot; malformed/unknown runtime entries still fail validation. New saves record schema `3` and content version `1.3.0`. Rollback to schema `2`/content `1.2.0` would reject newer saves as future schema; operators should export/back up saves before rollback. No server-side or environment migration exists.

## Open Questions

None blocking. Channel upgrades, district-specific channel availability, and passive orders with per-channel time costs remain future work.
