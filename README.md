# CandyLand

CandyLand is a browser-playable, 16-bit-style city sales and risk RPG. You explore two expanded city districts (`downtown` and `uptown`) packed with buildings, roads, parks, plazas, and alleys, enter selected shops and civic buildings to explore generated interiors, inspect landmarks and rest on benches and plazas at interactive city objects, travel between districts from the pause-menu City Map, sell candy in person or through unlockable passive channels (Internet, Home, Car) from the pause-menu Channels screen, restock from suppliers, manage heat through passive decay, proactive bribery, police encounters, charity, and a non-terminal jail/bail/confiscation cycle, level up and learn skills from the pause-menu Skills screen, and save your progress.

The implementation is split into thirteen sequential OpenSpec changes:

1. `bootstrap-project` — project tooling, boundaries, and static build setup
2. `add-simulation-core` — deterministic rules, content validation, and save contracts
3. `add-world-exploration` — Tiled district, movement, collision, camera, and interactions
4. `add-canvas-ui-and-saves` — canvas UI, dialogue choices, browser saves, audio, and QA
5. `add-city-districts` — second district (`uptown`), deterministic travel, City Map screen, multi-map switching, save schema v2 migration
6. `add-browser-qa-automation` — Playwright Chromium/Firefox browser QA, read-only `?qa=1` bridge, nested-subpath serving, and Docker browser tooling
7. `add-progression-and-skills` — sale XP/level-ups, skill points, `LEARN_SKILL`, skill content/validation, and the pause-menu Skills screen
8. `add-passive-sales-channels` — internet/home/car passive channels, unlocks, upkeep, capacity bonuses, pause-menu Channels screen, and save schema v3 migration
9. `add-heat-justice-mechanics` — deterministic passive heat decay, proactive bribery, non-terminal jail/bail/confiscation, pause-menu Bribe and Jail screens, save schema v4 migration, and AC22
10. `expand-city-maps` — 4–5× larger district maps with buildings, roads, parks, plazas, alleys, landmarks, and connectivity validation
11. `add-interactive-city-objects` — content-defined `inspect`/`rest` city objects (benches, fountains, clocks), validated `object` map markers, `cityObject` modal, inspect descriptions, and 60-minute bench rest reusing `REST_OR_ADVANCE_TIME`
12. `add-enterable-buildings` — content-defined enterable buildings, validated `building` markers, generated interior maps, deterministic `ENTER_BUILDING`/`EXIT_BUILDING` commands/events, persisted `player.interiorId` with save schema v5 migration, HUD building name, and AC25
13. `add-court-trial` — optional one-shot court/trial mini-game from Jail, content-defined approaches and balance, deterministic seeded argument rounds and verdicts, Court/Jail screens, save schema v6 migration, and AC26

