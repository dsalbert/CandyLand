# CandyLand Browser Automation (Playwright)

This document describes the Playwright end-to-end suite for the CandyLand production build. The suite drives the real in-canvas Phaser UI in a browser, serves `dist/` under a nested `/candyland/` path, and verifies AC1–AC22 browser behavior plus the main browser risks (relative assets/`.tmj` loading, saves/file chooser/downloads, audio gesture unlock, and WebGL fallback). AC20 (Skills), AC21 (Channels/passive channels), and AC22 (heat decay/proactive Bribe/Jail/schema v4 justice flows) browser flows are covered by `skills.spec.ts`, `channels.spec.ts`, and `justice.spec.ts` (plus updated `risk.spec.ts` and `saves.spec.ts`); the remaining manual/host checks are summarized in the coverage map and `docs/qa/vertical-slice-checklist.md`.

## Setup and requirements

- Node.js `>=22.20.0`, npm (see `package.json` `engines`)
- Project dependencies: `npm install` (installs `@playwright/test` from `devDependencies`)
- A Playwright browser binary:
  - Chromium (default project): `npx playwright install chromium`
  - Optional Firefox project: `npx playwright install firefox`
  - On a bare Linux host without the system libraries, use `npx playwright install --with-deps chromium` (and `--with-deps firefox` if running the opt-in Firefox project; requires sudo/root).
- The project container (`Dockerfile`/`docker-compose.yml`) already installs the complete Debian 12 runtime library sets for Chromium and opt-in Firefox (including GTK3, `libdbus-glib-1-2`, `libgdk-pixbuf-2.0-0`, Cairo/Pango helpers, `libharfbuzz0b`, `libpangocairo-1.0-0`, `libxcb-shm0`, X input/render libs, `libavcodec59`, `fontconfig`/fonts, and `xvfb`), sets `PLAYWRIGHT_BROWSERS_PATH=/home/node/.cache/ms-playwright`, and sizes the writable `/home/node/.cache` `exec` tmpfs to `2g` for browser binaries. Because npm dependencies live on the bind-mounted `/workspace` and the root filesystem is read-only, browser binaries are installed at runtime into the cache after the container starts:

  ```bash
  npx playwright install chromium
  ```

- Browser binaries normally unpack to roughly 730 MB for Chromium and more if Firefox is also installed; keep that in mind for cache/tmpfs sizing.

## Commands

All Playwright commands run from the repository root:

| Command | Purpose |
| --- | --- |
| `npm run test:e2e:list` | Discover/list all Playwright tests without launching a browser |
| `npm run test:e2e` | Build `dist/`, start the nested-subpath static server, and run the Chromium suite |
| `npx playwright test tests/e2e/gameplay.spec.ts` | Run one spec file |
| `npx playwright test --headed` | Run with a visible browser window |
| `npx playwright test --ui` | Open the Playwright UI runner |
| `npx playwright test --debug` | Step through tests with the Playwright Inspector |
| `PLAYWRIGHT_FIREFOX=1 npx playwright test --project=firefox` | Run the opt-in Firefox project (after installing Firefox) |
| `PLAYWRIGHT_PORT=4180 npm run test:e2e` | Override the static server port (default `4174`) |

`playwright.config.ts` configures `webServer` as `npm run build && node tests/e2e/serve-dist.mjs`, so each run builds the production bundle and serves `dist/` at `http://127.0.0.1:4174/candyland/`. `npm run build` forces `NODE_ENV=production` so the dev-only title seed input is excluded from `dist/` even when the container's default environment is `development`. The title Load Game overlay disables the title screen's pointer hit-testing while open, preventing canvas clicks on overlay rows/buttons from activating title actions beneath it; E2E coverage exercises the legacy import/load flow with canvas mouse clicks from the title screen. The server only serves paths under `/candyland/` (404 otherwise), redirects `/candyland` to `/candyland/` while preserving the query string (e.g. `/candyland?seed=lucky&qa=1` → `/candyland/?seed=lucky&qa=1`), and sets correct MIME types (including `.tmj` JSON, `.fnt`, and fonts). Failure traces/screenshots are written to `test-results/` and are ignored by git and Docker.

