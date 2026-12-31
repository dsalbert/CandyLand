# Design

## Context

See `proposal.md` — Why. `GameState.player` already stores `level`, `xp`, `skillPoints`, `skills`, and `stats`; `initial-state.ts` initializes level `1`, XP `0`, skill points `0`, and `{}` skills. `ContentRegistry` already indexes `SkillDefinition` entries, `calculateSkillSuccessBonus` already sums learned ranks into `SalePreview.skillBonus`, and `validateGameState` already rejects unknown skills and ranks outside `0..maxRank`. The shipped dataset has `skills: []` and `CONTENT_VERSION` `1.1.0`, and `SaveEnvelope` schema version is `2`. Core commands are pure transitions in `src/core/engine/transition.ts`, time costs flow through `getActionTimeCostMinutes`, and day-rollover autosave is based on `clock.day` increasing for valid domain commands. The pause menu is a modal in `UIScene`, with `CityMapScreen` as the pattern for a pause submenu that dispatches a domain command.

## Goals / Non-Goals

**Goals:**

- Make the existing progression fields live through deterministic sale XP awards, level-ups, skill points, and `LEARN_SKILL`.
- Ship real skill content and close content/state validation gaps around skill definitions and skill references.
- Add pure selectors plus a pause-menu Skills screen using existing widgets/modal/input patterns.
- Prove progression through unit, content, integration, replay/save-load, and selector tests without touching the save schema.

**Non-Goals:**

- No full skill tree, prerequisite graph, respec, or skill effects beyond the existing `saleSuccessBonusPerRank`.
- No changes to `calculateSuccessChance` inputs beyond consuming learned skill ranks already supported by `calculateSkillSuccessBonus`.
- No new hotkey, input-precedence rule, save schema bump, or dependency/container change.
- No visual/live browser QA in the agent container (no browser binary).

## Decisions

### 1. Skill content and validation

Add two skills to `src/content/dataset.ts` and bump `CONTENT_VERSION` to `1.2.0`:

- `smooth-talker` — `Smooth Talker`, `maxRank: 5`, `saleSuccessBonusPerRank: 0.03` (+3% per rank, max +15%).
- `cold-reader` — `Cold Reader`, `maxRank: 3`, `saleSuccessBonusPerRank: 0.05` (+5% per rank, max +15%).

Both use the existing `SkillDefinition` shape and `skillId()` helper, so they automatically appear in `ContentRegistry.listSkills()` in deterministic content order. Strengthen `validate-content.ts` skill validation: non-empty unique id, non-empty name, integer `maxRank >= 1`, and finite `saleSuccessBonusPerRank` in `(0, 1]`. Channel `UnlockRequirement` `{ type: 'skill' }` must reference a known skill and (`rank` integer) `1 <= rank <= skill.maxRank`; unknown IDs remain rejected. Add tests for shipped skills, duplicate/empty IDs, empty names, bad `maxRank`, bad bonus values, unknown unlock skill IDs, and excessive unlock ranks.

**Alternative considered:** Add a new skill effect field (price bonus, XP bonus) or prerequisite tree. Rejected because the existing `SkillDefinition`/sale formula contract is sufficient for this change and avoids scope creep/save changes.

### 2. Progression balance and XP formula

Add to `BalanceConfig` and `validateBalance`:

- `xpPerSuccessfulSale`: integer `>= 0`, default `20`.
- `xpPerLevel`: integer `>= 1`, default `100`.
- `learnSkillTimeCostMinutes`: integer `>= 0`, default `15`.

Define `getXpToNextLevel(level, xpPerLevel) = xpPerLevel * level` (for `level >= 1`). `player.xp` is progress within the current level, not lifetime XP. `applyXpGain(player, amount, xpPerLevel)` is a pure progression helper that adds the integer amount, and while `xp >= xpPerLevel * level` subtracts that threshold, increments `level` by one, increments `skillPoints` by one, and counts the level-up. It returns the updated `level`, `xp`, `skillPoints`, and `levelsGained`. Carrying the remainder and looping naturally handles multiple level-ups from one award. Default examples: level 1 needs 100 XP for level 2; level 2 then needs 200 XP for level 3 (cumulative 300); a 20 XP sale at level 1 with 90 XP yields level 2 with 10 XP and +1 skill point.

