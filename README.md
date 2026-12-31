# CandyLand

CandyLand is a browser-playable, 16-bit-style city sales and risk RPG. You explore a small city district, sell candy, restock from a supplier, manage heat and police encounters, donate to charity, and save your progress.

The implementation is split into four sequential OpenSpec changes:

1. `bootstrap-project` — project tooling, boundaries, and static build setup
2. `add-simulation-core` — deterministic rules, content validation, and save contracts
3. `add-world-exploration` — Tiled district, movement, collision, camera, and interactions
4. `add-canvas-ui-and-saves` — canvas UI, dialogue choices, browser saves, audio, and QA

The bootstrap toolchain and deterministic simulation core are in place; world and UI changes build on them in order.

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
- [OpenSpec change plans](openspec/changes/)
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

`vite.config.ts` sets `base: './'` and runtime asset URLs are relative (`assets/...`, never leading-slash `/assets/...`). The production `dist/` bundle can therefore be served from a nested subpath such as `/candyland/` or on static hosts such as GitHub Pages and itch.io. `preview` also binds `0.0.0.0` (port `4173`).

## Scripts and verification

All project commands are defined in `package.json`:

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite dev server on `0.0.0.0` |
| `npm run build` | Produce the static production bundle in `dist/` |
| `npm run preview` | Serve the production build on `0.0.0.0` |
| `npm run test` | Run the Vitest suite once |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run typecheck` | Typecheck all app, test, and config files |
| `npm run typecheck:core` | Typecheck `src/core` without DOM library types |
| `npm run lint` | Run ESLint over the project |
| `npm run check:boundaries` | Verify core boundary rules and fixture failures |

Core boundary enforcement has three layers:

- `tsconfig.core.json` compiles `src/core/**/*` with `"lib": ["ES2023"]` and no DOM types.
- `eslint.config.js` restricts `phaser`, `@content/*`, `@game/*`, `@ui/*`, `@platform/*`, `window`, `document`, `localStorage`, `indexedDB`, `navigator`, `crypto`, `Date`, and `Math.random` in `src/core/**/*`; it also rejects dynamic `import()` and parent-relative `../` imports escaping the core, while allowing relative `./` sibling imports.
- `npm run check:boundaries` runs the core typecheck and lint, proves every fixture under `tests/fixtures/boundary-violations/` fails lint for the expected rule, checks that a clean sibling `./` import passes, and runs a negative DOM-free typecheck probe proving `window`/`document` are rejected.

`typescript` is the TypeScript 7.1 compiler used by `tsc`. The `typescript6` alias, `.npmrc`, and `scripts/eslint-ts6-compat.cjs` provide the classic TypeScript API still required by the typescript-eslint 8.x parser; keep them together when upgrading the toolchain.

## WebGL requirement

CandyLand uses Phaser 4.3 with `type: Phaser.WEBGL` and does not silently fall back to the deprecated Canvas renderer. `src/main.ts` checks WebGL availability before creating a blank Phaser game. If WebGL is unavailable or initialization fails, the page shows an accessible DOM alert explaining that WebGL is required instead of rendering a canvas.

## Docker development environment

`Dockerfile` and `docker-compose.yml` define the reproducible environment. Host operators with Docker can run:

```bash
docker compose up --build
```

Notes for container use:

- The container root filesystem is read-only; npm cache/logs write under `/home/node/.cache`, which is a `rw,exec,nosuid` tmpfs so cached tools and downloaded browser binaries can execute.
- Inside the container, `dev` and `preview` bind to `0.0.0.0`.
- Compose publishes `127.0.0.1:5173` and `127.0.0.1:4173` by default. Set `OPENCODE_DEV_BIND=0.0.0.0` to expose them on the host network.
- The Dockerfile asserts Node.js `>=22.20.0` at image build time.

Verification limits in the agent container: the `docker` CLI is unavailable, so Docker-level verification (`docker compose config`/image build) is a host-side step; `Dockerfile` and `docker-compose.yml` were reviewed statically and the Node assertion was tested locally. No browser binary is installed either, so live WebGL canvas rendering, DOM fallback display, nested-subpath serving, and browser console-error checks remain host/manual QA. Automated checks cover the production build, unit/content/integration tests, typechecking, lint, boundaries, and OpenSpec validation; no automated nested-subpath browser check is claimed.

## OpenSpec workflow

Non-trivial changes follow the OpenSpec flow: proposal → design/specs/tasks → apply → validate → archive. Validate a change before implementing or archiving it:

```bash
npx openspec validate bootstrap-project --strict
npx openspec validate add-simulation-core --strict
npx openspec validate add-world-exploration --strict
npx openspec validate add-canvas-ui-and-saves --strict
```

Changes are implemented and archived in order. Keep `docs/architecture.md`, `NOTES.md`, `AGENTS.md`, and OpenSpec artifacts coherent when implementation decisions change.
