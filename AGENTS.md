# AGENTS.md

## Project context

CandyLand is a browser-playable, 16-bit-style city sales and risk RPG.

- Technical architecture: [`docs/architecture.md`](docs/architecture.md)
- Architecture critique and resolution map: [`ARCHITECTURE_CRITICE.md`](ARCHITECTURE_CRITICE.md)
- Product notes: [`NOTES.md`](NOTES.md)
- Archived OpenSpec changes (implemented and reviewed in order):
  1. [`bootstrap-project`](openspec/changes/archive/2026-12-31-bootstrap-project/) — scaffold/toolchain
  2. [`add-simulation-core`](openspec/changes/archive/2026-12-31-add-simulation-core/) — simulation/save core
  3. [`add-world-exploration`](openspec/changes/archive/2026-12-31-add-world-exploration/) — Tiled world/player/interactions
  4. [`add-canvas-ui-and-saves`](openspec/changes/archive/2026-12-31-add-canvas-ui-and-saves/) — canvas UI/dialogue/screens/browser saves/audio/QA
  5. [`add-city-districts`](openspec/changes/archive/2026-12-31-add-city-districts/) — second district `uptown`, deterministic travel, City Map, multi-map world switching, save schema v2 migration
  6. [`add-browser-qa-automation`](openspec/changes/archive/2026-12-31-add-browser-qa-automation/) — Playwright Chromium/Firefox browser QA, read-only `?qa=1` bridge, nested-subpath serving, Docker browser tooling The vertical slice plus second-district expansion is fully implemented in code. Automated verification (tests, typechecks, lint, boundary check, build, OpenSpec validation) runs in the agent container. Host/manual browser QA (including two-district map rendering/switching, City Map travel flow, live canvas rendering, 720p/1080p visual checks, file-picker gestures, audio gesture/suspend, nested-subpath serving of both `.tmj` files, browser v1→v2 save migration, and WebGL fallback) is skipped in the agent container because no browser binary is installed and remains pending for host operators; see [`docs/qa/vertical-slice-checklist.md`](docs/qa/vertical-slice-checklist.md). Docker-level verification is also skipped because the `docker` CLI is unavailable; `Dockerfile`/`docker-compose.yml` were reviewed statically and unchanged for `add-city-districts`.
  7. [`add-progression-and-skills`](openspec/changes/archive/2026-12-31-add-progression-and-skills/) — sale XP/level-ups, skill points, `LEARN_SKILL`, skill content/validation, and pause-menu Skills screen The vertical slice plus second-district and progression/skills expansions are fully implemented in code. Automated verification (tests, typechecks, lint, boundary check, build, OpenSpec validation) runs in the agent container. Host/manual browser QA (including two-district map rendering/switching, City Map travel flow, Skills screen progression/learning flow, live canvas rendering, 720p/1080p visual checks, file-picker gestures, audio gesture/suspend, nested-subpath serving of both `.tmj` files, browser v1→v2 save migration, and WebGL fallback) is skipped in the agent container because no browser binary is installed and remains pending for host operators; see [`docs/qa/vertical-slice-checklist.md`](docs/qa/vertical-slice-checklist.md). Docker-level verification is also skipped because the `docker` CLI is unavailable; `Dockerfile`/`docker-compose.yml` were reviewed statically and unchanged for `add-progression-and-skills`.

## Environment and dependency policy

`Dockerfile` and `docker-compose.yml` define the reproducible development and runtime environment.

**Agent environment:** Agents operate *inside* the project container defined by `Dockerfile` and `docker-compose.yml`, not on the host. The `docker` CLI is not available in this environment, so commands such as `docker build`, `docker compose config`, and `docker compose up` cannot be run. Do not block on or repeatedly attempt Docker commands: update `Dockerfile`/`docker-compose.yml` when required, verify everything that can be checked locally (for example Node version-assertion expressions or static config review), and explicitly record that Docker-level verification was skipped because `docker` is unavailable. Host-side Docker commands are for human operators only. No browser binary is installed in the agent container either: live WebGL canvas rendering, fallback display, and browser console-error checks are skipped locally and remain host/manual QA.

