# CandyLand — Architecture & Specification Critique

- **Date:** 2026-12-31
- **Status:** Resolved — Round 1 and Round 2 verification adjustments applied (see Resolution Map and Round 2 resolution below)
- **Audience:** Follow-up agent revising specs, documentation, and OpenSpec changes
- **Revision date:** 2026-12-31 — Round 1 addressed the original findings and split `add-vertical-slice` into four changes; Round 2 applied `FU-01`–`FU-11`. All four replacement changes pass `npx openspec validate <change-id> --strict` with Node v22.24.0 after Round 2.
- **Files reviewed:**
  - `NOTES.md`
  - `README.md`
  - `package.json`, `package-lock.json`
  - `Dockerfile`, `docker-compose.yml`
  - `docs/architecture.md`
  - `openspec/config.yaml`
  - `openspec/changes/add-vertical-slice/proposal.md`
  - `openspec/changes/add-vertical-slice/design.md`
  - `openspec/changes/add-vertical-slice/tasks.md`
  - `openspec/changes/add-vertical-slice/specs/candy-sales/spec.md`
  - `openspec/changes/add-vertical-slice/specs/game-shell/spec.md`
  - `openspec/changes/add-vertical-slice/specs/inventory-management/spec.md`
  - `openspec/changes/add-vertical-slice/specs/npc-dialogue/spec.md`
  - `openspec/changes/add-vertical-slice/specs/risk-and-consequences/spec.md`
  - `openspec/changes/add-vertical-slice/specs/save-management/spec.md`
  - `openspec/changes/add-vertical-slice/specs/world-exploration/spec.md`
- **Validation caveat (original review):** `openspec validate add-vertical-slice --strict` was **not** run during this review because `node`/`npm`/`npx` were not on the default shell `PATH` in the review environment. **Superseded 2026-12-31:** all four replacement changes pass `npx openspec validate <change-id> --strict` with Node v22.24.0 both before and after the Round 2 follow-ups (see Resolution Map).

---

## Executive Summary

The overall architectural direction is solid (framework-agnostic simulation core, command/event transition model, serializable state, seeded RNG, storage port, Tiled maps, modular single-package Vite app). However, the current specifications contain **5 blocking gameplay/contract defects**, several **formula and architecture contradictions**, **toolchain/browser traps**, and **day-0 drift** between `NOTES.md`, `docs/architecture.md`, `design.md`, delta specs, and `tasks.md`.

In addition, `add-vertical-slice` bundles 50+ tasks (bootstrap, simulation core, save system, Tiled world, 8-widget canvas UI toolkit, 9 screens, export/import, QA) into a single OpenSpec change, which should be split before execution.

---

## Resolution Map (2026-12-31)

Decisions applied from the recommended defaults (the original `add-vertical-slice` change was removed):

1. **Failed bribe:** keeps money; arrest is entered (`OFFER_BRIBE`, `ACCEPT_ARREST`).
2. **Saves during encounter/arrest:** manual saves blocked in both `policeEncounter` and `arrested`; autosave runs only after any valid domain command increments `clock.day` while `playing` (no in-encounter save/load-scum).
3. **Restock loop:** minimal supplier interaction + `BUY_CANDY_STOCK` is included, plus zero-stock sale UX.
4. **UI resolution:** `640×360` canvas with `2×` world camera (`320×180` logical world view), bitmap font, and synchronous hidden-input file picker contract (no DOM menu rewrite).
5. **Split:** `add-vertical-slice` was split into four sequential OpenSpec changes: `bootstrap-project`, `add-simulation-core`, `add-world-exploration`, `add-canvas-ui-and-saves`.
6. **Other defaults:** minimal gesture-unlocked audio is in scope; arrest is terminal for the vertical slice (future jail/bail deferred); proactive bribery, passive heat decay, and passive channels are deferred/reserved; tone and naming were documented in `NOTES.md`.

