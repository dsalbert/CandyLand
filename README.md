# CandyLand

CandyLand is a browser-playable, 16-bit-style city sales and risk RPG. You explore two city districts (`downtown` and `uptown`), travel between them from the pause-menu City Map, sell candy in person or through unlockable passive channels (Internet, Home, Car) from the pause-menu Channels screen, restock from suppliers, manage heat and police encounters, donate to charity, level up and learn skills from the pause-menu Skills screen, and save your progress.

The implementation is split into seven sequential OpenSpec changes:

1. `bootstrap-project` — project tooling, boundaries, and static build setup
2. `add-simulation-core` — deterministic rules, content validation, and save contracts
3. `add-world-exploration` — Tiled district, movement, collision, camera, and interactions
4. `add-canvas-ui-and-saves` — canvas UI, dialogue choices, browser saves, audio, and QA
5. `add-city-districts` — second district (`uptown`), deterministic travel, City Map screen, multi-map switching, save schema v2 migration
6. `add-progression-and-skills` — sale XP/level-ups, skill points, `LEARN_SKILL`, skill content/validation, and the pause-menu Skills screen
7. `add-passive-sales-channels` — internet/home/car passive channels, unlocks, upkeep, capacity bonuses, pause-menu Channels screen, and save schema v3 migration

All seven changes are implemented: the deterministic simulation core, the Tiled world layer with both district maps, the in-canvas UI and dialogue/screens including the pause-menu City Map, Skills, and Channels screens, progression and skill learning, passive channel orders/upkeep/capacity, browser saves with schema v1→v2→v3 migrations and file import/export, gesture-gated audio, and the startup content-validation error screen. The game is playable from the title screen through sales, passive orders/unlocks, restock, charity, district travel, police encounters, arrest recovery, leveling/learning skills, and save/load. Host-side manual browser QA is still tracked in [docs/qa/vertical-slice-checklist.md](docs/qa/vertical-slice-checklist.md) (the agent container has no browser binary; Docker-level verification is skipped because the `docker` CLI is unavailable).

## Requirements

- Node.js `>=22.20.0` (see `.nvmrc`; enforced by `package.json` `engines`)
- npm
- A WebGL-capable modern desktop browser (Chrome, Edge, Firefox, or Safari)
- Optional: Docker and Docker Compose for the reproducible development container

## Documentation

- [Architecture specification](docs/architecture.md)
- [Architecture critique and resolution map](ARCHITECTURE_CRITICE.md)
- [Product notes](NOTES.md)
- [Manual QA checklist](docs/qa/vertical-slice-checklist.md)
- [Browser automation guide](docs/qa/browser-automation.md)
- [Archived OpenSpec changes](openspec/changes/archive/)
- [OpenSpec project configuration](openspec/config.yaml)

## Project structure

The Vite app uses a single package with explicit layers and path aliases:

| Alias | Directory | Purpose |
| --- | --- | --- |
| `@core/*` | `src/core/` | Framework-agnostic deterministic simulation core |
| `@content/*` | `src/content/` | Static content definitions |
| `@game/*` | `src/game/` | Phaser scenes, world systems, input, and audio |
| `@ui/*` | `src/ui/` | In-canvas Phaser UI widgets and screens |
| `@platform/*` | `src/platform/` | Browser/storage adapters implementing core ports |

Aliases are configured in `tsconfig.json`, `vite.config.ts`, and `vitest.config.ts`. The trajectory is tracked in [docs/architecture.md](docs/architecture.md).

## Playing the vertical slice