All thirteen changes are implemented, reviewed, and archived. The game includes the deterministic simulation core, the Tiled world layer with both expanded district maps (`downtown` `44×26`, `uptown` `52×30`) and four generated building interiors, the in-canvas UI and dialogue/screens including the nine-button pause menu with City Map, Skills, Channels, and Bribe screens plus the non-dismissible Jail/Court screens and world-opened City Object screen, progression and skill learning, passive channel orders/upkeep/capacity, passive heat decay/proactive bribery/jail-bail-serve and optional court-trial recovery, interactive city-object inspect/rest interactions, enterable building entry/exit with persisted interiors, browser saves with schema v1→v2→v3→v4→v5→v6 migrations and file import/export, gesture-gated audio, and the startup content-validation error screen. The game is playable from the title screen through sales, passive orders/unlocks, restock, charity, district travel, building/interior exploration, landmark inspection/bench resting, police encounters, proactive bribery, jail/bail/serve-time or court-trial recovery, leveling/learning skills, and save/load. Host-side manual browser QA is still tracked in [docs/qa/vertical-slice-checklist.md](docs/qa/vertical-slice-checklist.md) (the agent container has no browser binary; Docker-level verification is skipped because the `docker` CLI is unavailable).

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
- **Controls:** `WASD` or arrow keys move; `E` / `Enter` / `Space` interact or confirm; `Escape` cancels the top modal or opens/closes pause; `I` or `Tab` opens inventory while playing; `P` toggles pause; mouse clicks/hover work on all buttons, lists, and quantity controls. In pause (nine buttons: `Resume`, `City Map`, `Skills`, `Channels`, `Bribe`, `Save Game`, `Load Game`, `Sound`, `Return to Title`), choose `City Map` to view districts, select a non-current district, and confirm `Travel` (`Escape` returns to Pause without changing state); choose `Skills` to view level/XP/skill points, select a skill, and confirm `Learn Skill`; choose `Channels` to unlock Internet/Home/Car, select owned candy and quantity, preview, and confirm `Run Order`; or choose `Bribe` to view heat/money/cost/success/penalty availability and confirm `Offer Bribe` (`Offer Bribe` is disabled when unavailable; inline errors/outcomes refresh in place; `Escape` returns to Pause from each submenu; a failed proactive bribe that reaches heat 100 replaces the modal with the police encounter screen). In Jail, choose `Request Trial` to enter the non-dismissible Court screen: select an unused argument, confirm `Present Argument` to spend `10` minutes and one seeded reputation-scaled roll across three rounds, and reach a deterministic verdict (dismissal, reduced bail, upheld terms, or contempt); Escape/P/I/Tab and saving remain blocked. Out in the city, approach a visible landmark or bench to see its `E:` prompt: activating a fountain/clock opens a description with Close only, while activating a bench previews `Rest for 60 min` and dispatches existing `REST_OR_ADVANCE_TIME` (`Escape` closes only the object modal back to the world; `P`/`I`/`Tab` are ignored while it is open). Approach a building entrance to see `E: Enter <Building>`; activating enters its interior map (HUD shows the building name and the exit prompt appears near the door), and `E` near the interior exit returns to the building's exterior point facing down. Enter/exit consume no time, RNG, or money, use no new modal or hotkey, and travel from inside a building clears the interior before relocating to the destination district spawn.
- **Districts and stream:** `downtown` (Mara, Sour Strawberry, Candy Wholesaler, City Charity) and `uptown` (Jules, Salted Caramel, Uptown Supplier, Uptown Charity) have distinct price/risk/demand modifiers and their own embedded-tileset Tiled maps: Downtown is now `44×26` tiles (`704×416` px, `4.77×` the original area) with shop rows, brick/marble buildings, a central plaza/fountain, park/pond, alley yards, and a civic forecourt; Uptown is `52×30` tiles (`832×480` px, `4.64×` the original area) with marble storefronts, a garden fountain plaza, candy promenade, pond park, civic hall forecourt, and service alley. Talking to NPCs sells candy, visiting suppliers restocks, visiting charities donates, and police encounters resolve with an encounter bribe or `Accept Arrest`; a failed encounter bribe or accepted arrest books non-terminal jail rather than ending the run. Four buildings are enterable (introduced in content version `1.6.0`, current content `1.7.0`): Downtown's Sweet Spot Candy Shop `(104,88)` and Downtown Civic Hall `(600,360)`, and Uptown's Uptown Confectionery `(488,264)` and Uptown Marble Gallery `(72,424)`; each has a generated interior `.tmj` map (`sweet-spot-candy-shop-interior`, `downtown-civic-hall-interior`, `uptown-confectionery-interior`, `uptown-marble-gallery-interior`) with solid walls/furniture, walkable entry spawn and exit point, and an `E: Exit to <District>` prompt. Interactive city objects (eight content-defined `inspect`/`rest` objects) sit on visible benches, fountains, and clocks: Downtown has Plaza Bench/Park Bench (rest) plus Candy Plaza Fountain/Plaza Clock (inspect); Uptown has Garden Bench/Pond Bench (rest) plus Garden Fountain/Civic Hall Clock (inspect). Resting advances `restTimeCostMinutes` (`60`) through existing `REST_OR_ADVANCE_TIME` (normal passive decay/day-rollover upkeep/autosave, no RNG or new core command/schema); inspecting is UI-only. Travel uses `TRAVEL_TO_DISTRICT`, costs `30` minutes by default (`travelTimeCostMinutes`), consumes no RNG, marks the destination visited, and places the player at its spawn facing down. The HUD shows money, heat with numeric/label bands (`Low`/`Watch`/`High`/`Critical`/`Bust`), day/time, current district, and the interaction prompt.
- **Heat, bribery, and jail:** heat is clamped `0..100`; any valid action pushing it to 100 starts a `policeEncounter`. Passive heat decay is deterministic action-time decay (`heatDecayMinutesPerPoint` default `60`, positive integer): valid commands that start and end in `playing` subtract `min(heat, floor(absMinutes(next) / 60) - floor(absMinutes(prev) / 60))` after handler/upkeep events, emit `HeatDecayed` then `HeatChanged` when heat drops, and never consume RNG; invalid, frame-sync, encounter, jail, and court paths do not decay (`absoluteMinutes = (day - 1) * 1440 + minutes`). `BRIBE_POLICE` (pause `Bribe` → `Offer Bribe`) is playing-only with heat at least `minHeat` (`1`) and money at least `cost` (`30`), consumes exactly one seeded RNG draw against `successChance` `0.6`, increments `stats.bribesAttempted`, and advances `bribeTimeCostMinutes` (`5`); success deducts `$30` and reduces heat by `25` (`ProactiveBribeAccepted`, `MoneyChanged`, `HeatChanged`, `ClockAdvanced`) while failure keeps money, adds `20` heat (`ProactiveBribeRejected`, `HeatChanged`, `ClockAdvanced`, then `PoliceEncounterStarted` if heat reaches 100). Failed encounter `OFFER_BRIBE` and `ACCEPT_ARREST` book `jailed` with `jail = { releaseDay: clock.day + sentenceDays, bailAmount: bailCost, trialUsed: false }` (defaults `1` day / `$100`), confiscating `floor(money * 25%)` and `floor(stack * 50%)` per candy stack in content order and clamping heat to `25` (`PlayerArrested`, `JailBooked`, booking money/inventory/heat events). While `jailed`, only `PAY_BAIL` (deducts `bailAmount`, advances `10` minutes), `SERVE_JAIL_TIME` (advances `releaseDay - clock.day` days at `1440` minutes/day), and `REQUEST_TRIAL` (one trial per booking) are valid; bail/serve clear `jail`, return to `playing`, consume no RNG, and can trigger day-rollover upkeep/autosave on release. `REQUEST_TRIAL` moves the terms to `trial`, clears `jail`, enters non-dismissible `court`, and consumes no time or RNG. In court, `PRESENT_ARGUMENT` requires a known unused content approach and consumes one seeded roll against `clamp01(successChance + reputationSuccessBonus * clamp01(reputation / 100))`; each valid argument records the approach, advances `argumentTimeCostMinutes` (`10`), and adds its persuasion points on success. Three shipped approaches are `calm-testimony` (`0.75`/`+0`/1 point), `character-witness` (`0.45`/`+0.4`/1), and `procedural-motion` (`0.35`/`+0.1`/2); thresholds are dismissal `4+`, reduced bail `2+`, upheld `1+`, contempt `0`. Final verdicts are `dismissed` (release to `playing`), `reduced` (jail with bail reduced by `50%` floor), `upheld` (original terms), or `contempt` (`+1` day and bail increased by `25%` ceil), with jailed verdicts setting `trialUsed: true` and clamping `releaseDay` to `max(originalReleaseDay, clock.day)`. The non-dismissible `Jail` screen shows run summary, bail/release-day/trial-used terms, Pay Bail (disabled with reason when unaffordable), Serve Time, Request Trial (disabled with reason when used), Load Game, and New Game; the non-dismissible `Court` screen shows round, persuasion, thresholds, reputation, approach chances/points, and Present Argument. World actions and saving are blocked in both, Escape/P/I/Tab are ignored, and successful bail/serve or dismissal restores world control with no new global hotkey.
- **Passive channels:** the `street` channel remains active via NPCs. `UNLOCK_CHANNEL` unlocks `internet` (`$80`; price `x0.9`, risk `x0.5`, success `+10%`), `home` (`$120`; price `x1.0`, risk `x0.5`, success `+5%`, `$10/day` upkeep, `+10` capacity), or `car` (`$200`; price `x1.1`, risk `x0.75`, success `+0%`, `$5/day` upkeep, `+20` capacity) with no RNG/time. `RUN_PASSIVE_SALE` (`20` min default `passiveSaleTimeCostMinutes`) resolves one seeded roll for a whole order using the no-NPC formula (no tag affinity/trust), applies proceeds, heat, XP/levels, and channel statistics; successful sales award flat XP and rejected orders award none. Daily upkeep is charged in content order on valid day-rollover commands while playing; unaffordable channels lock. Unlocked capacity bonuses expand the per-item restock cap (`30` base).
- **Progression and skills:** Successful sales award `20` XP by default (`xpPerSuccessfulSale`; flat per sale regardless of quantity, no extra RNG draw); rejected or invalid sales award none. At level `L`, advancing requires `xpPerLevel * L` XP (`100 * L` by default), carrying remainder across multiple level-ups and granting `+1` skill point per level. `LEARN_SKILL` (`{ skillId }`) is playing-only, requires a known skill below `maxRank` and at least one skill point, spends one point, raises rank by one, advances `15` minutes by default (`learnSkillTimeCostMinutes`, with day-rollover autosave), consumes no RNG, and emits `SkillLearned` + `ClockAdvanced`. Shipped skills are Smooth Talker (`maxRank 5`, `+3%` sale success per rank) and Cold Reader (`maxRank 3`, `+5%` per rank); learned ranks feed the existing sale success preview bonus.
- **Saves:** three manual slots (`slot-1`..`slot-3`) plus `autosave` under `localStorage` keys `candyland:save:<slotId>`. The current save schema is version `6` (content version `1.7.0`); schema `5` saves migrate through `migrateV5ToV6` (adds `trialUsed: false` to jailed states only, preserving progress/RNG/metadata), schema `4` saves migrate through v4→v5→v6 (exterior state preserved, no `interiorId` added, so legacy saves load outside), schema `3` saves migrate through content-aware `migrateV3ToV4` (legacy `arrested` states become booked `jailed` states with deterministic terms/confiscation/heat reset; `playing`/`policeEncounter` states are preserved with no `jail` field) then `4→5→6`, schema `2` saves migrate through v2→v3→v4→v5→v6, and schema `1` saves migrate through v1→v2→v3→v4→v5→v6, preserving progress, RNG, saveId, legacy contentVersion, envelope metadata, and target-slot override while leaving unknown runtime entries for validation rejection. `player.interiorId`, `jail`, `trial`, and progression fields (`level`, `xp`, `skillPoints`, `skills`) persist in state; loaded-state validation requires `jail` present iff `jailed` (with boolean `trialUsed`, integer `releaseDay >= clock.day`, nonnegative integer `bailAmount`), `trial` present iff `court` (round `1..rounds`, nonnegative integer persuasion, unique known used approaches matching `round - 1`, release day `>= 1`, nonnegative bail), and a known interior building matching the exterior district when `player.interiorId` is set; blocked interior positions reset to the building spawn on load. Saving is blocked in police encounters, jail, and court; autosave fires when any valid command (including travel, learning a skill, a passive order, a dismissed trial, or a jail release that advances `clock.day`) ends in `playing` and advances the day, using the post-upkeep state. Stored saves are untouched until a new save. The save/load screen supports Load/Delete/Export/Import per slot (autosave omits Save/Import), overwrite/delete confirmations, corrupt-slot badges, and `Export Current Session` even when storage is unavailable.
- **Audio:** Web Audio unlocks only on the first title-screen gesture, plays synthesized confirm/cancel/error tones, suspends when the tab is hidden, mutes from the pause menu, and degrades silently if Web Audio is missing.
- **QA seeds:** default content yields first-sale success for `?seed=candyland` and rejection for `?seed=lucky`; full AC1–AC26 steps are in [docs/qa/vertical-slice-checklist.md](docs/qa/vertical-slice-checklist.md). The sale screen defaults to owned candy matching the NPC's preferred tags (for example owned Salted Caramel for Jules) and offers `Change Candy` when multiple candies are owned. Passive channel previews use the same seeded RNG order (`candyland` first order succeeds at heat 0; `lucky` rejects). Proactive bribe rolls use the same seeded RNG order (`candyland` `0.1557` succeeds against `0.6`; `lucky` `0.9662` fails), and resting on a bench dispatches the existing `REST_OR_ADVANCE_TIME` (60 minutes, e.g. 08:00 → 09:00 with heat > 0 decays 1 heat via an hour-boundary action; no RNG).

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
| `npm run generate:maps` | Regenerate both Tiled `.tmj` maps and `src/content/district-maps.ts` from the deterministic layout generator |

