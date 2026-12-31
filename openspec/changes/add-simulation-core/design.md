# Design

## Context

See `proposal.md` — Why. This change realizes the rules and data contracts in `docs/architecture.md` §§6–8, §10, and implements the core fixes from `ARCHITECTURE_CRITICE.md` (CRIT-02 through CRIT-05, HIGH-01, HIGH-03, HIGH-04, HIGH-07). It produces no Phaser scenes or canvas UI; the package structure/toolchain comes from `bootstrap-project`.

## Goals / Non-Goals

**Goals:**

- Make all simulation state serializable, typed, and deterministic.
- Give every gameplay rule a pure, headlessly testable transition or manager operation.
- Resolve all ambiguous formulas/commands identified by the critique with testable contracts.
- Keep core independent of DOM, Phaser, concrete content imports, wall-clock time, and non-deterministic randomness.

**Non-Goals:**

- No rendering, input, screens, browser storage adapter, audio, or QA checklist (later changes).
- No passive heat decay, proactive bribery, jail/bail systems, or passive sales channels.
- No full skill-tree progression content.

## Decisions

### 1. Ports in core; implementations in platform

Core interfaces live in `src/core/ports/`: `SaveStorage`, `Clock`, `IdGenerator`. `TransitionDependencies` is `{ content: ContentRegistry }`, and `transition(state, command, { content })` receives only that object so no impure port is reachable from pure rules. `SaveManager`/`GameSession` receive `Clock` and `IdGenerator` in their own dependencies for `savedAt`, `saveId`, and playtime metadata. `InMemorySaveStorage` implements the port for tests; browser adapters arrive in the UI change.

**Alternative considered:** Keep the port next to the platform adapter. Rejected because it breaks dependency inversion and prevents `src/core` from importing its own contract.

### 2. Action-based time

`clock` is `{ day, minutes }` with no `paused` flag. Initial state is day 1, 480 minutes (`08:00`). Each valid domain command advances by its configured integer cost; `total >= 1440` rolls into the next day. Frame-sync commands do not advance time. The UI later pauses rendering/input, not game time.

**Alternative considered:** Real-time ticking. Rejected because it breaks deterministic replay and complicates saves.

### 3. Seeded RNG and deterministic identifiers

Use `mulberry32` seeded by a 32-bit FNV-1a hash of the string seed; `RngState` is `{ s: number }` (uint32). Both FNV-1a and `mulberry32` MUST use `Math.imul(...)` and `>>> 0` for 32-bit multiplication and wrap-around so TypeScript matches the verified QA rolls (`candyland` → `0.155682`, `lucky` → `0.966211`). Each valid probability roll consumes exactly one draw; validation failures leave RNG untouched. `gameId` derives from `hashSeed(seed)`; encounter IDs use `state.police.nextEncounterSeq` (starts at 1) so replay is strictly identical. QA supports `?seed=<value>` and a dev-only seed input; documented seeds are `candyland` (first sale succeeds) and `lucky` (first sale is rejected).

**Alternative considered:** Inject a random `IdGenerator` for encounter IDs. Rejected because identical seeds/commands must yield identical state and events.

### 4. Sales formula and restock loop

All money is integer whole dollars. Formula uses the exact field names in §6.3:

- `unitPrice = max(1, round(candy.basePrice * district.priceMultiplier * channel.priceMultiplier * npc.preferences.priceMultiplier))`
- `totalProceeds = unitPrice * quantity`
- `successChance` clamps base success + NPC `trustBonus` + district `demandBonus` + channel `successBonus` + `tagAffinityBonus` + `skillBonus` - `heatPenalty` - `quantityPenalty`.
- `riskAdded = max(1, round((baseTransactionRisk + perUnitRisk * quantity) * outcomeRiskMultiplier))`, where success multiplier is `1` and rejection uses `rejectedSaleRiskMultiplier`.
- `quantityPenaltyPerUnit` defaults to `0` so bulk sales are not double-penalized; a whole quantity resolves with one RNG draw (all-or-nothing).
- Defaults in the architecture table yield price `7`, success `70%` at heat 0, success risk `2` for one candy, rejection risk `1`, supplier cost `2`, charity `$1/heat`, bribe cost `25` at `50%` reducing heat by `60`.
- Supplier purchase validates positive integer quantity, affordability, and `maxInventoryPerItem`, advances time, consumes no RNG, adds no heat, and sets `flags.metSupplier = true` only on a valid purchase.
- Sale resolution updates `npc.interactions` (+1 on every valid attempt), `npc.relationship` (+1 on success, unchanged on rejection, clamped `0..100`), `stats.salesCompleted`/`salesRejected`/`totalEarned`, `channels[channelId].salesCompleted`, and `flags.firstSaleCompleted` (true on the first success). Invalid sale commands change none of these, plus no RNG/time change.