- **Title screen:** `New Game`, `Continue` (most recent valid save; disabled with a readable message when none exist), and `Load Game`. Open with `?seed=candyland` or `?seed=lucky` to apply a QA seed; during `npm run dev`, the title also shows a dev-only seed field.
- **Controls:** `WASD` or arrow keys move; `E` / `Enter` / `Space` interact or confirm; `Escape` cancels the top modal or opens/closes pause; `I` or `Tab` opens inventory while playing; `P` toggles pause; mouse clicks/hover work on all buttons, lists, and quantity controls. In pause, choose `City Map` to view districts, select a non-current district, and confirm `Travel` (`Escape` returns to Pause without changing state); choose `Skills` to view level/XP/skill points, select a skill, and confirm `Learn Skill`; or choose `Channels` to unlock Internet/Home/Car, select owned candy and quantity, preview, and confirm `Run Order` (`Escape` returns to Pause from each submenu).
- **Districts and stream:** `downtown` (Mara, Sour Strawberry, Candy Wholesaler, City Charity) and `uptown` (Jules, Salted Caramel, Uptown Supplier, Uptown Charity) have distinct price/risk/demand modifiers and their own embedded-tileset Tiled maps (`24×14` Uptown). Talking to NPCs sells candy, visiting suppliers restocks, visiting charities donates, and police encounters resolve with a bribe or arrest. Travel uses `TRAVEL_TO_DISTRICT`, costs `30` minutes by default (`travelTimeCostMinutes`), consumes no RNG, marks the destination visited, and places the player at its spawn facing down. The HUD shows money, heat with numeric/label bands (`Low`/`Watch`/`High`/`Critical`/`Bust`), day/time, current district, and the interaction prompt.
- **Passive channels:** the `street` channel remains active via NPCs. `UNLOCK_CHANNEL` unlocks `internet` (`$80`; price `x0.9`, risk `x0.5`, success `+10%`), `home` (`$120`; price `x1.0`, risk `x0.5`, success `+5%`, `$10/day` upkeep, `+10` capacity), or `car` (`$200`; price `x1.1`, risk `x0.75`, success `+0%`, `$5/day` upkeep, `+20` capacity) with no RNG/time. `RUN_PASSIVE_SALE` (`20` min default `passiveSaleTimeCostMinutes`) resolves one seeded roll for a whole order using the no-NPC formula (no tag affinity/trust), applies proceeds, heat, XP/levels, and channel statistics; successful sales award flat XP and rejected orders award none. Daily upkeep is charged in content order on valid day-rollover commands while playing; unaffordable channels lock. Unlocked capacity bonuses expand the per-item restock cap (`30` base).
- **Progression and skills:** Successful sales award `20` XP by default (`xpPerSuccessfulSale`; flat per sale regardless of quantity, no extra RNG draw); rejected or invalid sales award none. At level `L`, advancing requires `xpPerLevel * L` XP (`100 * L` by default), carrying remainder across multiple level-ups and granting `+1` skill point per level. `LEARN_SKILL` (`{ skillId }`) is playing-only, requires a known skill below `maxRank` and at least one skill point, spends one point, raises rank by one, advances `15` minutes by default (`learnSkillTimeCostMinutes`, with day-rollover autosave), consumes no RNG, and emits `SkillLearned` + `ClockAdvanced`. Shipped skills are Smooth Talker (`maxRank 5`, `+3%` sale success per rank) and Cold Reader (`maxRank 3`, `+5%` per rank); learned ranks feed the existing sale success preview bonus.
- **Saves:** three manual slots (`slot-1`..`slot-3`) plus `autosave` under `localStorage` keys `candyland:save:<slotId>`. The current save schema is version `3` (content version `1.3.0`); valid schema `2` saves are migrated on load/import with a `migrateV2ToV3` channel runtime backfill, and schema `1` saves migrate through v1→v2→v3, preserving progress, RNG, saveId, legacy contentVersion, and target-slot override. Progression fields (`level`, `xp`, `skillPoints`, `skills`) persist without a schema bump. Saving is blocked in police encounters/arrest; autosave fires when any valid command (including travel, learning a skill, or a passive order) advances `clock.day` while playing, using the post-upkeep state. The save/load screen supports Load/Delete/Export/Import per slot (autosave omits Save/Import), overwrite/delete confirmations, corrupt-slot badges, and `Export Current Session` even when storage is unavailable.
- **Audio:** Web Audio unlocks only on the first title-screen gesture, plays synthesized confirm/cancel/error tones, suspends when the tab is hidden, mutes from the pause menu, and degrades silently if Web Audio is missing.
- **QA seeds:** default content yields first-sale success for `?seed=candyland` and rejection for `?seed=lucky`; full AC1–AC21 steps are in [docs/qa/vertical-slice-checklist.md](docs/qa/vertical-slice-checklist.md). The sale screen defaults to owned candy matching the NPC's preferred tags (for example owned Salted Caramel for Jules) and offers `Change Candy` when multiple candies are owned. Passive channel previews use the same seeded RNG order (`candyland` first order succeeds at heat 0; `lucky` rejects).

## Setup and development

Install dependencies once:

```bash
npm install
```

Start the Vite dev server:

```bash
npm run dev
```

The `dev` script passes `--host 0.0.0.0`, so the server is reachable from the host when running inside the container (default port `5173`).

## Build, preview, and subpath hosting

```bash
npm run build
npm run preview
```

`vite.config.ts` sets `base: './'` and runtime asset URLs are relative (`assets/...`, never leading-slash `/assets/...`). The production `dist/` bundle contains both `assets/maps/downtown.tmj` and `assets/maps/uptown.tmj` and can therefore be served from a nested subpath such as `/candyland/` or on static hosts such as GitHub Pages and itch.io. `preview` also binds `0.0.0.0` (port `4173`).

## Scripts and verification