On successful `SELL_CANDY`, apply one flat `xpPerSuccessfulSale` award regardless of quantity; quantity already affects proceeds/risk, and a flat award matches the config name and keeps bulk sale tests simple. Rejected and invalid sales award no XP. No RNG is consumed; the single sale outcome roll remains the only draw. Event contract:

- `XpGained { type: 'XpGained'; amount: number; xp: number; level: number }` — emitted when `amount > 0`, with post-award `xp` (remainder) and `level`.
- `LevelUp { type: 'LevelUp'; level: number; skillPoints: number }` — emitted once per level gained in ascending level order, with the skill points total at that level-up.
- Successful sale event order appends `XpGained` then `LevelUp`(s) before `ClockAdvanced`, preserving the relative order of existing events.

**Alternative considered:** XP per candy or cumulative lifetime XP. Rejected because `xpPerSuccessfulSale` explicitly scopes the award per sale, and per-level progress matches the "XP progress to next level" view-model and the `xpPerLevel * N` threshold wording.

### 3. `LEARN_SKILL` command and skill bonus

Add `LearnSkillCommand { type: 'LEARN_SKILL'; skillId: SkillId }` to `DomainCommand`, `DOMAIN_COMMAND_TYPES`, `COMMAND_TYPES`, `KNOWN_COMMAND_TYPES`, and `TimeCostCommandType`; map it in `getActionTimeCostMinutes` to `balance.learnSkillTimeCostMinutes`. Add `SkillLearned { type: 'SkillLearned'; skillId: SkillId; rank: number; skillPoints: number }`. Add `XpGained`, `LevelUp`, `SkillLearned` to `GAME_EVENT_TYPES`.

`learnSkillHandler` in `progression-system.ts` validates in order: `state.status === 'playing'`, `skillId` is a string and exists (`UNKNOWN_SKILL`), current rank `(player.skills[skillId] ?? 0) < skill.maxRank` (`SKILL_MAXED`), and `player.skillPoints >= 1` (`NO_SKILL_POINTS`). Invalid commands return `commandError` with the unchanged state and no events, so clock/RNG stay unchanged. On success, clone state, decrement `skillPoints`, set `skills[skillId] = rank + 1`, advance the clock via `advanceStateClock(next, getActionTimeCostMinutes('LEARN_SKILL', content.balance))`, and return `[SkillLearned, ClockAdvanced]` with no RNG use. Existing day-rollover autosave in `GameSession` covers learning automatically because it is a domain command whose clock may increment `day`.

Because `calculateSkillSuccessBonus` already reads `state.player.skills` and `calculateSaleBonus`/`computeSalePreview` call it, learning a skill immediately raises `skillBonus` and preview `successChance` (clamped `min..max`). Tests will prove both the helper and preview change; no sale formula rewrite is needed.

**Alternative considered:** Emit `XpGained` on skill learning or a separate `NotificationRaised` event. Rejected: learning spends XP-adjacent points, not XP; `SkillLearned` is sufficient for UI feedback and keeps event ordering deterministic.

### 4. Skills selectors and screen

Add pure `src/ui/selectors/skill-selectors.ts` (exported from `src/ui/index.ts`):

- `SkillsView { level, xp, xpToNextLevel, xpPercent, skillPoints, learnTimeCostMinutes, skills: SkillRowView[] }`.
- `SkillRowView { id, name, rank, maxRank, maxed, saleSuccessBonusPerRank, currentBonus, nextBonus, canLearn, unavailableReason? }` where `currentBonus = rank * bonus`, `nextBonus = maxed ? currentBonus : (rank + 1) * bonus`, and `unavailableReason` is `Max rank reached.` when maxed or `No skill points available.` when `skillPoints < 1`, else `undefined`. Rows preserve `content.listSkills()` order. `xpToNextLevel = getXpToNextLevel(level, xpPerLevel)`, `xpPercent = clamp(xp / xpToNextLevel, 0, 1)`.
- Screen state helpers: `resolveSkillSelectionIndex(view, { preferredSkillId?, currentIndex? })` prefers an explicit skill ID, preserves an in-range selection, and otherwise uses `selectInitialSkillIndex` (first learnable row, else row 0); `selectSkillsInlineMessage(row, submitError?)` returns submit errors as danger priority, otherwise blocked-row `unavailableReason` as muted, otherwise `undefined`.