| ID | Status | Resolution | Where changed |
|---|---|---|---|
| `CRIT-01` | Resolved | Added dialogue choice/action nodes (`OPEN_STREET_SALE`, `OPEN_SUPPLIER`, `CLOSE`), direct dialogue→sale transition without world restore, cancel-skip, and UI-local dialogue state. | `docs/architecture.md` §6.3, §7.2, §9.3–§9.4; `openspec/changes/add-canvas-ui-and-saves/specs/npc-dialogue/spec.md`, `specs/candy-sales/spec.md`; `openspec/changes/add-canvas-ui-and-saves/design.md` Decision 3; `openspec/changes/add-canvas-ui-and-saves/tasks.md` 2.5 |
| `CRIT-02` | Resolved | Added supplier marker/content/screen, `BUY_CANDY_STOCK` rules and tests, stock cap, and zero-stock sale UX. | `docs/architecture.md` §3, §6.3 (`SupplierDefinition`), §7.4, §13 AC17; `add-simulation-core/specs/inventory-management/spec.md`, `specs/candy-sales/spec.md`; `add-simulation-core/tasks.md` 2.2, 2.4; `add-world-exploration/specs/world-exploration/spec.md`; `add-canvas-ui-and-saves/specs/inventory-management/spec.md`, `specs/candy-sales/spec.md` |
| `CRIT-03` | Resolved | Replaced overlap with `OFFER_BRIBE` + `ACCEPT_ARREST`; `RESOLVE_POLICE_ENCOUNTER` retired; failed bribe keeps money; `heatReduction >= 1` enforced; any heat source triggers; saves blocked in encounter/arrest. | `docs/architecture.md` §6.3, §7.2, §7.5, §10.2; `add-simulation-core/specs/risk-and-consequences/spec.md`, `specs/save-management/spec.md`; `add-simulation-core/tasks.md` 3.2–3.4; `add-canvas-ui-and-saves/specs/risk-and-consequences/spec.md`, `specs/game-shell/spec.md` |
| `CRIT-04` | Resolved | Replaced flat reduction with integer formulas `floor(amount / moneyPerHeatPoint)` and `floor(amount / moneyPerReputationPoint)`, `minDonation`, integer validation, and reputation `0..100` (no pricing effect in slice); corrected the `§7.6` worked-example math and added a strict subadditivity case (`$8 + $8` gives −16 heat and +2 reputation vs `$16` giving −16 heat and +3 reputation) across docs, spec, tests, and QA. | `docs/architecture.md` §6.3, §7.6; `add-simulation-core/specs/risk-and-consequences/spec.md`; `add-simulation-core/design.md` Decision 6; `add-simulation-core/tasks.md` 3.5; `docs/qa/vertical-slice-checklist.md` AC11 |
| `CRIT-05` | Resolved | Standardized action-based clock (initial day 1, 480 min = 08:00; configured action costs; 1440 rollover; no `paused` core field); visibility pauses only render/audio/input timers. | `docs/architecture.md` §2, §6.2, §7.4, §11; `add-simulation-core/specs/simulation-core/spec.md`; `add-simulation-core/tasks.md` 1.4, 3.6 |
| `HIGH-01` | Resolved | Integer whole-dollar currency; fixed `unitPrice`/`totalProceeds` rounding; unified all formula field names with §6.3; defined `ItemDefinition`, `SkillDefinition`, missing config fields; all-or-nothing single RNG draw; `quantityPenaltyPerUnit` default 0; balance defaults + viability test. | `docs/architecture.md` §6.3, §7.4, §12; `add-simulation-core/specs/candy-sales/spec.md`; `add-simulation-core/design.md` Decision 4; `add-simulation-core/tasks.md` 2.3–2.5 |
| `HIGH-02` | Resolved | Replaced `426×240` with `640×360` canvas (`2×` world camera = `320×180` world), integer scaling at 720p/1080p, bitmap font preloaded, synchronous file-picker gesture contract, repeat-import value reset and focus restore. | `docs/architecture.md` §2, §9.3, §9.5; `add-canvas-ui-and-saves/design.md` Decisions 1, 4; `add-canvas-ui-and-saves/tasks.md` 1.1, 3.8; `add-canvas-ui-and-saves/specs/save-management/spec.md` |
| `HIGH-03` | Resolved | Moved ports to `src/core/ports/`; defined `TransitionDependencies` (`transition` receives `content` only, with `Clock`/`IdGenerator` in session/save dependencies); added `tsconfig.core.json` (ES2023, no DOM), ESLint restricted imports/globals/properties, and failing boundary fixtures. | `docs/architecture.md` §4, §5, §7.2; `openspec/config.yaml`; `AGENTS.md`; `bootstrap-project/tasks.md` 1.5–1.6; `add-simulation-core/tasks.md` 1.2 |
| `HIGH-04` | Resolved | Removed `eventLog`/`schemaVersion` from `GameState`; single envelope `schemaVersion` + `contentVersion`; target slot override; per-slot corrupt isolation; playtime owner; defined all runtime/RNG/metadata types; typed flags/stats; dialogue UI-local; position units/fallback; content-ID validation. | `docs/architecture.md` §6.1–§6.2, §10; `add-simulation-core/specs/save-management/spec.md`; `add-simulation-core/design.md` Decision 7; `add-simulation-core/tasks.md` 1.1, 4.1–4.5 |
| `HIGH-05` | Resolved | Added synchronous `flushPlayerTransform()` before interact/pause/save/scene shutdown and selector-based `GameStore` subscriptions with equality so movement does not re-render HUD. | `docs/architecture.md` §9.2; `add-world-exploration/design.md` Decision 3; `add-world-exploration/specs/world-exploration/spec.md`; `add-world-exploration/tasks.md` 3.3–3.4 |
| `HIGH-06` | Resolved | Mandated `base: './'` and relative assets; added Tiled `.tmj` contract (layers/classes/contentId/embedded 16×16 tileset) + Node `node:fs` validation; pinned `typescript-eslint >= 8.78.0`; Phaser 4.3 `WEBGL` with DOM fallback and no mask/filter APIs. | `docs/architecture.md` §2, §6.4, §9.1, §9.5, §11; `bootstrap-project/tasks.md` 1.1, 2.1–2.2, 2.5; `add-world-exploration/specs/world-exploration/spec.md`; `add-world-exploration/tasks.md` 1.1–1.3 |
| `HIGH-07` | Resolved | Specified `mulberry32` + FNV-1a, serializable `RngState`, deterministic game/encounter IDs, RNG isolation, strict deep-equal acceptance wording, and `?seed=`/DEV seed QA mechanism with documented seeds. | `docs/architecture.md` §6.2, §7.2, §7.4, §13 AC14; `docs/qa/vertical-slice-checklist.md`; `add-simulation-core/specs/simulation-core/spec.md`; `add-simulation-core/tasks.md` 1.3, 5.2; `add-canvas-ui-and-saves/specs/game-shell/spec.md`; `add-canvas-ui-and-saves/tasks.md` 2.1, 4.1 |
| `MED-01` | Resolved | Added input precedence table, Escape modal-first rule, edge-triggered consumption + 150 ms/key-up suppression, `preventDefault`, blur/visibility/file-dialog key reset, normalized diagonal speed, and horizontal-priority facing. | `docs/architecture.md` §9.4; `add-canvas-ui-and-saves/specs/game-shell/spec.md`; `add-world-exploration/specs/world-exploration/spec.md`; `add-world-exploration/tasks.md` 2.3, 2.5; `add-canvas-ui-and-saves/tasks.md` 1.3 |
| `MED-02` | Resolved | Kept minimal audio in scope: added gesture-gated audio requirement, synthesized tones, mute toggle, hidden-tab suspend, silent fallback, and implementation task. | `docs/architecture.md` §2, §9.1, §11, §13 AC16; `add-canvas-ui-and-saves/specs/game-shell/spec.md`; `add-canvas-ui-and-saves/tasks.md` 1.4; `add-canvas-ui-and-saves/proposal.md` |
| `MED-03` | Resolved | Added explicit requirements/UI tasks for Continue, delete/overwrite confirmations, storage unavailable/quota, corrupt-slot isolation, import target override, autosave slot/trigger, fixed 3 manual + 1 autosave slots, and save status blocking. | `docs/architecture.md` §10; `add-simulation-core/specs/save-management/spec.md`; `add-simulation-core/tasks.md` 4.2–4.5; `add-canvas-ui-and-saves/specs/save-management/spec.md`; `add-canvas-ui-and-saves/tasks.md` 3.6–3.8; §13 AC12–AC13 |
| `MED-04` | Resolved | Defined heat label bands, added startup content-validation error requirement, added AC1–AC18 → capability mapping table, and included `NOTES.md` in doc sync tasks. | `docs/architecture.md` §11–§13; `add-canvas-ui-and-saves/specs/game-shell/spec.md`; `add-canvas-ui-and-saves/tasks.md` 4.3; `add-canvas-ui-and-saves/design.md` AC mapping |
| `MED-05` | Resolved | Added `engines.node >=22.20.0` and `.nvmrc`; updated architecture header; completed Dockerfile/compose (names, ports, `exec` cache mount, `0.0.0.0` binding); documented in architecture/README/AGENTS. | `package.json`, `.nvmrc`, `docs/architecture.md` header/§2/§11, `Dockerfile`, `docker-compose.yml`; `bootstrap-project/tasks.md` 1.1–1.2; `AGENTS.md` |
| `LOW-01` | Resolved | Split `add-vertical-slice` into four sequential changes and removed the old change directory; updated docs and task verification. | `openspec/changes/bootstrap-project/`, `add-simulation-core/`, `add-world-exploration/`, `add-canvas-ui-and-saves/`; `README.md`, `NOTES.md`, `AGENTS.md`; `docs/architecture.md` §13–§14 |
| `LOW-02` | Resolved | Reserved channel shape (`mode`, `upkeepCostPerDay`, `capacityBonus`), documented key assets vs inventory, recorded deferred proactive bribe/passive decay/jail-bail, and added tone/naming guidance. | `NOTES.md`; `docs/architecture.md` §2, §6.3, §16; `add-simulation-core/specs/inventory-management/spec.md` |
| `LOW-03` | Resolved | Wrote `README.md` and added architecture/tooling/verification rules and apply/archive guidance to `openspec/config.yaml` (plus `AGENTS.md` invariants). | `README.md`; `openspec/config.yaml`; `AGENTS.md` |

**Validation:** `npx openspec validate bootstrap-project --strict`, `... add-simulation-core --strict`, `... add-world-exploration --strict`, and `... add-canvas-ui-and-saves --strict` all pass (Node v22.24.0, re-run after the Round 2 follow-ups). Docker is not available in the environment, so `docker compose config` was not run.

**Still intentionally deferred (non-blocking product choices):** permanent arrest vs jail/bail/confiscation, passive heat decay, proactive bribery outside encounters, passive internet/home/car channel mechanics, final font/art/audio asset licenses, mobile touch controls, and Rust/WASM.

### Files changed during this revision

- **Revised architecture/spec docs:** `docs/architecture.md`, `NOTES.md`, `README.md`, `AGENTS.md`, `docs/qa/vertical-slice-checklist.md`.
- **Tooling/environment:** `package.json` (`engines`), `package-lock.json`, `.nvmrc`, `Dockerfile`, `docker-compose.yml`, `openspec/config.yaml`.
- **OpenSpec plan (replaces `openspec/changes/add-vertical-slice/`):**
  - `openspec/changes/bootstrap-project/` — proposal, design, tasks (`skip_specs: true`)
  - `openspec/changes/add-simulation-core/` — proposal, design, tasks, specs for `simulation-core`, `inventory-management`, `candy-sales`, `risk-and-consequences`, `save-management`
  - `openspec/changes/add-world-exploration/` — proposal, design, tasks, spec for `world-exploration`
  - `openspec/changes/add-canvas-ui-and-saves/` — proposal, design, tasks, specs for new `game-shell`/`npc-dialogue` plus added requirements for `inventory-management`, `candy-sales`, `risk-and-consequences`, `save-management`

## Round 2 Follow-Up Adjustments (2026-12-31)

Second-pass verification confirmed the Round 1 architecture/spec fixes and independently verified the FNV-1a + `mulberry32` QA seed rolls (`candyland` → `0.155682`, `lucky` → `0.966211`). The original 5 blocking design flaws are resolved except for the **3 contradictions/bugs** and **8 minor adjustments** below, which should be completed before starting `add-simulation-core` (and `bootstrap-project` for `FU-10`).

**Round 2 resolution (2026-12-31):** All items `FU-01`–`FU-11` are applied across `docs/architecture.md`, the affected OpenSpec specs/designs/tasks, `docs/qa/vertical-slice-checklist.md`, and `Dockerfile`; `CRIT-04` is now resolved. All four OpenSpec changes pass strict validation with Node v22.24.0; Docker is unavailable in the environment so `docker compose config` remains unverified.

### Must-Fix Contradictions / Bugs