Playwright browser tests require a Chromium browser binary (`npx playwright install chromium`); see [docs/qa/browser-automation.md](docs/qa/browser-automation.md) for setup, optional Firefox, and nested-subpath serving details.

Core boundary enforcement has three layers:

- `tsconfig.core.json` compiles `src/core/**/*` with `"lib": ["ES2023"]` and no DOM types.
- `eslint.config.js` restricts `phaser`, `@content/*`, `@game/*`, `@ui/*`, `@platform/*`, `window`, `document`, `localStorage`, `indexedDB`, `navigator`, `crypto`, `Date`, and `Math.random` in `src/core/**/*`; it also rejects dynamic `import()` and parent-relative `../` imports escaping the core, while allowing relative `./` sibling imports.
- `npm run check:boundaries` runs the core typecheck and lint, proves every fixture under `tests/fixtures/boundary-violations/` fails lint for the expected rule, checks that a clean sibling `./` import passes, and runs a negative DOM-free typecheck probe proving `window`/`document` are rejected.

`typescript` is the TypeScript 7.1 compiler used by `tsc`. The `typescript6` alias, `.npmrc`, and `scripts/eslint-ts6-compat.cjs` provide the classic TypeScript API still required by the typescript-eslint 8.x parser; keep them together when upgrading the toolchain.