Add `SkillsScreen` following `CityMapScreen`/`InventoryScreen` patterns: panel `x=80, y=24, width=480, height=312` within `640×360`; title/hint; stats label (`Level`, `XP current/next`, `Skill Points`); `ProgressBar` for XP; list (`ListView`) of skills with `Rank r/max` and `Sale bonus +N%` details and status badge; inline message label; `Learn` button (disabled when selected row cannot learn or submitting) and `Cancel` button; controls hint. Initial render selects the first learnable row (or row 0 when none are learnable) via `resolveSkillSelectionIndex`/`selectInitialSkillIndex`, and all refreshes use the same resolver then apply `selectSkillsInlineMessage` so blocked rows show their reason. Selecting a row updates the Learn button, clears any prior submit error, and shows the unavailable reason inline when blocked. Submitting calls `onLearn(skillId)`; on error it shows a wrapped (72-char, max 2 lines) inline error that is preserved until the selection changes and stays open; on success it refreshes the view, list, stats, and XP bar, preserves selection, and shows the selected row's unavailable reason inline when blocked (UIScene `SkillLearned` event supplies toast/audio feedback). Escape/cancel closes back to Pause via existing `ModalStack` focus restoration. Add `onSkills` callback + `Skills` button to `PauseMenuScreen` (compact 7-button layout via `getPauseMenuButtonRect` fits the existing panel), add `'skills'` to `ModalKind`, and wire `UIScene` to push the modal from Pause, dispatch `LEARN_SKILL` through `dispatchDomain`, keep it open on error, and handle `SkillLearned`/`LevelUp` events with toast/audio. No new input bindings or precedence rules are added. Update the font/layout frame test and add a pause 7-button layout test.

**Alternative considered:** Put skills in the inventory screen or add a hotkey. Rejected: pause submenu matches City Map and avoids input-precedence changes; a separate screen keeps the selector/data-driven pattern.

### 5. Persistence, determinism, and environment

No save schema change: `GameState` already has progression fields, `SaveEnvelope` stays schema `2`, and `validateGameState` already rejects unknown skill IDs and invalid ranks. Save/load tests will assert level/XP/skill points/skill ranks/clock/RNG restore and reject malformed progression states. Replay tests will include a fresh two-session deterministic sequence with valid level-ups and valid `LEARN_SKILL` before and after save/load; identical seeds/commands must produce deep-equal state/events, and invalid commands leave state/clock/RNG unchanged. The content version bump only changes the envelope metadata written on new saves; legacy schema v1/v2 saves keep loading because validation checks IDs, not the old version string.

Core boundary: all new progression logic and selectors/command/event types remain in `src/core` or pure `src/ui` selector modules; no Phaser/DOM imports enter core. No new npm/system/browser dependencies or Docker/Compose changes are expected, so `Dockerfile` and `docker-compose.yml` remain unchanged; verify static configuration review and local Node assertions, and record Docker-level verification skipped because `docker` is unavailable. Live browser/visual QA remains host-side because no browser binary is installed.

## Risks / Trade-offs

- **XP threshold ambiguity** → Document level `L` threshold as `xpPerLevel * L` with current-level `xp` and remainder carry; tests cover multiple level-ups at a single award.
- **Event ordering churn in existing sale tests** → Append new XP/level events without reordering existing sale events; update/extend tests using `arrayContaining` or explicit sequences.
- **Content version bump breaks tests/docs hardcoding `1.1.0`** → Update content/save tests and all docs to `1.2.0`; schema stays `2` so migrations are unaffected.
- **Skills screen layout overflow at 640×360** → Use compact list rows, a single stats line, one button row, bounded 72-char/2-line message wrapping, and add the Skills frame plus pause 7-button layout to the canvas layout contract test.
- **Invalid learn command accidentally spends state/time** → Validate fully before cloning/mutating and unit-test unknown skill, maxed rank, zero points, non-playing status, day rollover, and RNG isolation.
- **No browser in agent container** → Keep selectors/screen decisions pure and unit-tested; record live pause-menu Skills visual/input checks as host/manual QA.

## Migration Plan

No save schema migration or data rewrite is required. New saves record content version `1.2.0`; existing schema `1`/`2` saves with `level`/`xp`/`skillPoints`/`skills` continue to load because the state contract is unchanged and validation accepts any valid skill IDs from the active content (including empty `skills`). Rollback simply reverts code/content to `1.1.0`; saves created during this change that include new skill IDs would then fail validation as unknown skills, so operators should export/back up saves before rolling back. No server-side deployment or environment migration exists.

## Open Questions

None blocking. Future skill-tree branches/prerequisites and additional skill effect types are deferred without affecting this contract.