| ID | Severity | Affected Files | Problem | Required Adjustment | Verification |
|---|---|---|---|---|---|
| `FU-01` | High | `openspec/changes/add-simulation-core/specs/save-management/spec.md`; `docs/architecture.md` §10.2; `openspec/changes/add-canvas-ui-and-saves/design.md` Decision 4; `openspec/changes/add-canvas-ui-and-saves/tasks.md` 2.1 | Autosave trigger mismatch: `add-simulation-core` requires autosave *"after a valid action rolls the clock into a new day while status is `playing`"*, while `docs/architecture.md`, `add-canvas-ui-and-saves/design.md`, and `tasks.md` trigger it only on `REST_OR_ADVANCE_TIME`. Crossing midnight via `SELL_CANDY`, `BUY_CANDY_STOCK`, `DONATE_CHARITY`, or a successful `OFFER_BRIBE` behaves differently between specs. | Standardize all four locations on **one rule** (recommended: *"any valid domain command that increments `clock.day` while `status === 'playing'`"*). Update specs, design, tasks, and tests to match. | All four files describe the exact same trigger; add a test for midnight rollover via a non-rest action (or explicitly test non-trigger if narrowed to `REST_OR_ADVANCE_TIME`). |
| `FU-02` | High | `docs/architecture.md` §7.6; `openspec/changes/add-simulation-core/specs/risk-and-consequences/spec.md`; `openspec/changes/add-simulation-core/tasks.md` 3.5; `docs/qa/vertical-slice-checklist.md` AC11 | Charity worked-example math bug: `docs/architecture.md` §7.6 says *"`$25 + $25` gives `-50` heat and `+4` reputation while `$50` gives `-50` heat and `+5` reputation"*. With `moneyPerReputationPoint = 5`, `floor(25/5) = 5`, so `$25 + $25` yields **`+10` reputation** (equal to `$50`). Also, the `$7 + $7` vs `$14` check in spec/tasks/QA both yield `+2` rep (`1+1` vs `2`), testing only equality rather than strict subadditivity. | Fix the §7.6 example math and switch the subadditivity scenario/test/QA row to **`$8 + $8` (`-16` heat, `+2` rep) vs `$16` (`-16` heat, `+3` rep)** (with `moneyPerReputationPoint = 5`). | Example arithmetic matches the formula everywhere; test asserts split rep (`2`) `<` combined rep (`3`) while heat reduction is equal (`16`). |
| `FU-03` | High | `docs/architecture.md` §10.2; `openspec/changes/add-canvas-ui-and-saves/specs/save-management/spec.md` | Contradictory storage-unavailable claim: both state that when `localStorage` is unavailable, *"export/import remain available"*. Without storage, persisted slots cannot be read to export and imported files cannot be saved to a slot. | Clarify exact degraded behavior when storage is unavailable — either (a) export writes the active in-memory session envelope and import loads directly into the active session (without writing a slot), (b) fall back to a session-scoped `InMemorySaveStorage` with a visible warning, or (c) state that slot-backed import/export require available storage while active-session export remains available. | Docs and `save-management` spec no longer claim slot persistence works without storage; tests cover the chosen degraded path. |

### Minor Ambiguities & Implementation Traps

| ID | Severity | Affected Files | Problem | Required Adjustment |
|---|---|---|---|---|
| `FU-04` | Medium | `openspec/changes/add-world-exploration/tasks.md` 1.1 & 1.3; `docs/architecture.md` §5, §6.4 | `src/game/world/tileset-contract.ts` mixes pure constants with runtime Phaser texture generation, while Node `tests/content/` imports those constants. Importing a module that references Phaser/DOM globals can break Vitest in Node. | Split pure constants into `src/game/world/tileset-contract.ts` (zero Phaser/DOM imports) and put runtime texture generation in a separate module (e.g., `src/game/world/placeholder-textures.ts`). |
| `FU-05` | Medium | `docs/architecture.md` §6.2, §7.4; `openspec/changes/add-simulation-core/specs/candy-sales/spec.md` | §7.4 says *"update stats/relationship"* on sale success, but gives no exact delta for `npc.relationship` (or whether rejection changes it), nor when `npc.interactions`, `flags.firstSaleCompleted`, and `flags.metSupplier` update. | Document exact deltas/flip rules (e.g., `interactions += 1` per sale attempt, `relationship` `+1` on success / `0` on rejection clamped `0..100`, `firstSaleCompleted = true` on first completed sale, `metSupplier = true` on first valid `BUY_CANDY_STOCK`). |
| `FU-06` | Medium | `docs/architecture.md` §9.4; `openspec/changes/add-canvas-ui-and-saves/specs/game-shell/spec.md` | The `InputPrecedence` table covers `Escape` and `Enter`/`E`/`Space`, but omits `P` (Pause) and `I`/`Tab` (Inventory) behavior when a modal, dialogue, `policeEncounter`, `title`, or `arrested` screen is active. | Add `P` and `I`/`Tab` columns to the precedence table (explicitly ignored/blocked inside modals, dialogue, `policeEncounter`, `title`, and `arrested`; `I`/`Tab` toggles Inventory only while `playing` with no blocking modal). |
| `FU-07` | Low | `docs/architecture.md` §7.2; `openspec/changes/add-simulation-core/design.md` Decision 1 | `transition(state, command, deps)` receives `CoreDependencies { content, clock, ids }` even though §7.2 says it *"reads `deps.content` only."* Passing unused impure ports weakens the purity guarantee. | Narrow `transition`'s parameter to `{ content: ContentRegistry }` and keep `Clock`/`IdGenerator` strictly in `GameSession`/`SaveManager` dependencies. |
| `FU-08` | Low | `openspec/changes/add-simulation-core/specs/save-management/spec.md`; `openspec/changes/add-canvas-ui-and-saves/specs/save-management/spec.md` | (1) `Continue` lacks a tie-breaker when two valid slots share the same `savedAt` timestamp. (2) UI spec does not explicitly state that `Save` and `Import` are disabled/hidden on the `autosave` row. | Define deterministic `Continue` tie-breaking (e.g., `slot-1` > `slot-2` > `slot-3` > `autosave`, or lexicographic after highest `savedAt`) and explicitly disable/hide `Save` and `Import` for `autosave` in the UI spec. |
| `FU-09` | Low | `docs/architecture.md` §6.3, §6.5; `openspec/changes/add-simulation-core/specs/inventory-management/spec.md` | (1) §6.5 checks uniqueness *"within their content type"*, but `CharityDefinition` and `SupplierDefinition` both use `InteractionId` and mix inside `DistrictDefinition.interactionIds`. (2) `ItemDefinition.kind` includes `'key'` while `inventory-management/spec.md` says inventory holds only candy and consumables. | Require `InteractionId` uniqueness across **charities and suppliers combined**; document that `'key'` is reserved for future non-channel story items (not car/apartment/hacker unlocks) or defer `'key'` from `ItemKind`. |
| `FU-10` | Low | `Dockerfile`; `openspec/changes/add-world-exploration/design.md` Decision 4 | (1) `Dockerfile` line 44 runs `node --version && npm --version` (prints only; does not fail if base image drops below Node `22.20.0`). (2) `add-world-exploration/design.md` says `PreloadScene` loads font/audio assets, which are only added later in `add-canvas-ui-and-saves`. | Add a Node `>= 22.20.0` version assertion in `Dockerfile`; clarify in `add-world-exploration/design.md` that `PreloadScene` loads map/tileset assets in that change and adds bitmap font/audio in `add-canvas-ui-and-saves`. |
| `FU-11` | Low | `docs/architecture.md` §6.2; `openspec/changes/add-simulation-core/tasks.md` 1.3 | Implementation note (not a spec bug): standard JS number multiplication overflows 32-bit products above 53 bits. | Note in `tasks.md` 1.3 / `seeded-rng.ts` guidance that FNV-1a and `mulberry32` must use `Math.imul(...)` and `>>> 0` so TypeScript matches the verified seed rolls (`candyland` → `0.155682`, `lucky` → `0.966211`). |

### Round 2 Action Checklist

1. ~~Resolve `FU-01`, `FU-02`, and `FU-03` across `docs/architecture.md`, the affected OpenSpec specs/designs/tasks, and `docs/qa/vertical-slice-checklist.md`.~~ Completed — autosave standardized on any valid day-incrementing command; charity math/test/QA corrected to `$8 + $8` vs `$16`; storage-unavailable degradation defined as slot actions requiring storage with active-session export fallback.
2. ~~Apply `FU-04` through `FU-11` (tiny doc/spec edits to remove remaining ambiguity before coding).~~ Completed — pure `tileset-contract.ts` vs `placeholder-textures.ts`; exact NPC/stat/flag deltas; `P`/`I`/`Tab` precedence; narrowed transition dependencies; Continue tie-break and autosave-row actions; combined `InteractionId` uniqueness and deferred `key` kind; Docker Node assertion and staged `PreloadScene`; `Math.imul`/`>>> 0` RNG guidance.
3. ~~Update the `Status` header and `Resolution Map` (`CRIT-04` → `Resolved`) once `FU-01`–`FU-11` are complete.~~ Completed.
4. ~~Re-run `npx openspec validate <change-id> --strict` for all four changes (and `docker compose config` when Docker is available).~~ Completed for validation with Node v22.24.0 — all four changes pass strict validation; `docker compose config` skipped because Docker is not installed in this environment.

---

## Finding Index

