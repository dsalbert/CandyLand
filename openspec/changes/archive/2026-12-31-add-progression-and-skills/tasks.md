# Tasks

## 1. Skills content and validation

- [x] 1.1 Add `smooth-talker` and `cold-reader` skill definitions to `src/content/dataset.ts` using `SkillDefinition` and bump `CONTENT_VERSION` to `1.2.0`; verify content-validation tests resolve both skills and the shipped version.
- [x] 1.2 Strengthen skill content validation (unique non-empty IDs, non-empty names, integer `maxRank >= 1`, `saleSuccessBonusPerRank` in `(0, 1]`, channel skill unlock references known skills with rank `1..maxRank`); verify content-validation tests cover each rejection case and shipped content passes.
- [x] 1.3 Update `tests/content/content-validation.test.ts` and other version assertions for `1.2.0`, add shipped-skill/validation tests, and document the skill content/validation contract in `docs/architecture.md`; verify `npm run test -- tests/content` passes.

## 2. Progression balance, XP, and `LEARN_SKILL`

- [x] 2.1 Add `xpPerSuccessfulSale` (`20`), `xpPerLevel` (`100`), and `learnSkillTimeCostMinutes` (`15`) to `BalanceConfig`, `validateBalance`, and the shipped balance dataset with integer/range validation; verify validation tests accept defaults/zero-allowed values and reject negative/non-integer/non-positive cases.
- [x] 2.2 Implement pure deterministic XP helpers in `progression-system.ts` (`getXpToNextLevel`, `applyXpGain`) with threshold `xpPerLevel * level`, remainder carry, and multiple level-ups; verify unit tests cover thresholds, remainder, and multi-level awards.
- [x] 2.3 Add `XpGained`, `LevelUp`, `SkillLearned` events, `LEARN_SKILL` command types/catalogs/time-cost mapping, and transition wiring; verify typecheck and catalog/time-cost tests pass.
- [x] 2.4 Award flat `xpPerSuccessfulSale` XP on successful `SELL_CANDY` only, emitting `XpGained` and one `LevelUp` per level gained with no extra RNG; verify existing sale tests plus new success/rejected/invalid/level-up tests pass.
- [x] 2.5 Implement `learnSkillHandler` (playing-only, known skill, rank below `maxRank`, at least one skill point; spend point, increment rank, advance clock with rollover, no RNG, emit `SkillLearned` + `ClockAdvanced`; invalid leaves state/clock/RNG unchanged); verify unit tests for success, each rejection, direct handler, day rollover, and autosave eligibility.
- [x] 2.6 Add integration/replay/save-load tests proving XP/levels/skills persist across save/load, fresh two-session deterministic replay with valid level-ups and `LEARN_SKILL` before and after save/load matches, invalid learn commands consume no RNG, and learned ranks increase sale preview success bonus; verify `npm run test -- tests/core tests/integration` passes.
- [x] 2.7 Update `docs/architecture.md` and `NOTES.md` with exact progression formulas, balance defaults, event contracts, and skill-bonus preview behavior; verify documented values match dataset/tests.

## 3. Skills selectors and pause-menu UI

- [x] 3.1 Add pure `src/ui/selectors/skill-selectors.ts` for level, XP progress to next level, skill points, learn time cost, and skill rows (rank/max, bonuses, learn availability/reason) and export from `src/ui/index.ts`; verify selector unit tests cover available, maxed, no-points, XP progress, and unrelated-state stability.
- [x] 3.2 Build `SkillsScreen` with level/XP/skill-points header, XP bar, skill list with rank/bonus, initial learnable selection, blocked-row inline feedback, Learn/Cancel actions, inline errors that survive until selection changes, success refresh, Escape/cancel returning to Pause, bounded 72-char/2-line wrapping, and layout within `640×360`; verify screen state helper/source-wiring tests and frame layout tests pass.
- [x] 3.3 Add `Skills` button to `PauseMenuScreen`, add `skills` modal kind, wire `UIScene` open/dispatch/`LEARN_SKILL`/refresh/feedback (toast/audio for `SkillLearned`/`LevelUp`, keep open on error), and ensure no new hotkey/input-precedence changes; verify typecheck, existing input/modal tests, pause seven-button layout test, and new UI tests pass.
- [x] 3.4 Update `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, and `docs/qa/vertical-slice-checklist.md` for Skills UI, progression, AC20, and host/browser QA steps; verify docs are consistent with shipped defaults and commands.

## 4. Verification and environment review

- [x] 4.1 Confirm no new dependencies/services/runtime requirements were introduced and `Dockerfile`/`docker-compose.yml` remain unchanged and statically aligned; record Docker-level verification skipped because `docker` is unavailable and document the static review.
- [x] 4.2 Run `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npx openspec validate add-progression-and-skills --strict`, and `git diff --check`; verify all succeed and record skipped browser/Docker manual QA in the QA checklist results log.

## Workflow follow-up

- Leave this change active for orchestrator review; do not archive.
- After review/acceptance, archive the change to merge the delta specs into main specs.
