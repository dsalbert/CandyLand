# Design

## Context

See `proposal.md` — Why. CandyLand has unit/integration tests, a production Vite build with `base: './'`, an in-canvas Phaser 4 UI, localStorage saves under fixed keys, a hidden file input for import, an object-URL download for export, gesture-gated WebAudio, and a DOM WebGL fallback. The agent container previously had no browser binary, so all live-browser checks were skipped and recorded as host/manual QA. This change adds a reproducible Playwright harness that runs the real production build under a nested subpath and drives the canvas UI with keyboard and pointer input.

## Goals / Non-Goals

**Goals:**

- Run the built `dist/` bundle under `/candyland/` and prove relative asset/map loading, clean console/network behavior, and AC1–AC19 browser flows.
- Keep tests deterministic via `?seed=candyland` / `?seed=lucky`, seeded localStorage save envelopes, and screen/state inspection that does not depend on pixel screenshots.
- Make browser tooling reproducible in the container (npm devDependency, system libraries, `PLAYWRIGHT_BROWSERS_PATH`, cache tmpfs) and documented for host operators.
- Preserve production behavior: no gameplay, core, content, selector, or UI-screen changes.

**Non-Goals:**

- No CI workflows or `.github` files (deployment remains manual via `deploy.sh`/Cloudflare Worker).
- No visual regression/screenshot baselines, mobile/touch automation, or Safari/WebKit automation.
- No refactor of the Phaser UI to DOM/accessibility semantics; tests target the existing canvas UI.
- No new gameplay/debug commands or mutation endpoints in the production build.

## Decisions

### 1. Playwright test runner with a dedicated nested-subpath static server

Use `@playwright/test` as a devDependency with `playwright.config.ts` and scripts `test:e2e` (`playwright test`) and `test:e2e:list` (`playwright test --list`). The webServer command runs `npm run build && node tests/e2e/serve-dist.mjs`; the tiny Node static server maps `/candyland/...` to `dist/...` with correct MIME types, redirects `/candyland` to `/candyland/`, and returns 404 outside the prefix. This is more faithful to static subpath hosting than Vite preview at `/` and avoids adding a server dependency. Default port `4174` on `127.0.0.1` avoids conflicting with dev/preview ports `5173`/`4173`.

Chromium is the default project (configured with software-WebGL-friendly launch flags). Firefox is available as an opt-in project via `PLAYWRIGHT_FIREFOX=1` so default runs do not fail when only Chromium is installed. Host operators can install both browsers.

**Alternative considered:** Use `vite preview` and accept root serving. Rejected because AC16 and the map-loading risk explicitly require a nested deployment path. **Alternative considered:** Add a Node server dependency. Rejected because a ~100-line static server script is sufficient and dependency-free.

### 2. Read-only QA bridge gated by `?qa=1`

Because the UI renders entirely in canvas, there are no DOM roles/labels to assert against and screenshots are brittle. Add `src/game/qaBridge.ts` installed only when `src/main.ts` sees `?qa=1`. It exposes `window.__CANDYLAND_QA__` with a `snapshot()` method returning:

- visible canvas text strings collected from active Phaser scenes/containers (root labels and modal labels),
- visible interactive controls and their read-only enabled state (`{ id, enabled }`),
- active scene keys (`MainMenuScene`, `WorldScene`, `UIScene`, etc.),
- the serialized current `GameState` when a session exists,
- a bounded list of recent emitted `GameEvent`s subscribed read-only to `GameStore.onEvent`,
- audio status (`unlocked`, `muted`, `available`, `hasContext`).

The bridge never dispatches commands, mutates state, writes storage, advances frames, or changes input/rendering. Without `?qa=1` the global is not installed. `GameState`, `SaveEnvelope`, RNG, and save schema are unchanged.

**Alternative considered:** OCR/screenshot assertions. Rejected as brittle across fonts/browsers/GPU backends. **Alternative considered:** Add test-only mutation hooks/debug commands. Rejected because real player-path input plus deterministic localStorage fixtures covers the flows without production debug surfaces.

### 3. Deterministic fixtures built from the real initial state plus legacy v1 fixture

Tests use `?seed=candyland` and `?seed=lucky`, verified first-sale success/rejection seeds. For scenarios needing elevated heat/money (charity, police, collision positions, zero stock), tests start one deterministic new game, read the real initial `GameState` through the bridge, clone/mutate it, wrap it in a valid schema v2 `candyland-save` envelope, write it to `localStorage` under `candyland:save:<slot>`, reload, and load via the real title/load UI. The schema v1→v2 migration path imports `tests/fixtures/saves/v1-downtown.json` through the real file chooser. This avoids duplicating initial-state construction in test code and exercises real save validation/migration.

Find deterministic seeds for police bribe success/failure using the same mulberry32/FNV-1a RNG; record them in `docs/qa/browser-automation.md`.

### 4. Input driving and assertions

Drive the UI with keyboard controls (arrows, Enter/E/Space, Escape, P, I, WASD) plus canvas-coordinate clicks where pointer behavior is the subject (e.g., verifying mouse controls or file chooser gesture paths). Synchronize on bridge snapshots using Playwright polling (`expect.poll` / `expect(...).toPass()`), never fixed long sleeps. Assert semantic screen text, HUD values, visible control enabled state, game state, localStorage contents, downloaded JSON, and WebGL DOM fallback rather than pixel colors. Each test attaches console-error, page-error, requestfailed, and HTTP >= 400 response collectors and fails on unexpected entries. Tests use `1280×720` (and one `1920×1080` layout smoke check) and a fresh browser context per test so localStorage starts empty.