| ID | Severity | Area | Short Title | Needs User Decision? |
|---|---|---|---|---|
| `CRIT-01` | Critical | Gameplay / Specs | No path from NPC dialogue to street-sale screen | No (clear spec fix) |
| `CRIT-02` | Critical | Gameplay / Specs | No candy supply/restock loop & no zero-stock UX | Optional (minimal supplier vs starting-only) |
| `CRIT-03` | Critical | Gameplay / Specs | Contradictory police encounter, bribe, and surrender contract | Yes (failed-bribe cost; saving in encounter) |
| `CRIT-04` | Critical | Economy / Specs | Flat charity reduction allows `$1` heat-wipe exploit | Yes (exact cost/heat ratio & rep effect) |
| `CRIT-05` | Critical | Core / Determinism | Clock/time driver undefined (real-time vs action-based) | No (recommend action-based for slice) |
| `HIGH-01` | High | Economy / Schema | Sales formula bugs & mismatched content field names | No (clear spec fix) |
| `HIGH-02` | High | UI / Rendering | `426×240` resolution cramping, non-integer scaling, file picker & font races | Yes (dual-res canvas vs DOM overlay for menus) |
| `HIGH-03` | High | Architecture | `SaveStorage` placement breaks core boundary; missing ports & weak checks | No |
| `HIGH-04` | High | State / Persistence | `eventLog` in `GameState`, duplicate `schemaVersion`, undefined types & save edge cases | No |
| `HIGH-05` | High | Sync / Performance | Throttled `SYNC_PLAYER_TRANSFORM` causes stale saves & re-render churn | No |
| `HIGH-06` | High | Build / Engine | Missing `base: './'`, Tiled `.tmj` contract, TS 7.1 ESLint pin, Phaser 4.3 WebGL | No |
| `HIGH-07` | High | Determinism / QA | Unspecified PRNG, ID generation, RNG isolation, and QA seed controls | No |
| `MED-01` | Medium | Input / UX | `Escape`/`Tab`/confirm key conflicts, stuck keys, diagonal movement rules | No |
| `MED-02` | Medium | Spec Drift | Audio startup required by proposal & AC16, missing from spec & tasks | Optional (keep minimal or defer audio) |
| `MED-03` | Medium | Spec Drift | Save `Continue`, `Delete`, overwrite, corrupt-slot & quota handling missing | No |
| `MED-04` | Medium | Spec Drift | Missing heat labels, content-validation failure spec, AC mapping, `NOTES.md` sync | No |
| `MED-05` | Medium | Environment | `node >= 22.20.0` floor, blank `Dockerfile`, `docker-compose.yml` template drift | No |
| `LOW-01` | Low | Delivery Plan | `add-vertical-slice` is oversized (50+ tasks); split into smaller changes | Optional (confirm split preference) |
| `LOW-02` | Low | Product / Design | Future channel model, proactive bribe, passive heat decay, arrest permanence, key items | Yes (arrest permanence & framing) |
| `LOW-03` | Low | Repo Hygiene | Empty `README.md` and unconfigured `openspec/config.yaml` rules | No |

---

## Critical Findings (Blockers — Must Fix Before Coding)

### `CRIT-01` — No path from NPC dialogue to street-sale screen

- **Affected files:**
  - `openspec/changes/add-vertical-slice/specs/world-exploration/spec.md` ("Trigger context interaction")
  - `openspec/changes/add-vertical-slice/specs/npc-dialogue/spec.md` (all requirements)
  - `openspec/changes/add-vertical-slice/specs/candy-sales/spec.md` ("Open a street sale")
  - `docs/architecture.md` §2, §6.3, §7.2
- **Problem:** The vertical slice has **one NPC**. Pressing Interact always starts dialogue (`world-exploration/spec.md`). However, `npc-dialogue/spec.md` only specifies `Start`, `Advance`, `End` (closes panel and restores world input), and `Cancel`. There are **no dialogue choices, branching nodes, or action hooks**. An implementer following the specs literally builds a dialogue that closes back to the world with no way to open the sale screen (`candy-sales/spec.md`).
- **Required fix:**
  - Extend `npc-dialogue/spec.md` to support **choice/action nodes** (minimum: `Sell candy`, `Talk`, `Leave`) or an explicit `onComplete`/`action` field on dialogue nodes (e.g., `{ type: 'OPEN_SALE', channelId, npcId }`).
  - Define the dialogue tree/node schema in `docs/architecture.md` §6.3 (node ID, speaker ID/name, text, `nextNodeId?`, `choices?`, `action?`).
  - Specify whether canceling a dialogue mid-conversation skips any action trigger (it must).
  - Add a scenario in `npc-dialogue/spec.md` verifying that selecting the sale option transitions cleanly from dialogue to the sale screen without briefly restoring world movement in between.
- **Verification:** A reader can trace `Interact on NPC → Dialogue → Sale screen → Confirm/Cancel → World` strictly from the delta specs with zero guesswork.

---

### `CRIT-02` — No candy supply/restock loop & unspecified zero-stock behavior

- **Affected files:**
  - `docs/architecture.md` §3, §7.2 (`BUY_CANDY_STOCK`), §8 (Economy)
  - `openspec/changes/add-vertical-slice/specs/candy-sales/spec.md`
  - `openspec/changes/add-vertical-slice/tasks.md` (sections 2–3, 7)
- **Problem:** `BUY_CANDY_STOCK` is listed in `docs/architecture.md` §7.2, but buying/restocking is absent from the vertical-slice scope, delta specs, and tasks. Once the player sells their starting candy, they can never acquire more — the loop collapses to donating money until broke. Additionally, `candy-sales/spec.md` only has a scenario for opening sales *with available stock*, leaving zero-stock behavior undefined.
- **Required fix:**
  - Either add a **minimal restock loop** (e.g., a single supplier interaction point or a wholesale `BUY_CANDY_STOCK` option with fixed unit cost, quantity selector, money validation, and optional low risk/time cost) and include it in `inventory-management` / `candy-sales` delta specs + `tasks.md`; **or** explicitly document that starting stock is finite in the vertical slice. (Adding minimal `BUY_CANDY_STOCK` is strongly preferred so the economy is testable end-to-end.)
  - Add a requirement/scenario in `candy-sales/spec.md` for **zero stock**: opening the sale screen when owning `0` candy must show a readable empty/out-of-stock state, disable confirmation, and leave state unchanged.
- **Verification:** Selling all candy does not leave the player silently trapped in an undefined state; tests cover `stock === 0` and (if included) buying stock with insufficient/sufficient funds.

---

### `CRIT-03` — Contradictory & incomplete police encounter, bribe, and surrender contract

- **Affected files:**
  - `openspec/changes/add-vertical-slice/specs/risk-and-consequences/spec.md`
  - `docs/architecture.md` §6.2, §7.2 (`OFFER_BRIBE`, `RESOLVE_POLICE_ENCOUNTER`), §7.5, AC8–AC10
  - `openspec/changes/add-vertical-slice/tasks.md` (3.5, 7.5)
- **Problem:**
  1. **Internal contradiction:** The requirement text says *"A failed or unaffordable bribe MUST lead to arrest"*, while the "Cannot afford bribe" scenario says *"does not subtract money or clear the encounter"* — stranding the player in `policeEncounter` because **no surrender/accept-arrest action exists in the spec** (only hinted at in task 7.5 as *"non-bribe consequence path"*).
  2. **Failed-bribe cost ambiguity:** *"the bribe cost is applied according to configuration"* leaves the observable contract undefined for tests and UI.
  3. **Overlapping commands:** `OFFER_BRIBE` and `RESOLVE_POLICE_ENCOUNTER` have no documented boundary.
  4. **Missing invariant on bribe heat reduction:** Nothing requires a successful bribe to leave `heat < 100`. A misconfigured reduction of `0` (or `<= 0`) would leave `status: 'playing'` while `heat === 100`, or infinitely re-trigger the encounter.
  5. **Trigger gap:** Scenarios only test heat reaching 100 from a successful sale, not from a rejected sale or any future risk-adding action.
  6. **Save interaction gap:** Nothing specifies whether saving is allowed during `policeEncounter` or `arrested` (loading an `arrested` save drops the player directly into a terminal screen; saving inside `policeEncounter` with persisted RNG always produces the same bribe outcome on reload — which may surprise players if undocumented).
- **Required fix:**
  - Replace ambiguous encounter resolution with two explicit commands/actions:
    - `OFFER_BRIBE` (valid only in `policeEncounter` and when `money >= bribeCost`; consumes 1 RNG draw; deducts bribe cost on success, and explicitly specify deduct-or-keep on failure).
    - `ACCEPT_ARREST` (always valid in `policeEncounter`; transitions directly to `arrested` with no RNG draw).
    - Retire or explicitly define `RESOLVE_POLICE_ENCOUNTER` as a discriminated union (`{ type: 'bribe' } | { type: 'surrender' }`) instead of having two overlapping commands.
  - Enforce in content validation that `bribe.heatReduction >= 1` and enforce in the transition that post-bribe `heat <= threshold - 1` (i.e., strictly `< 100`).
  - State explicitly that **any** command increasing heat to `>= 100` (including a rejected sale) triggers `policeEncounter`.
  - Document save rules during `policeEncounter` and `arrested` (recommended: disallow manual saves while `arrested`; allow or disallow in `policeEncounter` explicitly and note deterministic RNG behavior).
  - Add scenarios for `ACCEPT_ARREST`, rejected-sale threshold crossing, and `post-bribe heat < 100`.
