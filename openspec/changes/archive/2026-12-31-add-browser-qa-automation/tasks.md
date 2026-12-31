# Tasks

## 1. Tooling and container environment

- [x] 1.1 Add `@playwright/test` devDependency plus `test:e2e` and `test:e2e:list` npm scripts, run `npm install` to update `package-lock.json`, and verify `npx playwright --version` and `npm run test:e2e:list` resolve the runner/config.
- [x] 1.2 Update `Dockerfile` with the complete Debian bookworm Playwright Chromium + opt-in Firefox runtime libraries (GTK3, dbus-glib, gdk-pixbuf, Cairo/Pango helpers, harfbuzz, xcb-shm/X input/render, `libavcodec59`, `xvfb`, fonts/fontconfig) and `PLAYWRIGHT_BROWSERS_PATH=/home/node/.cache/ms-playwright`; verify static syntax/package list with Node config assertions and record Docker-level verification skipped because `docker` is unavailable.
- [x] 1.3 Update `docker-compose.yml` with `PLAYWRIGHT_BROWSERS_PATH` and a 2g `exec` `/home/node/.cache` tmpfs sized for browser binaries; verify static YAML/env expectations and keep ports/volumes unchanged, recording Docker CLI unavailability.

## 2. Read-only QA bridge and nested-subpath server

- [x] 2.1 Implement `src/game/qaBridge.ts` and install it from `src/main.ts` only when `?qa=1`, exposing read-only snapshot data (visible canvas text, active scenes, serialized state, recent events, audio status) with no state/RNG/storage mutation; verify typecheck/lint and a Playwright test that the bridge appears with `?qa=1` and is absent without it.
- [x] 2.2 Add `playwright.config.ts` and `tests/e2e/serve-dist.mjs` to build/preview `dist/` under `/candyland/` with correct MIME types and 404 outside the prefix; verify nested `index.html`, font, and both `.tmj` URLs return 200 and no asset 404s.
- [x] 2.3 Add Playwright helpers/fixtures for deterministic seeded new games, localStorage save fixture injection, canvas coordinates, keyboard driving, text/state polling, and console/pageerror/network-error collection; verify helper typecheck/lint via `npm run typecheck && npm run lint`.

## 3. Browser end-to-end coverage (AC1–AC19)

- [x] 3.1 Add gameplay E2E tests for title/new game/HUD/inventory, arrow movement, diagonal facing, WASD vertical facing, window-blur clearing with the key still held past the sync interval, and collision blocking; verify against the production build with `npx playwright test tests/e2e/gameplay.spec.ts` (or record skipped live run if browser unavailable).
- [x] 3.2 Add sale/dialogue E2E tests for Mara dialogue→sale, preview values, deterministic success with `?seed=candyland`, deterministic rejection with `?seed=lucky`, and zero-stock non-confirmable state (asserting disabled Sell/quantity controls via QA bridge); verify state/money/inventory/heat/time and no post-close re-interaction.
- [x] 3.3 Add supplier, charity, pause, City Map, and Uptown E2E tests for restock quantity/cost, donation totals and invalid amount, City Map layout/Escape/current-district behavior, travel cost/visited/toggle district, and Uptown NPC/supplier/charity interactions; verify both maps render with no missing assets.
- [x] 3.4 Add risk E2E tests for heat-threshold police encounter, deterministic successful bribe, failed bribe→arrest, Accept Arrest with unchanged money/RNG, insufficient-funds bribe disabled, Escape non-dismissal, and arrest recovery actions; verify deterministic seeds and resulting state.
- [x] 3.5 Add save/load E2E tests for pause save→reload→Continue/Load restore, export download envelope, file-chooser import into another slot (target slot wins/saveId preserved), malformed import rejection without overwrite, corrupt-slot isolation, and schema v1→v2 migration import/load from `tests/fixtures/saves/v1-downtown.json`; verify stored localStorage envelopes and loaded state.
- [x] 3.6 Add browser behavior E2E tests for base-path redirect preserving query parameters, audio not constructed before title gesture, unlock after gesture, pause mute toggle text/state, WebGL-unavailable accessible fallback DOM, clean console/pageerror/requestfailed/network on normal flows, and 1920×1080 layout smoke; verify with Playwright.

## 4. Documentation and final verification

- [x] 4.1 Write `docs/qa/browser-automation.md` covering setup/install (`npm install`, `npx playwright install chromium`/optional Firefox), run/list/debug commands, deterministic seeds (including police seeds), nested-subpath serving, browser/system requirements, container cache path, AC1–AC19 coverage map vs manual-only gaps, and known host/container limitations; add the `test:e2e`/`test:e2e:list` rows and guide link to `README.md`.
- [x] 4.2 Attempt `npx playwright install chromium` and run the E2E suite if a browser launches; otherwise record the exact failure and skipped live-browser verification accurately in the doc/handoff while keeping `npx playwright test --list` working.
- [x] 4.3 Run `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npx openspec validate add-browser-qa-automation --strict`, and `git diff --check`; verify all pass and no forbidden doc/asset/core files changed.
- [x] 4.4 Confirm `Dockerfile`/`docker-compose.yml` static checks and docs match the final scripts/deps; record Docker-level verification as skipped because the `docker` CLI is unavailable, and ensure no temporary test artifacts remain.

## Workflow follow-up

- Archive this change after orchestrator/user review and before any follow-up browser-tooling work.
- Host operators with Docker and/or a browser binary should run the documented Playwright suite (including optional Firefox) and Docker build/compose checks.
