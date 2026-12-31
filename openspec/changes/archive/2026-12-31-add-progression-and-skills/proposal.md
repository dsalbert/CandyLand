# Proposal

## Why

CandyLand already stores `player.level`, `player.xp`, `player.skillPoints`, and `player.skills`, and the sale formula already includes a skill bonus, but players cannot earn XP, level up, or learn any skills. Adding deterministic progression and a Skills menu makes successful sales meaningful beyond immediate cash and lets the existing skill-bonus preview become reachable through play.

## What Changes

- Add two skill definitions (`smooth-talker` and `cold-reader`) to the shipped content dataset, strengthen skill content validation (required names, rank/bonus ranges, unique IDs, and known skill IDs/ranks in channel unlock requirements), and bump `CONTENT_VERSION` to `1.2.0`.
- Add progression settings to `BalanceConfig`: `xpPerSuccessfulSale` (default `20`), `xpPerLevel` (default `100`), and `learnSkillTimeCostMinutes` (default `15`), with integer/range validation.
- Award deterministic XP on successful `SELL_CANDY` only (no XP on rejected or invalid sales), leveling up with carried remainder, multiple level-ups per award, `+1` skill point per level, and new `XpGained`/`LevelUp` events.
- Add the deterministic, playing-only `LEARN_SKILL` command (`{ skillId }`): validates a known skill, rank below `maxRank`, and at least one skill point; spends one point, increments the skill rank, advances the clock by `learnSkillTimeCostMinutes`, consumes no RNG, and emits `SkillLearned` plus `ClockAdvanced`.
- Wire progression/skill events and command/time-cost mappings into the command and event catalogs, and keep sale previews/success chance using learned skill ranks.
- Add pure Skills selectors (level, XP progress, skill points, skill rows with rank/bonus/learn availability/reason), a pause-menu `Skills` screen and `skills` modal kind, `UIScene` dispatch/feedback, and screen/selector tests.
- Add unit, content, integration, replay/save-load, and selector tests, and update `README.md`, `NOTES.md`, `docs/architecture.md`, `AGENTS.md`, and the manual QA checklist (including a new AC20).
- No save schema bump is needed: progression fields already exist in `GameState` and loaded-state validation already rejects unknown skills or out-of-range ranks. No new dependencies, services, or container changes are expected.

## Capabilities

### New Capabilities

- `progression-and-skills`: skill content and validation, XP/level/skill-point progression rules, deterministic `LEARN_SKILL` behavior, progression events/time costs, the Skills view-model and pause-menu screen, and persistence/replay guarantees.

### Modified Capabilities

- `candy-sales`: successful sales now award configured XP and can trigger level-ups (emitting progression events); learned skill ranks contribute to the sale success bonus preview and resolution.

## Impact

- **Core:** `content/content-schemas.ts`, `content/validate-content.ts`, `commands/Command.ts`, `commands/command-catalog.ts`, `events/GameEvent.ts`, `events/event-catalog.ts`, `engine/transition.ts`, `systems/time-system.ts`, `systems/progression-system.ts`, `systems/sales-system.ts`, and new/extended unit and integration tests.
- **Content:** `src/content/dataset.ts` (two skills, balance progression defaults), `src/content/content-version.ts` (`1.2.0`), content validation tests.
- **UI/Game:** new `src/ui/selectors/skill-selectors.ts`, new `src/ui/screens/SkillsScreen.ts`, `src/ui/ModalStack.ts`, `src/ui/screens/PauseMenuScreen.ts`, `src/game/scenes/UIScene.ts`, and pure UI selector tests.
- **Docs:** `README.md`, `NOTES.md`, `docs/architecture.md`, `AGENTS.md`, `docs/qa/vertical-slice-checklist.md`.
- **Acceptance criteria:** adds AC20 (progression and skills) and extends AC5/AC6/AC12/AC14/AC15/AC17-related coverage for XP, level-ups, learning, save/load, and previews.
- **Environment Impact:** No new npm packages, system libraries, services, ports, volumes, or environment variables are required. `Dockerfile` and `docker-compose.yml` should remain unchanged; Docker-level and live browser verification remain skipped in the agent container because the `docker` CLI and browser binary are unavailable, with static/local automated checks recorded instead.
