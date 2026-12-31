# browser-qa-automation Specification

## Purpose

Define deterministic browser automation of CandyLand's production static build so every vertical-slice and two-district acceptance criterion and key browser risk can be verified reproducibly without altering gameplay.

## Requirements
### Requirement: Production-build browser harness

The project SHALL provide a Playwright test harness that builds and serves the production `dist/` bundle under a nested path such as `/candyland/`, loads assets through relative URLs, preserves query parameters on base-path redirects, and fails when a required asset/map returns HTTP 404, a request fails, or an unexpected console/page error occurs.

#### Scenario: Serve the production build under a nested subpath

- **GIVEN** the production build has been generated with `base: './'`
- **WHEN** the Playwright suite serves `dist/` at `/candyland/` and opens the game (including `/candyland?seed=lucky&qa=1`)
- **THEN** the base-path redirect preserves the query string and `index.html`, the bitmap font, both `assets/maps/downtown.tmj` and `assets/maps/uptown.tmj`, and the game scripts load with no 404 responses, failed requests, or module errors

#### Scenario: Fail on unexpected browser errors

- **GIVEN** a Playwright page with console and page-error listeners attached
- **WHEN** a test drives normal gameplay to completion
- **THEN** no unexpected console error, unhandled page error, or failed network request is recorded

### Requirement: Read-only QA inspection bridge

The production build SHALL expose a deterministic, read-only inspection bridge only when opened with the `?qa=1` query flag. The bridge SHALL report active UI text, visible control enabled states (`{id, enabled}`), current game state when a session is active, recent game events, audio status, and readiness without mutating state, entering commands, or changing gameplay, input, rendering, or save behavior when the flag is absent.

#### Scenario: Inspect UI and state without mutating gameplay

- **GIVEN** the page is opened with `?qa=1` and a seed parameter
- **WHEN** a test reads the bridge snapshot
- **THEN** it receives the visible canvas screen text, visible control enabled states, active scene names, serializable game state and events, and audio status while game time, RNG, and storage remain unchanged by the read

#### Scenario: Flag absent exposes no bridge

- **GIVEN** the page is opened without `?qa=1`
- **WHEN** the page finishes loading
- **THEN** no QA bridge global is present and gameplay behaves exactly as before

### Requirement: Browser coverage of core gameplay flows

The Playwright suite SHALL drive the real canvas UI with keyboard and canvas mouse coordinates to verify title/new game/HUD, movement and collision, NPC dialogue to sale, deterministic sale success with `?seed=candyland`, deterministic sale rejection with `?seed=lucky`, supplier restock, charity donation, pause and City Map travel between Downtown and Uptown, and Uptown interactions.

#### Scenario: Title to HUD and movement

- **GIVEN** the title screen is loaded at a `1280×720` viewport
- **WHEN** the test starts a new game and holds movement keys
- **THEN** the world appears with HUD values for money `30`, heat `0 Low`, clock `Day 1 08:00`, and district `Downtown`; the player moves on open ground, faces the expected direction, and is blocked by a collision tile

#### Scenario: Deterministic sale success and rejection

- **GIVEN** separate sessions opened with `?seed=candyland` and `?seed=lucky`
- **WHEN** each session walks to Mara, opens dialogue, selects Sell candy, and confirms one unit
- **THEN** the `candyland` sale succeeds with money `37`, inventory `9`, heat `2`, and clock `08:10`, while the `lucky` sale is rejected with money `30`, inventory `10`, heat `1`, and clock `08:10`

#### Scenario: Supplier, charity, and Uptown travel

- **GIVEN** a new session with a deterministic seeded save or normal start
- **WHEN** the test buys stock from the Downtown supplier, donates to charity, opens pause, opens City Map, travels to Uptown, and interacts with Jules and the Uptown supplier
- **THEN** each screen updates money, inventory, heat, reputation, clock, district, and visited state as specified, and both district maps render without missing assets

### Requirement: Browser coverage of risk, saves, and browser behaviors

The Playwright suite SHALL verify police threshold, bribe/jail resolution, and proactive bribery/jail release flows where deterministic, localStorage save/load/export/import including file-chooser selection and schema v1→v4 migration, audio gesture unlock and mute, and the WebGL-unavailable fallback.

#### Scenario: Police encounter and jail paths

- **GIVEN** a prepared deterministic save or seed that reaches heat `100`
- **WHEN** the test triggers the police encounter and chooses Bribe or Accept Arrest
- **THEN** the appropriate encounter or Jail screen appears, unavailable actions are blocked, and the resulting state matches the deterministic outcome (including jail booking/confiscation, bail/serve-time release, and Load Game/New Game recovery)

#### Scenario: Save, export, import, and migration

- **GIVEN** an active game and the save/load screen
- **WHEN** the test saves to a manual slot, reloads the page, loads the slot, exports a download, imports a JSON save through the hidden file input, and imports a schema version 1 fixture into a slot
- **THEN** state restores, the exported file contains a `candyland-save` envelope, imported data lands in the target slot with the target slot ID winning, the legacy v1 save migrates to schema 4 with Uptown unvisited and locked passive channels, and corrupt data is rejected without overwriting existing slots

#### Scenario: Audio unlock, mute, and WebGL fallback

- **GIVEN** a fresh page and a page where WebGL context creation is disabled
- **WHEN** the test observes audio before the first title gesture, then activates the title and toggles mute in pause; separately it loads the game without WebGL
- **THEN** no AudioContext is created before the title gesture, the audio unlocks after the gesture, mute toggles state, and the WebGL-disabled page shows the accessible DOM fallback message with no game canvas started

### Requirement: Reproducible browser tooling environment

Playwright browser binaries and their system libraries SHALL be part of the reproducible container environment: `Dockerfile` installs required Debian libraries and `docker-compose.yml` sets `PLAYWRIGHT_BROWSERS_PATH=/home/node/.cache/ms-playwright` with a writable `exec` cache mount; the documentation SHALL record setup, run commands, seeds, browser requirements, and any skipped local verification.

#### Scenario: Documented setup matches container configuration

- **WHEN** an operator reads `docs/qa/browser-automation.md` and inspects `Dockerfile`/`docker-compose.yml`
- **THEN** the documented install and `test:e2e` commands, browser cache path, and host-browser prerequisites match the container configuration and scripts, and any Docker verification skipped in the agent container is recorded explicitly

#### Scenario: Playwright tests are discoverable without a browser launch

- **WHEN** the agent container cannot launch a downloaded browser binary or has no network access
- **THEN** `npx playwright test --list` still enumerates the suite and the skipped live-browser verification is recorded accurately in the handoff/documentation
