# Proposal

## Why

CandyLand's vertical slice and two-district expansion are verified only by Node/unit tests and a manual checklist because the agent container had no browser automation. Regressions in the in-canvas Phaser UI, relative asset loading under a nested subpath, browser localStorage saves, file import/export gestures, audio unlock, and WebGL fallback can only be caught by driving the real production build in a browser.

## What Changes

- Add `@playwright/test` as a dev dependency, a `playwright.config.ts`, `test:e2e` / `test:e2e:list` scripts, and a static test server that serves the production `dist/` build under the nested `/candyland/` base path.
- Add a deterministic, read-only QA bridge enabled only when the page is opened with `?qa=1`; it exposes active scene UI text, game state, emitted events, and audio status without mutating gameplay, and changes no production behavior when the flag is absent.
- Add Playwright end-to-end specs under `tests/e2e/` covering AC1–AC19 browser flows and key browser risks: title/new game/HUD, movement/collision, NPC dialogue to sale, deterministic success with `?seed=candyland` and rejection with `?seed=lucky`, supplier restock, charity donation, police encounter bribe/arrest paths, pause/City Map travel between Downtown and Uptown, both `.tmj` assets loading with no 404s, save/load/export/import via `localStorage` and the file chooser (including schema v1→v2 migration), audio gesture unlock/mute, WebGL-unavailable fallback, and a clean console/network error gate.
- Add `docs/qa/browser-automation.md` describing setup, browser installation, commands, deterministic seeds, nested-subpath serving, container/host requirements, covered criteria, and known manual-only gaps.
- Update `Dockerfile` and `docker-compose.yml` with Playwright browser/system dependencies and the `/home/node/.cache/ms-playwright` browser cache path plus cache/tmpfs sizing.
- Keep the manual checklist and existing architecture/product docs unchanged (owned by a parallel documentation worker).

## Capabilities

### New Capabilities

- `browser-qa-automation`: deterministic Playwright browser automation of the production static build, including a read-only QA inspection bridge, nested-subpath asset loading, AC1–AC19 flow coverage, and reproducible container browser tooling.

### Modified Capabilities

None. Gameplay, save, input, audio, and rendering requirements are unchanged; this change adds browser-automation tooling and verification without altering production behavior.

## Environment Impact

- **npm/Node:** adds `@playwright/test` as a dev dependency; `package.json` and `package-lock.json` are updated. Scripts remain Node `>=22.20.0`.
- **System packages/browsers:** `Dockerfile` adds Debian bookworm runtime libraries required by Playwright Chromium/Firefox and Playwright CLI availability; browsers are installed into `/home/node/.cache/ms-playwright` via `PLAYWRIGHT_BROWSERS_PATH`.
- **Container config:** `docker-compose.yml` exports `PLAYWRIGHT_BROWSERS_PATH`, sizes the writable `exec` `/home/node/.cache` tmpfs for browser binaries, and keeps the read-only rootfs/no-new-privileges model. No new ports or services are added; the Playwright static server binds loopback inside the test process only.
- **Docker verification:** `docker` is unavailable in the agent container, so `Dockerfile`/`docker-compose.yml` are statically reviewed and checked with Node assertions; Docker-level builds/runs are recorded as skipped and remain a host/operator verification step.
- **Acceptance criteria coverage:** AC1–AC13 and AC16–AC19 get direct browser automation; AC14 and AC15 remain primarily automated Node checks with browser determinism/seed cross-checks (AC14) and unchanged boundary enforcement (AC15); AC18's invalid-content startup error remains covered by existing Vitest startup tests with the live failure injection documented as a manual dev-build check.