Any change that adds, removes, upgrades, or configures the following MUST update `Dockerfile` and/or `docker-compose.yml` in the same change:

- System packages or native libraries
- Language runtimes or global tools
- npm packages that require system dependencies or browser tooling
- Services, ports, volumes, tmpfs mounts, or environment variables
- Test/browser automation dependencies
- Runtime requirements for the dev server or production preview

Project JavaScript/TypeScript libraries belong in `package.json` and `package-lock.json`. Do not rely on ad hoc tools installed only in the current shell; if a tool is required for the project, encode it in the Docker image or project dependencies.

The container root filesystem is read-only. npm cache and logs are redirected under `/home/node/.cache`, and the Vite/preview servers must bind to `0.0.0.0` inside the container. Compose publishes ports `5173` and `4173` to loopback on the host by default.

The toolchain is Node `>=22.20.0`, TypeScript 7.1 (`typescript`), Vite 8.4, Vitest 5.1, Phaser 4.3 (WebGL), and ESLint with `typescript-eslint >=8.78.0`. Because the typescript-eslint 8.x parser still loads the classic TypeScript API, `.npmrc` enables legacy peer resolution, `typescript6` is installed as a parser-only alias in `devDependencies`, and `scripts/eslint-ts6-compat.cjs` maps the parser's `typescript` import to that alias. Keep these pieces together when upgrading the toolchain. All project scripts (`dev`, `build`, `preview`, `test`, `test:watch`, `typecheck`, `typecheck:core`, `lint`, `check:boundaries`) live in `package.json` and are documented in `README.md`.

## Architecture invariants