**Alternative considered:** Fixed timeouts around keyboard input. Rejected as flaky under software WebGL. Use state-based polling and short key taps/holds with condition waits.

### 5. Container environment changes

- `package.json`: add `@playwright/test` devDependency and `test:e2e` / `test:e2e:list` scripts; update `package-lock.json` via `npm install`.
- `Dockerfile`: install the complete Debian 12 runtime library sets for Playwright Chromium and opt-in Firefox (`libnss3`, `libnspr4`, `libatk1.0-0`, `libatk-bridge2.0-0`, `libatspi2.0-0`, `libcups2`, `libdrm2`, `libdbus-1-3`, `libdbus-glib-1-2`, `libgtk-3-0`, `libgdk-pixbuf-2.0-0`, `libcairo2`, `libcairo-gobject2`, `libpango-1.0-0`, `libpangocairo-1.0-0`, `libharfbuzz0b`, `libavcodec59`, `libxkbcommon0`, `libxcomposite1`, `libxcursor1`, `libxdamage1`, `libxfixes3`, `libxi6`, `libxrandr2`, `libxrender1`, `libxcb1`, `libxcb-shm0`, `libgbm1`, `libasound2`, `libx11-6`, `libx11-xcb1`, `libxshmfence1`, `libxtst6`, `libegl1`, `libgles2`, `fontconfig`, `fonts-liberation`, `fonts-dejavu-core`, `xvfb`), set `PLAYWRIGHT_BROWSERS_PATH=/home/node/.cache/ms-playwright` in the image environment, and document that browsers are installed at runtime into the cache because project npm dependencies come from the bind-mounted workspace.
- `docker-compose.yml`: set `PLAYWRIGHT_BROWSERS_PATH: /home/node/.cache/ms-playwright`, raise the `/home/node/.cache` exec tmpfs size to `2g` so Chromium (~730 MB unpacked) + optional Firefox fit, and keep the read-only rootfs, no-new-privileges, ports, and volumes otherwise unchanged. No new ports/services.
- Verification in the agent container: npm install and lockfile update, Node config assertions, static review of Docker files, `npx playwright test --list`. Attempt `npx playwright install chromium`; if the download or shared libraries are unavailable, record live browser execution as skipped and run all non-browser checks. Docker CLI is unavailable, so `docker build`/`docker compose config`/`up` are skipped and recorded.

### 6. Core boundary, determinism, UI, and save-schema impact

- **Core boundary:** No files under `src/core/**` or `src/content/**` change. The QA bridge lives in `src/game/` (allowed to touch Phaser/browser APIs) and imports only type-level Phaser and `GameStore`/`GameContext`; `src/core` remains DOM-free and deterministic.
- **State/save schema:** No schema or migration changes. Tests read/write existing `candyland:save:<slot>` keys and use existing v1 fixture migration behavior.
- **Determinism/RNG:** No gameplay RNG usage changes; the bridge only reads state/events. Deterministic seeds avoid timing-dependent race conditions except real-time movement, which is asserted through state polling.
- **UI/resolution/input:** No UI screen, selector, widget, or input-precedence changes. Tests exercise existing `640×360` logical canvas scaled at `1280×720`/`1920×1080`.

## Risks / Trade-offs

- **Canvas text inspection depends on Phaser display-list internals** → The bridge recursively reads public `text`/`list`/`visible` fields defensively with no gameplay hooks; fallback assertions also inspect DOM for WebGL fallback.
- **Real-time movement under headless software WebGL can be slow** → Use short key holds, `expect.poll` on state, generous timeouts, and save fixtures for precise collision/custom-state scenarios.
- **Playwright browser downloads may be blocked/too large in the agent container** → Attempt `npx playwright install chromium` into `/home/node/.cache/ms-playwright`; if unavailable, verify `playwright test --list` plus typecheck/lint/build and document skipped live run clearly.
- **Firefox/Chromium system library drift on Debian** → Pin bookworm package names matching the existing Debian 12 base image and include `fontconfig`/fonts/`xvfb`; host operators can also run `npx playwright install --with-deps chromium` on non-container hosts.
- **File download/chooser behavior in headless Chromium** → Use Playwright `download` and `filechooser` events; hidden input click stays synchronous in the trusted key handler (existing production contract).
- **QA bridge slightly expands production surface when `?qa=1` is present** → Gate strictly by query flag, keep it read-only, and add a test asserting the global is absent without the flag.

## Migration Plan

No runtime data or save migration. Add npm dependency and scripts, update lockfile, add Dockerfile/compose browser tooling/cache env. Rollback removes the devDependency/scripts, `playwright.config.ts`, `tests/e2e/**`, QA bridge, docs page, and Docker/Compose browser settings; production build output and saves are unaffected.

## Open Questions

None; any host-only gaps (e.g., unavailable browser binary/Docker CLI) are recorded in `docs/qa/browser-automation.md` and the implementation handoff rather than changing scope.