- **Verification:** Unaffordable bribe enables `ACCEPT_ARREST` without trapping the player; all command/outcome contracts are unambiguous in `risk-and-consequences/spec.md`.

---

### `CRIT-04` — Charity scaling / `$1` donation exploit & undefined reputation

- **Affected files:**
  - `docs/architecture.md` §7.6
  - `openspec/changes/add-vertical-slice/specs/risk-and-consequences/spec.md` ("Donate to charity")
- **Problem:** Charity accepts any positive amount up to `money` and reduces heat by *"a configured amount, potentially with diminishing returns"*. If heat reduction is a flat constant per transaction rather than scaled by donation amount, the optimal strategy is donating `$1` repeatedly to erase 100 heat for minimal cost. Also, `reputation` has no defined range (0..100? unbounded?), no negative changes, and no stated role in the vertical slice.
- **Required fix:**
  - Define an explicit, configurable charity formula with integer outputs, e.g.:
    - `heatReduced = floor(amount / charity.moneyPerHeatPoint)` (or bracket/diminishing-return curve) with `minDonation` (e.g., `>= moneyPerHeatPoint`), so splitting donations cannot yield extra heat reduction.
    - `reputationGained = floor(amount / charity.moneyPerReputationPoint)` (or explicitly document if integer rounding rejects sub-threshold donations).
  - Guard against non-integer donations if money is integer-based.
  - Define `reputation` bounds (e.g., `0..100` or integer `>= 0`) and clarify whether reputation affects pricing/NPC trust in the vertical slice or is purely tracked for later.
  - Add a spec scenario proving donating two small amounts does not beat donating their sum.
- **Verification:** Formula is exact, integer-safe, and free of the `$1` spam exploit.

---

### `CRIT-05` — Undefined clock/time driver breaks determinism

- **Affected files:**
  - `docs/architecture.md` §6.2 (`clock: { day, minutes, paused }`), §7.2 (`REST_OR_ADVANCE_TIME`), §11 ("Pause or suppress time advancement when the tab is hidden")
  - `openspec/changes/add-vertical-slice/specs/game-shell/spec.md` ("Display core status")
  - `openspec/changes/add-vertical-slice/tasks.md` (2.6)
- **Problem:** Specs display day/time on the HUD and expect it to change, yet never specify whether time is **real-time** or **action-based**. Real-time ticking driven by browser frames breaks AC14 determinism (two runs with the same seed and commands end at different times) and risks spamming `eventLog` / store subscribers. Conversely, action-based time makes *"pause time when the tab is hidden"* redundant and leaves per-action minute costs undefined.
- **Required fix:**
  - Standardize the vertical slice on **action-based time**: each valid domain action (`SELL_CANDY`, `BUY_CANDY_STOCK`, `DONATE_CHARITY`, `OFFER_BRIBE`, `REST_OR_ADVANCE_TIME`) advances `clock.minutes` by a configured integer cost, rolling over into `clock.day` at `1440` minutes (`minutes >= 1440` → `day += floor(minutes / 1440)`, `minutes %= 1440`).
  - Clarify in `docs/architecture.md` §11 that tab visibility pauses rendering/audio/input timers (and clears held keys) rather than gameplay time until/unless real-time schedules are introduced.
  - Specify initial `day` (1) and `minutes` (e.g., `480` for `08:00`) and 24h vs 12h formatting in selectors.
  - Document that if real-time time is added later, it must enter the core via discrete fixed-step `ADVANCE_TIME` commands excluded from `eventLog`.
- **Verification:** Same seed + same command sequence always yields identical `clock.day` and `clock.minutes`.

---

## High-Severity Findings (Architecture, Formulas & Engine Traps)

### `HIGH-01` — Sales formula bugs & mismatched content field names

- **Affected files:**
  - `docs/architecture.md` §6.3, §7.4
  - `openspec/changes/add-vertical-slice/specs/candy-sales/spec.md`
- **Problem:**
  1. `finalPrice` in §7.4 **does not multiply by `quantity`** (whereas `riskAdded` does) and has **no rounding** (producing floating-point currency bugs like `14.700000000000001`).
  2. Field name mismatches between §6.3 and §7.4:
     - `NpcDefinition.preferences.priceSensitivity` vs formula's `npc.priceAffinity`
     - `NpcDefinition.preferences.trust` vs formula's `npc.trustBonus`
     - `DistrictDefinition` lacks `demandBonus`
     - `SalesChannelDefinition` lacks `successBonus`
     - `skillBonus` has no source defined on skills
  3. `CandyDefinition extends ItemDefinition`, but `ItemDefinition` is never defined.
  4. `candy.tags` and `npc.preferences.candyTags` are declared but unused in §7.4.
  5. Multi-unit sale resolution (single all-or-nothing roll vs per-unit roll) is unspecified.
  6. `riskAdded` scales linearly with `quantity` while `quantityPenalty` *also* reduces success chance, double-penalizing bulk sales and incentivizing tedious 1-candy spam.
  7. No economic sanity constraints (e.g., whether expected profit per unit of heat exceeds heat-mitigation cost).
- **Required fix:**
  - Represent `money` as an **integer** (whole dollars or cents — pick one and document it everywhere).
  - Fix formula to:
    - `unitPrice = Math.max(1, Math.round(candy.basePrice * district.priceMultiplier * channel.priceMultiplier * npcPriceMultiplier))`
    - `totalProceeds = unitPrice * quantity`
  - Unify every formula input name with the exact property names in §6.3 (and define `ItemDefinition`, `SkillDefinition`, `tagAffinityBonus`, `heatPenalty`, `quantityPenalty`, `minSuccessChance`, `maxSuccessChance`, `outcomeRiskMultiplier`).
  - Explicitly choose **all-or-nothing** resolution for a single `SELL_CANDY` command (simpler UX, 1 RNG draw, clear UI preview) and note per-unit as a future option if desired.
  - Specify whether `riskAdded` uses `baseTransactionRisk + perUnitRisk * quantity` (or explicitly justify linear scaling) so bulk sales aren't strictly worse than 1-unit spam.
  - Add concrete initial balance defaults in `balance-config.ts` spec (or `design.md`) plus a unit test asserting basic economic viability (positive expected value at low heat; viable recovery loop).
- **Verification:** Every symbol in §7.4 maps 1:1 to a typed field in §6.3, and all currency values remain integers under property/unit tests.

---

### `HIGH-02` — `426×240` pixel-art resolution vs dense canvas UI, scaling, file picker & font races

- **Affected files:**
  - `docs/architecture.md` §9.3, §9.5, §11
  - `openspec/changes/add-vertical-slice/design.md` (Decision 4)
  - `openspec/changes/add-vertical-slice/tasks.md` (6.1, 7.7)
- **Problem:**
  1. **Too cramped for RPG menus:** At `426×240`, a readable pixel font (~6–8px glyph width, 10–12px line height) leaves ~35–53 characters wide and ~12–20 lines tall. Fitting Save/Load slot metadata + 5 action buttons (`Save`, `Load`, `Delete`, `Export`, `Import`) + error messages, or a Sale preview (item, qty, price, success %, risk, heat preview, confirm/cancel), plus non-color-only HUD text, is impractical without overlapping/truncation.
  2. **Non-integer scaling:** `426×240` does not divide evenly into `1280×720` (`426 × 3 = 1278`) or `1920×1080` (`4.5×`), causing pixel shimmer and blurry text.
  3. **JSON import file picker constraint:** Pure canvas UI cannot open an OS file picker without creating/clicking a hidden `<input type="file">` inside a **synchronous trusted user gesture**; delayed/async invocations are blocked by Safari/Firefox. Focus restoration after dialog close/cancel also needs handling.
  4. **Web font loading race:** Drawing `Phaser.GameObjects.Text` before custom pixel fonts finish loading via `document.fonts.ready` locks in the fallback system font.
- **Required fix:**
  - Pick an integer-friendly base resolution: e.g., **`320×180`** (4× = 720p, 6× = 1080p) or **`480×270`** (4× = 1080p) for the pixel-art world, paired with either:
    - A higher-resolution `UIScene` / logical layout (`640×360` or `960×540` — exact integer factors of 720p/1080p), **or**
    - Lightweight accessible HTML/CSS DOM overlay solely for form-heavy / file-picker screens (`Save/Load`, `Import/Export`, future skill tree/map), while keeping HUD/dialogue styled in 16-bit aesthetic.
  - Document explicit user-gesture requirements for `platform/browser/read-file.ts` (trigger `<input type="file">` synchronously in pointer/key handler; clear input value so re-importing the same file fires `change`).
  - Prefer a **bitmap font** (`.fnt` + `.png`) loaded in `PreloadScene`, or `await document.fonts.ready` before creating canvas UI text.
- **Verification:** Design specifies exact logical resolution(s), scaling mode, font-loading strategy, and file-picker gesture contract; all MVP screens fit without scrolling/clipping at `1280×720` and `1920×1080`.