## Read-only QA bridge (`?qa=1`)

Because the game renders entirely inside the Phaser canvas, the suite uses a small read-only inspection bridge installed by `src/main.ts` only when the URL includes `?qa=1` (for example `/candyland/?seed=candyland&qa=1`).

`window.__CANDYLAND_QA__.snapshot()` returns:

- `ready` and active `scenes` (`MainMenuScene`, `WorldScene`, `UIScene`, etc.)
- visible canvas `texts` / `uiText` collected from active scenes and open modals
- visible interactive `controls` as `{ id, enabled }` entries (for example `{ id: 'sale-confirm', enabled: false }`)
- serialized current `state` (or `null` on the title screen), a bounded list of recent emitted `events`, and `audio` status (`unlocked`, `muted`, `available`, `hasContext`)

The bridge never dispatches commands, mutates state/storage, advances time/RNG, or changes input/rendering. Without `?qa=1` the global is not installed; `browser-harness.spec.ts` verifies both its absence and that reading a snapshot leaves state/events/storage unchanged.

## Deterministic seeds and fixtures

The suite uses the project's documented `?seed=` mechanism and the seeded `mulberry32`/FNV-1a RNG:

| Seed | Relevant rolls | Use in E2E |
| --- | --- | --- |
| `candyland` | first roll `0.155682` | first sale succeeds (70% chance at heat 0), proactive bribe succeeds (`< 0.6`), travel/audio/save baselines |
| `lucky` | first roll `0.966211` | first sale is rejected; proactive bribe fails (`>= 0.6`) |
| `e2e-sale-success-bribe-success-5` | sale roll `0.305231`, bribe roll `0.231241` | heat-99 fixture: sale triggers encounter (`0.502` success chance at heat 99), encounter bribe succeeds (`< 0.5`) |
| `e2e-sale-success-bribe-fail-13` | sale roll `0.018219`, bribe roll `0.916118` | heat-99 fixture: sale triggers encounter, encounter bribe fails (`>= 0.5`) → jailed (confiscation + booking) |

For scenarios needing elevated heat/money, custom player positions, jailed state, unlocked channels, or zero stock, tests start a normal game with a seed, read the real initial `GameState` through the QA bridge, clone/mutate it, wrap it in a valid schema v4 `candyland-save` envelope (`contentVersion` `1.4.0` via imported constant), write it to `localStorage` under `candyland:save:<slot>`, reload the page, and load it through the real title/load UI. Jailed fixtures set `status: 'jailed'` and `jail: { releaseDay, bailAmount }`; home-channel upkeep fixtures also set `channels.home.unlocked = true` to verify day-rollover `SERVE_JAIL_TIME` upkeep/autosave. The schema v1 migration test uses the real legacy fixture `tests/fixtures/saves/v1-downtown.json` and imports it through the save/load screen's file chooser (migrations preserve legacy `contentVersion` while bumping `schemaVersion` to `4`, backfilling Uptown/Jules and locked passive channels, and preserving playing state without `jail`). `saves.spec.ts` also writes a raw schema v3 `contentVersion` `1.3.0` envelope with legacy `status: 'arrested'` and confirms load migrates it to `jailed` with release day next day, bail `$100`, floor-percent money/candy confiscation, heat reset `25`, preserved RNG, and raw stored data untouched until a new save.

## Coverage map (AC1–AC22)

Tests live under `tests/e2e/`: `browser-harness.spec.ts`, `gameplay.spec.ts`, `districts.spec.ts`, `risk.spec.ts`, `saves.spec.ts`, `skills.spec.ts`, `channels.spec.ts`, and `justice.spec.ts` (36 tests in Chromium by default). Pause-button E2E access uses the shared `getPauseMenuButtonRect` layout helper with the nine-button index map (resume 0, city-map 1, skills 2, channels 3, bribe 4, save 5, load 6, mute 7, title 8). Every test has an auto-error collector that fails on unexpected `console.error`, unhandled page errors, failed network requests (`requestfailed: url (errorText)`), or HTTP `>= 400` responses.