### 5. Police/bribe/arrest contract

- Any valid heat increase reaching 100 triggers `policeEncounter` (including rejected sales).
- `OFFER_BRIBE` is valid only in the encounter and when affordable; consumes one RNG draw. Success deducts cost, applies `heatReduction >= 1` (post-bribe heat `<= 99`), clears the encounter, returns to `playing`, advances time. Failure does not deduct money and transitions to `arrested`.
- `ACCEPT_ARREST` is always valid in the encounter, consumes no RNG, deducts no money, and transitions to `arrested`.
- `RESOLVE_POLICE_ENCOUNTER` is retired.
- `arrested` is terminal for the run.
- `canSave(state)` is true only when `playing`; manual saves blocked in encounter/arrest. Autosave occurs only after any valid domain command increments `clock.day` while `playing` (including non-rest actions crossing midnight).

**Alternative considered:** Deduct the bribe on failure. Rejected as the documented default because the run ends in arrest and keeping money produces a simpler observable contract.

### 6. Charity formula and reputation

`heatReduced = min(heat, floor(amount / moneyPerHeatPoint))` and `reputationGained = min(maxReputation - reputation, floor(amount / moneyPerReputationPoint))`. Amount must be a positive integer `>= minDonation` and `<= money`; valid donations add the amount to `stats.totalDonated`. With defaults `1`/`5`/`5`, small repeated donations cannot outperform a combined donation due to floor subadditivity; the strict check is `$8 + $8` → `-16` heat and `+2` reputation versus `$16` → `-16` heat and `+3` reputation. Reputation is clamped `0..100` and has no pricing effect in the slice.

### 7. Save envelope/manager model

- `SaveEnvelope` owns `schemaVersion` and `contentVersion`; `GameState` has neither `schemaVersion` nor `eventLog`.
- Fixed slots: `slot-1..3`, `autosave`. `listSlots` returns per-slot metadata and isolates corrupt entries; `continue` picks highest valid `savedAt`, breaking ties by slot priority `slot-1` > `slot-2` > `slot-3` > `autosave`; overwrite/delete semantics are explicit; storage errors are typed.
- When storage is unavailable, slot-backed list/read/write/delete/import/export fail with typed `unavailable`; active-session export builds an envelope from in-memory state without storage.
- Import validation runs schema migration, content-reference validation, and state invariants before writing; target slot overrides `slotId`, `saveId` is preserved, autosave is not an import target.
- Load restores all state including RNG; out-of-bounds/solid positions fall back to district spawn with a notification; missing content IDs reject the load without touching the active session.
- `playtimeMs` is envelope metadata carried across loads by `GameSession` later; not part of deterministic simulation.

### 8. Content validation and dataset

Schemas cover items/candy, skills, districts, NPCs, dialogue trees/actions, channels (with reserved `mode`/`upkeepCostPerDay`/`capacityBonus`), charity, suppliers, and balance config. MVP `ItemKind` is `'candy' | 'consumable'` (no `'key'`); validation rejects duplicates (including charity/supplier `InteractionId` collisions across the combined namespace), missing references, invalid ranges, dialogue graph issues, `bribe.heatReduction < 1`, insufficient charity minimums, and invalid map marker references. `ContentRegistry` exposes `isWalkable` backed by the validated Tiled collision grid so loaded positions can be sanitized in core without importing Tiled/DOM code.

## Risks / Trade-offs

- **Balance defaults may need tuning** → Keep all values in config/content; tests assert integer outputs and economic viability, not exact feel.
- **Hard-coded default dataset in tests** → Tests use fixed content fixtures and explicit seeds; startup validation guards cross-references.
- **Save format changes** → Single schemaVersion on envelope plus migrations/tests from version 1.
- **Position collision check needs map data** → `ContentRegistry.isWalkable` contract is implemented by content/map validation tests and used by load sanitization; Phaser must not duplicate persistence rules.

## Migration Plan

No deployed data exists. The initial envelope uses `schemaVersion = 1` and `contentVersion` from the content dataset. A migration registry and versioned test exist from day one; unsupported versions are rejected without modifying storage.

## Open Questions

- Exact balance tuning after browser play tests (defaults are functional and testable).
- Whether passive heat decay or district-specific heat will be added later (explicitly out of scope).