---

### `HIGH-03` — Dependency-inversion violation, missing core ports & weak boundary checks

- **Affected files:**
  - `docs/architecture.md` §4, §5 (`src/core/save/SaveManager.ts` vs `src/platform/storage/SaveStorage.ts`)
  - `openspec/changes/add-vertical-slice/design.md` (Decisions 1, 2, 7)
  - `openspec/changes/add-vertical-slice/tasks.md` (1.5)
- **Problem:**
  1. `SaveStorage.ts` is placed inside `src/platform/storage/`, while `SaveManager.ts` lives in `src/core/save/`. Task 1.5 forbids `src/core` from importing `src/platform` — so `SaveManager` cannot import its own port interface without breaking the boundary rule!
  2. `design.md` cites `(state, command, dependencies) -> { state, events, error? }`, but the `dependencies` / ports contract (`Clock`, `IdGenerator`, `ContentRegistry`, `SaveStorage`) is never defined anywhere.
  3. Task 1.5 only checks imports of Phaser, DOM storage, `src/game`, `src/ui`, and `src/platform`. It omits:
     - Blocking `@content/*` inside `src/core/` (core should receive content via `ContentRegistry`, not import concrete game data).
     - Blocking browser/non-deterministic globals (`window`, `document`, `localStorage`, `indexedDB`, `crypto`, `Date`, `Math.random`).
     - TypeScript compile-time isolation (`lib` without `"DOM"`).
- **Required fix:**
  - Move port interfaces to `src/core/ports/` (`SaveStorage.ts`, `Clock.ts`, `IdGenerator.ts`) and keep implementations in `src/platform/`.
  - Define the core dependency interface explicitly in `docs/architecture.md` §7. After Round 2 (`FU-07`) this is `TransitionDependencies { content: ContentRegistry }` for `transition`, with `Clock`/`IdGenerator` in `GameSession`/`SaveManager` dependencies.
  - Add a dedicated `tsconfig.core.json` with `"lib": ["ES2023"]` (no `"DOM"`) covering `src/core/**/*`.
  - Enforce ESLint `no-restricted-imports` (blocking `phaser`, `@content/*`, `@game/*`, `@ui/*`, `@platform/*`) plus `no-restricted-globals` (`window`, `document`, `localStorage`, `indexedDB`, `navigator`, `crypto`, `Date`) and `no-restricted-properties` (`Math.random`) for `src/core/**/*`.
- **Verification:** Boundary check fails on a test fixture importing `@content/*`, `@platform/*`, `phaser`, `localStorage`, or calling `Math.random()` / `Date.now()` inside `src/core/`.

---

### `HIGH-04` — `GameState` & `SaveEnvelope` modeling flaws and undefined types

- **Affected files:**
  - `docs/architecture.md` §6.1, §6.2, §6.3, §7.3, AC12, AC13
  - `openspec/changes/add-vertical-slice/design.md` (Decision 7, Migration Plan)
  - `openspec/changes/add-vertical-slice/specs/save-management/spec.md`
- **Problem:**
  1. **`eventLog` inside `GameState`:** §6.2 persists `eventLog: GameEvent[]` inside `GameState`, §7.3 calls it "capped" with no cap size or eviction policy, and AC12 says *"event-log-dependent state are restored"*. If simulation state depends on `eventLog`, capping drops state; if it does not, persisting events bloats `localStorage` and couples save migrations to every event payload tweak.
  2. **Duplicate `schemaVersion`:** Present on both `SaveEnvelope` and `GameState` with no single source of truth or mismatch handling.
  3. **`slotId` inside exported envelope:** Exporting slot 1 and importing into slot 3 creates an ambiguity over which `slotId` wins.
  4. **`SaveStorage.listSlots()` & corrupt entries:** No metadata index/caching design (listing N slots parses N full `GameState` JSON blobs) and no requirement isolating a corrupt/unparseable slot so it doesn't crash listing other slots.
  5. **`playtimeMs` tracking:** Appears on `SaveEnvelope` with no owner or accumulation rule across saves/loads/hidden tabs.
  6. **Undefined types:** `DistrictRuntimeState`, `NpcRuntimeState`, `ChannelRuntimeState`, `UnlockRequirement`, `RngState`, `SaveSlotMetadata`, `ItemDefinition`, `police.attention`, and `police.cooldownMinutes` are referenced without definitions.
  7. **Untyped bags:** `player.stats: Record<string, number>` and `flags: Record<string, boolean | number | string>` contradict the repo's strong-typing goal and evade validation.
  8. **Dialogue state split:** `OPEN_PANEL`/`CLOSE_PANEL` are marked "may remain local", while `ADVANCE_DIALOGUE`/`CLOSE_DIALOGUE` are domain commands — yet `GameState` has no `activeDialogue` field, and saving/loading mid-dialogue is undefined.
  9. **Player position contract:** Units (pixels vs tiles), anchor (center vs feet), bounds validation, and stuck-in-wall recovery (e.g., after map edits or hand-edited imported saves) are undefined.
  10. **Missing `contentVersion` / `gameVersion`:** Saves have no way to detect renamed/deleted content IDs (`districtId`, `itemId`, `npcId`) on load.
- **Required fix:**
  - Remove `eventLog` from `GameState` (return `events` from `transition()` only; keep compact structured `stats`/`counters` if needed for UI summaries). Update AC12 wording accordingly.
  - Keep `schemaVersion` **only** on `SaveEnvelope` (or validate equality and migrate envelope + state atomically); add optional `contentVersion`.
  - On import, **target `slotId` always overrides** `envelope.slotId` (and document whether `saveId` stays or regenerates).
  - Store compact metadata in `SaveSlotMetadata` (either separate index key updated alongside slot writes, or per-slot header parsing wrapped in per-slot `try/catch` that surfaces corrupt slots without failing `listSlots()`).
  - Define every `*RuntimeState`, `RngState`, `ItemDefinition`, `UnlockRequirement`, and `SaveSlotMetadata` type; remove unused `police.attention` / `police.cooldownMinutes` until needed (or define their exact behavior).
  - Replace untyped `stats` / `flags` records with typed interfaces or validated flag keys.
  - Decide cleanly: keep `activeDialogue` UI-local (only dispatching domain commands for dialogue-chosen side effects like `OPEN_SALE`, setting a flag, or granting an item) — simpler and avoids mid-dialogue save bugs.
  - Document `player.x`/`y` units (world pixels, bottom-center/feet anchor) and validate/fall back to `district.spawnPoint` if a loaded coordinate is out of bounds or collides with a solid tile.
  - Specify `playtimeMs` tracking (accumulated while session is active and tab visible; carried across loads via `SaveEnvelope.playtimeMs`).
- **Verification:** Complete TypeScript interfaces exist in `docs/architecture.md` §6; save/load tests cover corrupt slots, cross-slot import, missing/invalid content IDs, and out-of-bounds `(x, y)` fallback.

---

### `HIGH-05` — Throttled `SYNC_PLAYER_TRANSFORM` stale-save race & re-render churn

- **Affected files:**
  - `openspec/changes/add-vertical-slice/tasks.md` (5.9)
  - `docs/architecture.md` §7.2, §9.2
- **Problem:** Task 5.9 commits player position/facing at a *"throttled or frame-safe boundary"*. If the player stops walking and presses Pause → Save before the throttle interval elapses, **the saved position is stale**. Additionally, if `GameStore.subscribe(listener)` broadcasts raw state changes on every transform sync, HUD/UI selectors re-run constantly while walking even though money/heat/clock didn't change.
- **Required fix:**
  - Provide an explicit synchronous `flushPlayerTransform()` hook invoked before `SAVE_GAME`, `INTERACT`, pause entry, and scene shutdown.
  - Ensure `GameStore` supports selector-based subscriptions with shallow equality (or separate channels for `domain` vs `transform` updates) so movement does not re-render HUD/UI panels every frame.
- **Verification:** Save immediately after stopping movement saves the exact final coordinate; HUD render count does not increase solely due to walking.

---

### `HIGH-06` — Deployment subpath (`base: './'`), Tiled `.tmj` contract, TS 7.1 & Phaser 4.3 pitfalls

- **Affected files:**
  - `docs/architecture.md` Header, §2, §6.4, §9.1, §11
  - `openspec/changes/add-vertical-slice/tasks.md` (1.1, 1.4, 2.7, 5.2, 5.3, 8.3)