All project commands are defined in `package.json`:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite dev server on `0.0.0.0` |
| `npm run build` | Produce the static production bundle in `dist/` |
| `npm run preview` | Serve the production build on `0.0.0.0` |
| `npm run test` | Run the Vitest suite once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run test:e2e` | Build `dist/` and run the Playwright Chromium browser suite under `/candyland/` |
| `npm run test:e2e:list` | List Playwright browser tests without launching a browser |
| `npm run typecheck` | Typecheck all app, test, and config files |
| `npm run typecheck:core` | Typecheck `src/core` without DOM library types |
| `npm run lint` | Run ESLint over the project |
| `npm run check:boundaries` | Verify core boundary rules and fixture failures |

Playwright browser tests require a Chromium browser binary (`npx playwright install chromium`); see [docs/qa/browser-automation.md](docs/qa/browser-automation.md) for setup, optional Firefox, and nested-subpath serving details.

Core boundary enforcement has three layers:

- `tsconfig.core.json` compiles `src/core/**/*` with `"lib": ["ES2023"]` and no DOM types.
- `eslint.config.js` restricts `phaser`, `@content/*`, `@game/*`, `@ui/*`, `@platform/*`, `window`, `document`, `localStorage`, `indexedDB`, `navigator`, `crypto`, `Date`, and `Math.random` in `src/core/**/*`; it also rejects dynamic `import()` and parent-relative `../` imports escaping the core, while allowing relative `./` sibling imports.
- `npm run check:boundaries` runs the core typecheck and lint, proves every fixture under `tests/fixtures/boundary-violations/` fails lint for the expected rule, checks that a clean sibling `./` import passes, and runs a negative DOM-free typecheck probe proving `window`/`document` are rejected.

`typescript` is the TypeScript 7.1 compiler used by `tsc`. The `typescript6` alias, `.npmrc`, and `scripts/eslint-ts6-compat.cjs` provide the classic TypeScript API still required by the typescript-eslint 8.x parser; keep them together when upgrading the toolchain.

The automated suite covers the simulation core (including deterministic travel, XP/level progression, skill learning, passive channel unlocks/orders/upkeep/capacity, RNG isolation, and time/rollover), content and two-district/skill/channel contracts, schema v1→v2→v3 migration/load/import/export with progression persistence, integration/replay flows, district-world map URL/marker/collision helpers, `GameStore`/`InputMap`/input precedence and suppression, `AudioManager`, the localStorage/browser file/clock/ID adapters, UI selectors (including City Map, Skills, and Channels) and dialogue/modal/toast controllers, and the bitmap font/layout contract. No new runtime dependencies or container changes were introduced for `add-passive-sales-channels` (or the prior expansions), so `Dockerfile` and `docker-compose.yml` remain unchanged.

## WebGL requirement

CandyLand uses Phaser 4.3 with `type: Phaser.WEBGL` and does not silently fall back to the deprecated Canvas renderer. The canvas uses a `640×360` logical size (2× world camera) with `pixelArt` nearest filtering, integer-friendly scaling at `1280×720` (2×) and `1920×1080` (3×), and a preloaded `.fnt`/`.png` bitmap font under `public/assets/fonts/`. `src/main.ts` validates content first and shows an accessible DOM error screen listing content validation issues (no playable session starts); it also checks WebGL availability before creating the Phaser game and shows an explicit WebGL fallback message if the renderer is unavailable.

## Docker development environment

`Dockerfile` and `docker-compose.yml` define the reproducible environment. Host operators with Docker can run:

```bash
docker compose up --build
```

Notes for container use:

- The container root filesystem is read-only; npm cache/logs write under `/home/node/.cache`, which is a `rw,exec,nosuid` tmpfs so cached tools and downloaded browser binaries can execute.
- Parallel worker Git worktrees live under `/home/node/worktrees` (`WORKTREES_DIR`), bind-mounted from `${OPENCODE_WORKTREES_DIR:-../worktrees}` on the host so uncommitted worktrees survive container stop/destroy. Do not use `/tmp` or `/tmp/bun-tmp` for worktrees.
- Inside the container, `dev` and `preview` bind to `0.0.0.0`.
- Compose publishes `127.0.0.1:5173` and `127.0.0.1:4173` by default. Set `OPENCODE_DEV_BIND=0.0.0.0` to expose them on the host network.
- The Dockerfile asserts Node.js `>=22.20.0` at image build time.

Verification limits in the agent container: the `docker` CLI is unavailable, so Docker-level verification (`docker compose config`/image build) is a host-side step; `Dockerfile` and `docker-compose.yml` were reviewed statically and the Node assertion was tested locally. No browser binary is installed either, so live WebGL canvas rendering, visual widget/screen layout at 720p/1080p, DOM fallback display, nested-subpath serving, file-picker gestures, audio gesture/mute behavior, and browser console-error checks remain host/manual QA (see the QA checklist results log). Automated checks cover the production build, unit/content/integration/UI/platform tests, typechecking, lint, boundaries, and OpenSpec validation; no automated nested-subpath browser check is claimed.

## OpenSpec workflow

Non-trivial changes follow the OpenSpec flow: proposal → design/specs/tasks → apply → validate → archive. Validate a change before implementing or archiving it:

```bash
npx openspec validate bootstrap-project --strict
npx openspec validate add-simulation-core --strict
npx openspec validate add-world-exploration --strict
npx openspec validate add-canvas-ui-and-saves --strict
npx openspec validate add-city-districts --strict
npx openspec validate add-progression-and-skills --strict
```

Changes are implemented and archived in order. Keep `docs/architecture.md`, `NOTES.md`, `AGENTS.md`, and OpenSpec artifacts coherent when implementation decisions change.
