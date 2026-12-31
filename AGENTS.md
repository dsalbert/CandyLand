# AGENTS.md

## Project context

CandyLand is a browser-playable, 16-bit-style city sales and risk RPG.

- Technical architecture: [`docs/architecture.md`](docs/architecture.md)
- Architecture critique and resolution map: [`ARCHITECTURE_CRITICE.md`](ARCHITECTURE_CRITICE.md)
- Product notes: [`NOTES.md`](NOTES.md)
- Active OpenSpec changes (implement in order):
  1. [`openspec/changes/bootstrap-project/`](openspec/changes/bootstrap-project/)
  2. [`openspec/changes/add-simulation-core/`](openspec/changes/add-simulation-core/)
  3. [`openspec/changes/add-world-exploration/`](openspec/changes/add-world-exploration/)
  4. [`openspec/changes/add-canvas-ui-and-saves/`](openspec/changes/add-canvas-ui-and-saves/)

## Environment and dependency policy

`Dockerfile` and `docker-compose.yml` define the reproducible development and runtime environment.

**Agent environment:** Agents operate *inside* the project container defined by `Dockerfile` and `docker-compose.yml`, not on the host. The `docker` CLI is not available in this environment, so commands such as `docker build`, `docker compose config`, and `docker compose up` cannot be run. Do not block on or repeatedly attempt Docker commands: update `Dockerfile`/`docker-compose.yml` when required, verify everything that can be checked locally (for example Node version-assertion expressions or static config review), and explicitly record that Docker-level verification was skipped because `docker` is unavailable. Host-side Docker commands are for human operators only.

Any change that adds, removes, upgrades, or configures the following MUST update `Dockerfile` and/or `docker-compose.yml` in the same change:

- System packages or native libraries
- Language runtimes or global tools
- npm packages that require system dependencies or browser tooling
- Services, ports, volumes, tmpfs mounts, or environment variables
- Test/browser automation dependencies
- Runtime requirements for the dev server or production preview

Project JavaScript/TypeScript libraries belong in `package.json` and `package-lock.json`. Do not rely on ad hoc tools installed only in the current shell; if a tool is required for the project, encode it in the Docker image or project dependencies.

The container root filesystem is read-only. npm cache and logs are redirected under `/home/node/.cache`, and the Vite/preview servers must bind to `0.0.0.0` inside the container. Compose publishes ports `5173` and `4173` to loopback on the host by default.

## Architecture invariants

- `src/core/` is framework-agnostic and deterministic: no Phaser, DOM/browser APIs, `@content/*`, `@game/*`, `@ui/*`, `@platform/*`, `window`, `document`, `localStorage`, `indexedDB`, `navigator`, `crypto`, `Date`, or `Math.random`. Ports live in `src/core/ports/`.
- Currency is integer whole dollars; heat and reputation are integer `0..100`; game time is action-based (`clock.day` / `clock.minutes`).
- `schemaVersion` exists only on `SaveEnvelope`, not `GameState`; `GameState` has no `eventLog`. Saves include `contentVersion`.
- RNG is seeded (`mulberry32` + deterministic hash) and only valid gameplay probability rolls consume draws.
- Vite uses `base: './'` and all asset URLs are relative.

## Workflow expectations

- For non-trivial features, follow the OpenSpec proposal → design/specs/tasks → apply → validate → archive workflow.
- Keep OpenSpec artifacts, `docs/architecture.md`, `NOTES.md`, `AGENTS.md`, and implementation decisions coherent.
- Run the narrowest relevant tests first, then `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, and `npx openspec validate <change-id> --strict` as appropriate.
- Do not commit `node_modules/`, `dist/`, coverage output, local caches, or environment files.