The automated suite covers the simulation core (including deterministic travel, building enter/exit, XP/level progression, skill learning, passive channel unlocks/orders/upkeep/capacity, passive heat decay, proactive bribery, jail booking/confiscation/bail/serve-time, court/trial requests/argument rolls/verdicts, RNG isolation, and time/rollover), content and two-district/skill/channel/heat-justice/city-object/building-interior/court-trial contracts, expanded map dimensions/buildings/landmark tiles/connectivity and `.tmj`/dataset parity, city-object `object` marker validation/placement/adjacency and building `building` marker/interior-map validation plus world targets/prompts, schema v1→v2→v3→v4→v5→v6 migration/load/import/export with progression, legacy-arrested-to-jail conversion, and interior location/trial-flag persistence/sanitization, integration/replay flows, district/interior-world map URL/marker/collision helpers, `GameStore`/`InputMap`/input precedence and suppression, `AudioManager`, the localStorage/browser file/clock/ID adapters, UI selectors (including City Map, Skills, Channels, Justice, City Objects, and HUD building names) and dialogue/modal/toast controllers, the nine-button pause and screen layout contract, and Playwright browser E2E specs under `tests/e2e/` (including building enter/exit/load, City Object inspect/rest, Bribe/Jail AC22, and Court trial AC26 flows; live browser execution requires a Chromium binary). No new runtime dependencies or container changes were introduced for `add-court-trial` (or the prior expansions), so `Dockerfile` and `docker-compose.yml` remain unchanged.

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