- `src/core/` is framework-agnostic and deterministic: no Phaser, DOM/browser APIs, `@content/*`, `@game/*`, `@ui/*`, `@platform/*`, `window`, `document`, `localStorage`, `indexedDB`, `navigator`, `crypto`, `Date`, or `Math.random`. Ports live in `src/core/ports/`. Dynamic `import()` and parent-relative `../` imports escaping core are restricted; relative `./` sibling imports remain valid. The boundary is enforced by `tsconfig.core.json` (`ES2023`, no DOM), ESLint rules, and `npm run check:boundaries` using fixtures in `tests/fixtures/boundary-violations/` plus a DOM-free negative typecheck probe.
- `src/ui/index.ts` exports only DOM/Phaser-free modules (selectors including City Map and Skills, controllers, modal stack, toast queue, text/theme tokens) so Node tests can import `@ui`; Phaser widgets/screens (including `PauseMenuScreen`/`CityMapScreen`/`SkillsScreen`) import Phaser directly and are consumed by `src/game/scenes/*`.
- Canvas UI logical size is `640×360` with a 2× world camera, bitmap font at `public/assets/fonts/candyland.{fnt,png}` (XML bitmap-font descriptor preloaded in `PreloadScene`), and a single shared `InputMap`/`InputPrecedence` owned by the scenes. Modal screens block world input through `WorldInputState`; modal focus tokens restore through `ModalStack`. City Map is a `cityMap` modal pushed over `pause`; Escape closes only City Map back to Pause, and successful travel closes both only after dispatch succeeds. Skills is a `skills` modal pushed over `pause`; Escape/cancel closes only Skills back to Pause, successful learning keeps Skills open and refreshes it, and no new hotkey/precedence rule is added.
- Saves use `LocalStorageSaveStorage` with fixed keys `candyland:save:slot-1`, `candyland:save:slot-2`, `candyland:save:slot-3`, and `candyland:save:autosave`, typed `SaveStorageError` codes (`unavailable`, `quota`, `corrupt`, `io`), per-slot corrupt isolation, and active-session export that does not touch storage. Audio unlocks only from the title gesture; no new dependencies or Docker changes were introduced by the UI/save or city-district changes.
- Path aliases are `@core/*`, `@content/*`, `@game/*`, `@ui/*`, and `@platform/*` in `tsconfig.json`, `vite.config.ts`, and `vitest.config.ts`.
- Content version is `1.2.0` with two districts (`downtown`, `uptown`) and two skills (`smooth-talker` maxRank `5`/`0.03` per rank, `cold-reader` maxRank `3`/`0.05` per rank), each district with an embedded-tileset `.tmj` under `public/assets/maps/` matching its `src/content/dataset.ts` contract. Preload/World map loading uses the pure relative helper (`assets/maps/<tilemapKey>.tmj`); `WorldScene` rebuilds and disposes the active district map/entities/targets/listeners after new/load/travel.
- Currency is integer whole dollars; heat and reputation are integer `0..100`; game time is action-based (`clock.day` / `clock.minutes`). `travelTimeCostMinutes` defaults to `30` (nonnegative integer). `TRAVEL_TO_DISTRICT` is playing-only, validates destination existence and difference from current district, sets destination spawn/facing `down`/`visited`, advances time, emits `DistrictTraveled` then `ClockAdvanced`, and consumes no RNG.
- Progression balance defaults: `xpPerSuccessfulSale` `20` (nonnegative integer), `xpPerLevel` `100` (positive integer), `learnSkillTimeCostMinutes` `15` (nonnegative integer). At level `L`, advancing needs `xpPerLevel * L` XP; `player.xp` is current-level progress, carry remainder and grant `+1` skill point per level (multiple level-ups per award supported). Successful `SELL_CANDY` awards flat XP with no extra RNG draw (rejected/invalid awards none) and emits `XpGained` + `LevelUp` per level; `LEARN_SKILL` (`{ skillId }`) is playing-only, known skill below `maxRank`, `skillPoints >= 1`, spends one point, increments rank, advances time, consumes no RNG, and emits `SkillLearned` then `ClockAdvanced`; invalid commands leave state/clock/RNG unchanged.
- `schemaVersion` exists only on `SaveEnvelope`, not `GameState`; `GameState` has no `eventLog`. `CURRENT_SCHEMA_VERSION` is `2` (no schema bump for progression; existing fields `player.level/xp/skillPoints/skills` persist and validate, rejecting unknown skills/out-of-range ranks). Saves include `contentVersion`. Migrations receive a `MigrationContext` with the active `ContentRegistry`; the default `1 -> 2` migration backfills missing content district/NPC/channel runtime entries while preserving existing progress/RNG and leaving unknown entries for validation rejection.
- RNG is seeded (`mulberry32` + deterministic hash) and only valid gameplay probability rolls consume draws.
- Vite uses `base: './'` and all asset URLs are relative; production build includes both `dist/assets/maps/downtown.tmj` and `dist/assets/maps/uptown.tmj`.

## Workflow expectations

- For non-trivial features, follow the OpenSpec proposal → design/specs/tasks → apply → validate → archive workflow.
- Keep OpenSpec artifacts, `docs/architecture.md`, `NOTES.md`, `AGENTS.md`, and implementation decisions coherent.
- Run the narrowest relevant tests first, then `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, and `npx openspec validate <change-id> --strict` as appropriate.
- Keep `tasks.md` checkboxes synchronized only after each behavior is implemented and verified. Record skipped host/browser QA and Docker-level verification explicitly when no browser binary or `docker` CLI is available.
- Do not commit `node_modules/`, `dist/`, coverage output, local caches, or environment files.
- Whenever changes are committed to a branch and the branch is likely to be pushed, generate a copy-pasteable PR/MR description (see `.agents/skills/pr-description/SKILL.md`). If GitHub API auth is available after pushing, create/update the PR body automatically.