- **Problem:**
  1. **Static subpath hosting:** §2 explicitly targets GitHub Pages and itch.io, yet neither `docs/architecture.md` nor `tasks.md` specifies `base: './'` in `vite.config.ts` or relative asset URLs (`assets/...`, never `/assets/...`). Leading-slash paths break immediately on subpaths and itch.io iframes.
  2. **Tiled `.tmj` contract missing:** Layer names, object `type`/`class` names, custom property names/types, and tile size (`16×16` vs `32×32`) are not defined. Phaser's Tiled loader requires **embedded tilesets** (external `.tsx` files fail to resolve cleanly).
  3. **Placeholder texture ↔ tileset coupling:** Task 5.2 generates placeholder textures at runtime while task 5.3 loads a `.tmj` map. Unless the `.tmj` tileset `name`, `tilewidth`, `tileheight`, `margin`, `spacing`, `tilecount`, and `columns` match the runtime-generated canvas texture key exactly, the map renders blank or garbled. Also unspecified how Vitest (Node) reads `.tmj` files from `public/assets/maps/` for content validation tests (task 2.7).
  4. **TypeScript 7.1 + ESLint compatibility:** The spec targets `TypeScript 7.1` (Go-based compiler). `typescript-eslint` restored TS 7.1 support in **`v8.78.0+`**; older versions fail on parser/estree API mismatches.
  5. **Phaser 4.3 renderer change:** Phaser 4 deprecated the Canvas renderer; `Phaser.AUTO` silently falls back to degraded Canvas, whereas `Phaser.WEBGL` throws/fails without fallback. WebGL-only APIs (`Filter` masks vs deprecated `GeometryMask`) and camera render-to-texture changes in 4.3 affect UI/effects.
- **Required fix:**
  - Mandate `base: './'` in `vite.config.ts` and relative asset paths in `PreloadScene`, plus a subpath test note in task 8.3 (e.g., serving `dist/` under `/candyland/`).
  - Add a concise **Tiled Map Contract** section to `docs/architecture.md` (exact layer names: `ground`, `collision`, `objects`; object classes: `spawn`, `npc`, `charity`, `supplier`; required properties: `contentId`; embedded tilesets only; `tilewidth = tileheight = 16`).
  - Document how runtime placeholder tileset texture dimensions are generated from the same shared constants/spec as the `.tmj` tileset, and how Node tests read `.tmj` via `node:fs` (outside `src/core/`).
  - Pin `typescript-eslint >= 8.78.0` alongside `typescript@7.1.x` in task 1.1.
  - Specify `Phaser.WEBGL` with an explicit user-facing WebGL-unavailable DOM message (or `Phaser.AUTO` with explicit guard avoiding WebGL-only APIs like masks/filters in the MVP). Update AC16/task 5.1 accordingly.
- **Verification:** Serving `dist/` under a nested subpath loads all assets with zero 404s; Tiled validation tests fail on missing layers/bad `contentId`/external `.tsx`.

---

### `HIGH-07` — Determinism gaps & missing QA seed mechanism

- **Affected files:**
  - `docs/architecture.md` §6.2, AC14
  - `openspec/changes/add-vertical-slice/tasks.md` (2.2, 3.7, 7.3)
- **Problem:**
  1. AC14 says *"equivalent final state"*, while task 3.7 says *"identical state and events"*. Without an injected `IdGenerator`, `gameId` and `police.encounterId` differ across identical runs.
  2. Neither the PRNG algorithm (e.g., `mulberry32` or `sfc32`), string-seed hashing (e.g., `cyrb128` / `FNV-1a`), nor `RngState` representation is specified.
  3. RNG isolation rule is missing: invalid commands and cosmetic UI events must **not** consume RNG draws (or future flavor text shifts sale/bribe outcomes).
  4. Task 7.3 asks to verify sale success and rejection in the browser *"using deterministic test seeds or debug controls"*, yet **no seed entry UI, URL query param (`?seed=...`), or dev-only debug control exists** in any spec or task.
- **Required fix:**
  - Specify a deterministic PRNG (`mulberry32` or `sfc32`) + deterministic string hash in `src/core/rng/seeded-rng.ts`, plus serializable numeric `RngState`.
  - Generate `encounterId` deterministically from a sequence counter (`police.nextEncounterSeq`) or injected `IdGenerator` so identical seeds + commands produce **strictly identical** state and events (reconcile AC14 wording).
  - State explicitly: only core gameplay probability rolls draw from `state.rng`; failed validation commands leave `state.rng` untouched.
  - Add a tiny dev/QA seed mechanism to task 5.1 / 6.3 (e.g., reading `?seed=<value>` on `New Game` — or a dev-only debug seed input gated behind `import.meta.env.DEV`) and document two known seeds in `docs/qa/vertical-slice-checklist.md` (one causing sale success, one causing rejection).
- **Verification:** Two fresh sessions with identical seed and commands pass `deepEqual` on both final `GameState` and emitted `GameEvent[]`.

---

## Medium-Severity Findings (Input, Spec Drift & Environment)

### `MED-01` — Input conflicts, focus loss & diagonal movement rules

- **Affected files:**
  - `docs/architecture.md` §2, §9.4
  - `openspec/changes/add-vertical-slice/specs/world-exploration/spec.md`
  - `openspec/changes/add-vertical-slice/specs/game-shell/spec.md`
- **Problem:**
  - `Escape` is bound to both **Cancel/close** and **Pause** — precedence requires explicit modal-stack specification (close top modal first; open Pause only if modal stack is empty; Pause menu closes on `Escape`).
  - `Tab` (Inventory) triggers browser focus traversal unless `preventDefault()` is explicitly handled; `I` is safer as primary.
  - `E` / `Enter` / `Space` are shared across world Interact and modal Confirm — without edge-triggered (`JustDown`) consumption, pressing `Enter`/`E` to close a dialogue or modal immediately re-triggers Interact on the nearby NPC.
  - Held keys get stuck in Phaser when the user Alt-Tabs or opens a native file dialog unless cleared on `window.blur` and `visibilitychange`.
  - §2 specifies **8-direction movement with 4-direction facing**, while `world-exploration/spec.md` describes moving in a direction and facing *"the corresponding movement axis"*. Diagonal velocity normalization (`1 / √2`) and diagonal facing tie-break rule (e.g., horizontal priority or last-pressed axis) are unspecified.
- **Required fix:** Document input precedence table, `JustDown` consumption / short post-close cooldown, `preventDefault()` on game keys (`Arrow*`, `Space`, `Tab`), blur/visibility key reset, and diagonal normalization + facing tie-break rule in `docs/architecture.md` §9.4 and `world-exploration/spec.md`.

---

### `MED-02` — Audio startup drift

- **Affected files:**
  - `openspec/changes/add-vertical-slice/proposal.md` (`game-shell` claims *"user-gesture audio startup"*)
  - `docs/architecture.md` §9.1 (`AudioManager`), §11, AC16
  - `openspec/changes/add-vertical-slice/specs/game-shell/spec.md` (missing audio requirement)
  - `openspec/changes/add-vertical-slice/tasks.md` (missing audio task)
- **Problem:** Audio unlock is promised in proposal + architecture + AC16, but has no requirement in `game-shell/spec.md` and no implementation task.
- **Required fix:** Either add a minimal `AudioManager` task (Web Audio unlock on first gesture + optional mute toggle + tiny synthesized blip/confirm tones or silent stub) and a `game-shell/spec.md` requirement, **or** explicitly defer audio out of the vertical slice in `proposal.md` and AC16.

---

### `MED-03` — Missing save-management requirements

- **Affected files:**
  - `openspec/changes/add-vertical-slice/specs/save-management/spec.md`
  - `openspec/changes/add-vertical-slice/tasks.md` (6.3, 7.7, 7.8)
  - `docs/architecture.md` §10.2, AC13