Verification limits in the agent container: the `docker` CLI is unavailable, so Docker-level verification (`docker compose config`/image build) is a host-side step; `Dockerfile` and `docker-compose.yml` were reviewed statically and the Node assertion was tested locally. No browser binary is installed by default either, so live WebGL canvas rendering, building interior map visuals/transitions, visual widget/screen layout at 720p/1080p (including the nine-button pause, Bribe/Jail/Court, and City Object screens), DOM fallback display, nested-subpath serving, file-picker gestures, audio gesture/mute behavior, and browser console-error checks remain host/manual QA (see the QA checklist results log). `npm run test:e2e:list` lists the Playwright specs without a browser; live runs require `npx playwright install chromium` and `npm run test:e2e`. Automated checks cover the production build, unit/content/integration/UI/platform tests, typechecking, lint, boundaries, and OpenSpec validation; no automated nested-subpath browser check is claimed.

## OpenSpec workflow

Non-trivial changes follow the OpenSpec flow: proposal → design/specs/tasks → apply → validate → archive. Validate a change before implementing or archiving it:

```bash
npx openspec validate bootstrap-project --strict
npx openspec validate add-simulation-core --strict
npx openspec validate add-world-exploration --strict
npx openspec validate add-canvas-ui-and-saves --strict
npx openspec validate add-city-districts --strict
npx openspec validate add-browser-qa-automation --strict
npx openspec validate add-progression-and-skills --strict
npx openspec validate add-passive-sales-channels --strict
npx openspec validate add-heat-justice-mechanics --strict
npx openspec validate expand-city-maps --strict
npx openspec validate add-interactive-city-objects --strict
npx openspec validate add-enterable-buildings --strict
npx openspec validate add-court-trial --strict
```

Changes are implemented and archived in order; all thirteen changes are archived. Keep `docs/architecture.md`, `NOTES.md`, `AGENTS.md`, and OpenSpec artifacts coherent when implementation decisions change.