| AC | Browser coverage | Notes / remaining manual or unit-only checks |
| --- | --- | --- |
| AC1 | `gameplay.spec.ts` title/New Game/HUD/inventory/seed; `browser-harness.spec.ts` 1920×1080 HUD | Dev-only title seed input is asserted absent from the production build |
| AC2 | Arrow/right movement, diagonal facing, WASD `W`/`S` vertical facing, window `blur` clearing with the key still held past the 200 ms sync interval, collision tile fixture, inventory blocking; `gameplay.spec.ts` | Exact normalized cardinal/diagonal speed equality is covered by Vitest `player-controller` tests; Alt-Tab is simulated with a `blur` event |
| AC3 | Prompts verified for Mara, Downtown supplier/charity, Uptown supplier/Jules/charity | Prompt disappearance when leaving radius is covered by `InteractionController` unit tests |
| AC4 | NPC dialogue opens with text/choices, world movement blocked, Sell candy opens Street Sale directly, Escape close via screen paths | Dialogue Escape-cancel and post-close E-suppression are covered by Vitest input/dialogue tests |
| AC5 | Sale preview (`$7`, 70%, risk +2/+1) and deterministic success with `?seed=candyland`; money/inventory/heat/time/stats | Bulk quantity preview/outcome covered by unit/selector tests |
| AC6 | Deterministic rejection with `?seed=lucky`; no inventory/money change, heat +1, time +10 min, `SaleRejected` | Rejection-to-police-threshold path is covered by Vitest risk tests; E2E police trigger uses a successful sale |
| AC7 | Zero-stock sale screen is non-confirmable: asserts `sale-quantity`/`sale-confirm` controls disabled via QA bridge, `sale-cancel` enabled, and closing changes nothing | Invalid/zero/negative/non-integer quantity confirmation guards are covered by unit/selector tests |
| AC8 | Heat 99 + sale fixture reaches `policeEncounter` at heat 100 (`Bust`), `PoliceEncounterStarted`, Escape/P do not dismiss | Save-eligibility blocking is covered by core tests; pause/save is unreachable while the police modal is open |
| AC9 | Successful bribe: cost/affordability text, money 37→12, heat 100→40, time +5, `BribeAccepted`, modal closes | — |
| AC10 | Failed encounter bribe books `jailed` (release day `2`, bail `$100`, money `37→28`, candies `4→3→2` after sale/confiscation, heat `100→25`, time +5), events `BribeRejected`/`PlayerArrested`/`JailBooked`/booking events/`ClockAdvanced`, Jail screen shows Pay Bail (disabled with reason), Serve Time, Load Game, New Game; Escape/P/I/Tab blocked, Load Game recovery; insufficient funds disables Bribe, Accept Arrest books `jailed` (money `17→13`, candies `3→2`, heat `25`, clock/RNG unchanged), New Game recovery | Only `PAY_BAIL`/`SERVE_JAIL_TIME` valid while jailed and loaded-state jail invariants are covered by Vitest/integration tests |
| AC11 | Charity fixture ($100/heat 50): preview, donation $25 → money 75/heat 25/rep 5/time +5/`CharityDonated`; invalid `0` shows error and changes nothing | Split-donation comparison (8+8 vs 16) covered by core tests |
| AC12 | Pause Save → reload → Continue restores money/heat/clock/inventory/stats (`GameLoaded`) with schema `4`/content `1.4.0` envelope; v1 import+load via title-overlay mouse clicks (pointer isolation from title buttons) migrates through v1→v2→v3→v4; raw schema v3 legacy `arrested` save migrates to `jailed` with terms/confiscation/heat reset and stored raw data untouched until a new save; corrupt slot isolation | Uptown save/reload, autosave on day rollover, same-`savedAt` tie-break, out-of-bounds position fallback, malformed jail-state rejection, and save blocking in encounter/jail are covered by Vitest/integration tests (E2E covers Jail screen blocking and autosave on Serve Time rollover) |
| AC13 | Export slot download JSON + Export Current Session download; file-chooser import into slot-2 (target slot wins, saveId preserved); malformed import rejected without overwriting slot-3; overwrite/delete cancel + confirm; delete removes slot; v1 migration import; corrupt slot badge | Storage quota and unavailable-storage behavior are covered by platform/UI tests and remain a manual DevTools/private-mode check |
| AC14 | Browser `?seed=candyland` success and `?seed=lucky` rejection; deterministic fixture states/outcomes | Strict deep-equal replay and invalid-command RNG isolation are covered by Vitest integration tests |
| AC15 | No core/content changes; verified with `npm run check:boundaries`, `npm run typecheck:core`, lint, and tests | No browser-specific change |
| AC16 | Production build served under `/candyland/`; `/candyland?seed=lucky&qa=1` redirect preserves query; font, JS, both `downtown.tmj`/`uptown.tmj`, and all assets return 200 with relative `/candyland/assets/...` paths; no console/page/requestfailed/network errors; audio locked before title gesture, unlocked after gesture, pause mute toggles label/state; WebGL-disabled init script shows accessible DOM fallback with no canvas | Hidden-tab audio suspension is covered by `AudioManager` unit tests; visual pixel checks are not automated (no screenshot baselines) |
| AC17 | Downtown supplier UI (unit cost `$2`, owned/cap, total) and buying 5 (money 20, stock 15, time +5, `StockPurchased`) | Over-spend/stock-cap validation and cancel are covered by core/selector tests |
| AC18 | Shipped two-map startup/no startup error is exercised by every title load; invalid-content startup error screen remains covered by Vitest `startup-validation` tests | Live invalid-content injection requires modifying bundled content in a temporary build/dev branch and remains a manual dev-build check |
| AC19 | Pause/City Map: Downtown current/disabled, Uptown unvisited; Escape returns to Pause unchanged; travel to Uptown (+30 min, spawn/facing, visited, no RNG/money/heat/inventory change, modals close); travel back to Downtown; Uptown supplier buys Salted Caramel, Jules sale defaults to Salted Caramel ($11, 75%, risk +3/+2, success), Uptown charity opens; P/I/Tab ignored in City Map | Unknown-district/blocked travel state validation and travel autosave rollover are covered by core/integration tests |
| AC20 | `skills.spec.ts`: New Game → Pause → Skills shows `Level 1`, `XP 0/100`, `Skill Points 0`, 15 min learn cost, Smooth Talker (`Rank 0/5`, +0%/next +3%) and Cold Reader (`Rank 0/3`, +0%/next +5%) rows, `skills-learn` disabled with inline `No skill points available.` reason; P/I/Tab ignored; Escape closes only Skills back to Pause with unchanged state/clock/RNG. Skill-point fixture selects Smooth Talker → Learn: rank `1/5`, points `0`, clock +15, no RNG/state side effects, `SkillLearned`/`ClockAdvanced`, screen stays open refreshed with `+3%`/next `+6%` and blocked-row reason | Level-up trigger/multi-level-up, max-rank/unknown-skill/zero-point rejections, sale preview bonus, save/load persistence, and day-rollover autosave are covered by Vitest core/integration tests |
| AC21 | `channels.spec.ts`: New Game → Pause → Channels shows `Money: $30`, `30/item` cap, orders cost 20 min, Street `ACTIVE`, Internet/Home/Car `LOCKED` with `$80`/`$120`/`$200` requirements, Internet/Home/Car details (upkeep `$10`/`$5`, capacity `+10`/`+20`, multipliers), locked action disabled with inline `Requires $X (have $30).` reason, P/I/Tab ignored, Escape closes only Channels back to Pause unchanged. `$300` fixture unlocks Internet (`$80` → `$220`, `ChannelUnlocked`/`MoneyChanged`, no clock/RNG change, row `OWNED`, action `Run Order`, preview `$6`/75%/+2/+1) and runs a `candyland` one-candy order (money `$226`, stock 9, heat 2, clock +20, XP 20, `channels.internet.salesCompleted` 1, `PassiveSaleCompleted`, screen refreshed); `lucky` fixture rejected order keeps stock/money/XP, heat +1, clock +20, `PassiveSaleRejected`/toast feedback. Pause helper uses nine-button layout indices | Home/Car capacity unlocks, daily upkeep/lock ordering, day-rollover autosave, schema v2→v3→v4 migration, and out-of-stock/bulk-quantity validation are covered by Vitest core/integration/selector tests |
| AC22 | `justice.spec.ts`: New Game → Pause shows nine buttons including Bribe; Bribe screen shows `$30`/`60%`/`25`/`20`/`Back`, Offer Bribe disabled with reason at heat 0, P/I/Tab ignored, Escape closes only Bribe back to Pause unchanged. `candyland` fixture (heat 40/money 100) success: money 70/heat 15/clock +5/stats.bribesAttempted 1, `ProactiveBribeAccepted`/`MoneyChanged`/`HeatChanged`/`ClockAdvanced` order, screen stays open refreshed, Escape back to Pause. `lucky` fixture failure keeps money 100, heat 60, clock +5, `ProactiveBribeRejected`/`HeatChanged`/`ClockAdvanced`, no `MoneyChanged`, stays open; heat 90 failure clamps 100 and replaces modals with Police Encounter (`ClockAdvanced` before `PoliceEncounterStarted`, no `HeatDecayed`, Escape blocked). Jailed fixture money 150/bail 100: Pay Bail enabled, Escape/P/I/Tab blocked, Enter deducts `$100` (money 50), +10 min, clears jail, `BailPaid`/`MoneyChanged`/`ClockAdvanced`, no RNG/decay, screen closes; Serve Time with unlocked Home advances day 1→2 at 08:00, money `150→140` via `UpkeepCharged`/`MoneyChanged` after `JailTimeServed`/`ClockAdvanced`, no RNG/decay, clears jail, closes screen, writes schema `4`/content `1.4.0` autosave | Hour-boundary decay formula/order, clamp at zero, non-playing/invalid/frame-sync/jail-release decay guards, blocked jail commands, loaded-state jail invariants, and v3 playing/encounter preservation are covered by Vitest core/integration/selector/screen tests; live browser execution of this spec is pending where no Chromium binary is available |