- **Problem:** Tasks and architecture require behaviors not specified in `save-management/spec.md`:
  - **Continue** button on title screen (how the latest save is chosen — highest `savedAt`? last used slot?)
  - **Delete save** operation (including whether confirmation is required)
  - **Overwrite existing slot** behavior
  - **Unavailable storage / quota exceeded** (`SecurityError` / `QuotaExceededError` in private browsing)
  - **Corrupt stored slot** (must show an error badge/entry without breaking other slots)
  - **Slot target on import** (AC13 says *"appears in the save list"*; `save-management/spec.md` says *"selected or available slot"* — make exact!)
  - **Autosave** (optional, strongly recommended on day advance / pre-encounter so accidental refresh doesn't lose progress; keep separate `autosave` slot ID)
  - **Save slot count** (define MVP fixed count, e.g., 3 manual slots + optional 1 autosave)
- **Required fix:** Add requirements/scenarios for each item above in `save-management/spec.md` and align AC13 wording.

---

### `MED-04` — Non-color heat labels, content validation spec, AC mapping & doc sync

- **Affected files:**
  - `docs/architecture.md` §6.4, §11, §12, §13, §14 (Milestone 4)
  - `openspec/changes/add-vertical-slice/specs/risk-and-consequences/spec.md`
  - `openspec/changes/add-vertical-slice/specs/game-shell/spec.md`
  - `openspec/changes/add-vertical-slice/tasks.md` (2.7, 8.6)
- **Problem:**
  - §11 mandates heat must not rely on color alone (include text or icon) and §12 tests "risk labels", yet no risk label bands (e.g., `0–24 Low`, `25–49 Watch`, `50–74 High`, `75–99 Critical`, `100 Bust`) are defined.
  - Content validation failure behavior (fail fast with readable startup error screen vs console error) has no spec requirement.
  - No mapping table links `docs/architecture.md` AC1–AC16 to the 7 OpenSpec delta specs (AC15 boundary check and AC16 audio have no delta-spec owner).
  - Milestone 4 in `docs/architecture.md` updates `NOTES.md` and `docs/architecture.md`, while task 8.6 updates `README.md` and `docs/architecture.md` (omits `NOTES.md`).
- **Required fix:** Define heat label thresholds, add a startup content-validation error requirement, add a concise AC1–AC16 → capability mapping table in `design.md` (or `docs/architecture.md`), and include `NOTES.md` in task 8.6.

---

### `MED-05` — Container & Node version drift

- **Affected files:**
  - `package.json`, `package-lock.json`
  - `docs/architecture.md` Header, §2
  - `Dockerfile`, `docker-compose.yml`
- **Problem:**
  - `package-lock.json` records `@fission-ai/openspec` engine requirement **`"node": ">=22.20.0"`**, while `docs/architecture.md` says only `"Node 22"` and `package.json` has no `"engines"` field (and there is no `.nvmrc`).
  - `Dockerfile` is still an unmodified commented template with no project tooling.
  - `docker-compose.yml` still uses `opencode-sample` image/container names, leaves port `5173:5173` commented out (so Vite dev server won't be reachable from host), and mounts `/home/node/.cache` as `noexec,size=256m` (which can break tools that execute binaries from cache or download Playwright browsers).
- **Required fix:** Add `"engines": { "node": ">=22.20.0" }` to `package.json` (and optionally `.nvmrc`); update `docs/architecture.md` header; rename/configure `Dockerfile` & `docker-compose.yml` if containerized dev is intended (document `vite --host 0.0.0.0` when publishing `5173`).

---

## Low-Severity Findings (Scope, Extensibility & Hygiene)

### `LOW-01` — `add-vertical-slice` is oversized; split into smaller OpenSpec changes

- **Affected files:** `openspec/changes/add-vertical-slice/proposal.md`, `tasks.md`
- **Problem:** 50+ tasks spanning 8 sections create a large review cliff and delay validating the core simulation/economy until custom canvas UI widgets are finished.
- **Recommended split (if approved):**
  1. `bootstrap-project` — dependencies (pinning `typescript-eslint >= 8.78.0`, `engines`), `base: './'`, `tsconfig.core.json`, lint/boundary checks, Docker config, Phaser 4.3 WebGL spike.
  2. `add-simulation-core` — `src/core/ports/`, typed schemas, fixed sales/charity/police/restock formulas, action-based clock, PRNG, `SaveEnvelope` (no `eventLog`, single `schemaVersion`), in-memory adapter & deterministic tests.
  3. `add-world-exploration` — `.tmj` map contract, movement/collision, camera, flush-on-save transform sync, NPC/charity/supplier markers & proximity prompts.
  4. `add-canvas-ui-and-saves` — integer-scaled UI resolution (or DOM overlay for Save/Load), widgets, dialogue choices → sale/restock, `localStorage` adapter, corrupt-slot handling, audio gesture unlock, QA checklist.

---

### `LOW-02` — Game design & future extensibility gaps vs `NOTES.md`

- **Affected files:** `NOTES.md`, `docs/architecture.md` §6.3, `openspec/changes/add-vertical-slice/specs/inventory-management/spec.md`
- **Items to clarify / reserve (do not build in MVP):**
  1. **Sales channel model too narrow:** `NOTES.md` channels differ structurally — **Street** (active, immediate), **Internet** (hire hacker → passive/batch orders, digital risk), **Home** (rent apartment → recurring rent upkeep, safe/storage), **Car** (buy car → mobility/capacity, traffic risk). Modeling them purely as `{ priceMultiplier, riskMultiplier }` will force a rewrite. Reserve optional `mode: 'active' | 'passive'`, `upkeepCost?`, and `capacityBonus?` in `SalesChannelDefinition`.
  2. **Proactive bribery & careful heat decay:** `NOTES.md` mentions reducing heat by *"being careful and avoiding risky situations"* and bribing police proactively (*"to reduce the counter or to get away with something"*). Explicitly mark these as deferred (or reserve `OFFER_BRIBE` mode `'proactive' | 'encounter'` and `REST_OR_ADVANCE_TIME` heat decay).
  3. **Arrest permanence:** Confirm whether arrest is permanently terminal per run (current spec) or will later become a jail/bail/confiscation setback (which changes reset invariants for `money`, `heat`, `clock`, `inventory`).
  4. **Key items vs consumable inventory:** Clarify in `inventory-management/spec.md` that unlocks/assets (car, apartment lease, hacker retainer) live in `unlockedChannels` / leases rather than tradeable candy stacks (`ItemDefinition.kind: 'candy' | 'key' | 'consumable'`).
  5. **Tone & naming:** Document the playful/satirical 16-bit tone (e.g., *EarthBound*-style candy trade, fictional/whimsical item & patrol names) in `NOTES.md` so future copy and store listings stay consistent.

---

### `LOW-03` — Empty `README.md` & unconfigured `openspec/config.yaml`

- **Affected files:** `README.md`, `openspec/config.yaml`
- **Problem:** `README.md` contains only `# CandyLand` (addressed by task 1.6). `openspec/config.yaml` has no per-artifact rules or apply/verify guidance, so future OpenSpec proposals/tasks can easily drift from architectural invariants.
- **Required fix:** Add concise rules to `openspec/config.yaml` covering:
  - Core purity (`src/core/` imports no Phaser, DOM, `@content`, `@platform`, `@game`, `@ui`, or non-deterministic globals).
  - Integer currency & single `schemaVersion` on `SaveEnvelope`.
  - Relative asset URLs & `base: './'`.
  - Mandatory requirement-to-AC mapping and running `test`, `typecheck`, `lint`, `check:boundaries`, `build` before archiving.

---

## Decisions Requiring User Confirmation Before Editing

These decisions were **applied using the recommended defaults** so the plan is implementation-ready; revisit them only if the product direction changes:

1. **Failed-bribe money deduction (`CRIT-03`):** Applied — failed bribe keeps money because arrest is terminal for the run (`OFFER_BRIBE` + `ACCEPT_ARREST` contract in `add-simulation-core`).
2. **Saving during `policeEncounter` / `arrested` (`CRIT-03`):** Applied — manual saves are blocked in both states; autosave runs only after any valid domain command increments `clock.day` while `playing`, so no in-encounter reload scumming.
3. **Minimal restock loop (`CRIT-02`):** Applied — supplier interaction + `BUY_CANDY_STOCK` included with stock cap, affordability checks, and zero-stock sale state.
4. **UI resolution / DOM overlay (`HIGH-02`):** Applied — `640×360` canvas with `2×` world camera (`320×180` logical world view), bitmap font, and a synchronous hidden-input file picker contract; no DOM menu rewrite.
5. **Split `add-vertical-slice` (`LOW-01`):** Applied — split into `bootstrap-project`, `add-simulation-core`, `add-world-exploration`, and `add-canvas-ui-and-saves`; the old change directory was removed.

**Also decided for `LOW-02` / `MED-02`:** minimal audio is in scope for the slice; arrest is terminal for the vertical slice with jail/bail/confiscation, passive heat decay, proactive bribery, and passive channels explicitly deferred and documented in `NOTES.md` and `docs/architecture.md`.

---

## Recommended Execution Order for the Next Agent

1. ~~Confirm (or apply documented defaults for) the 5 decisions above.~~ Completed — defaults applied and recorded in the Resolution Map.
2. ~~Fix `CRIT-01` through `CRIT-05` in the delta specs and `docs/architecture.md`.~~ Completed — see Resolution Map and the four revised changes.
3. ~~Update `docs/architecture.md` for `HIGH-01` through `HIGH-07`.~~ Completed — schemas, ports, formulas, no `eventLog`, Tiled contract, resolution, `base: './'`, PRNG/IDs/QA seeds, TS/ESLint pin, Phaser WebGL rule are in the revised architecture and changes.
4. ~~Reconcile `MED-01` through `MED-05`.~~ Completed — input table, audio requirement, save requirements, heat labels, AC mapping, `engines`, `NOTES.md` sync, and Docker files updated.
5. ~~Update `openspec/config.yaml` (`LOW-03`) and optionally split `add-vertical-slice` (`LOW-01`).~~ Completed — config rules added and the change split into four.
6. ~~Run `npx openspec validate <change-id> --strict` on every modified/new change.~~ Completed with Node v22.24.0 — all four changes pass strict validation.

**Next step:** Round 2 follow-ups are complete and all four changes validate strictly. Start implementation with `openspec/changes/bootstrap-project/`, working through `add-simulation-core`, `add-world-exploration`, and `add-canvas-ui-and-saves` in order and archiving each before starting the next.