## Known limitations and host verification

- **Docker-level verification skipped in the agent container:** the `docker` CLI is unavailable, so `Dockerfile`/`docker-compose.yml` were statically reviewed/asserted rather than built. Host operators should rebuild the image and run `npm run test:e2e` inside the container.
- **Agent-container browser run note:** Playwright Chromium was previously downloaded to the host-mounted browser cache; the original 24-test suite ran against the production build in earlier sessions, and the AC20/AC21 `skills.spec.ts`/`channels.spec.ts` specs (5 tests) were later executed live there as well. Because the current pre-change container image lacks the GUI/font libraries added to `Dockerfile`, those live runs used locally extracted Debian runtime libraries/fontconfig and a host-mounted `PLAYWRIGHT_BROWSERS_PATH`; a rebuilt container or host machine supplies these normally via the Dockerfile packages and `npx playwright install chromium`. In this pass no browser binary is installed in the agent container, so the updated 36-test suite (`add-heat-justice-mechanics` docs/E2E updates included) was verified with `npm run test:e2e:list` and `git diff --check`; the merged heat/justice implementation passed the full Vitest/typecheck/lint/boundary/build/OpenSpec checks, and live execution of `justice.spec.ts`/updated `risk.spec.ts`/`saves.spec.ts` remains a host-side run after installing a Chromium binary.
- **Firefox is opt-in** (`PLAYWRIGHT_FIREFOX=1`) so the default suite only requires Chromium; host QA can install/run Firefox as well.
- **No API/CI workflows are added:** deployment remains manual (`deploy.sh`/Cloudflare Worker). Playwright runs locally or inside the container.
- **Manual-only gaps:** quota/unavailable `localStorage` DevTools scenarios, visual layout/pixel-crispness comparison (including nine-button Pause, Bribe/Jail, Skills/Channels fit at 1280×720/1920×1080), hidden-tab audio suspension, invalid-content live failure injection, and Safari/WebKit are not automated here; AC22 remaining behavioral gaps (hour-boundary decay formula/ordering, blocked jail commands, loaded-state jail invariants, v3 playing/encounter migration) are covered by Vitest rather than browser E2E and remain on the host checklist; see `docs/qa/vertical-slice-checklist.md` for the full manual checklist.
