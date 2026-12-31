# CandyLand

CandyLand is a browser-playable, 16-bit-style city sales and risk RPG. You explore a small city district, sell candy, restock from a supplier, manage heat and police encounters, donate to charity, and save your progress.

The implementation is split into four sequential OpenSpec changes:

1. `bootstrap-project` — project tooling, boundaries, and static build setup
2. `add-simulation-core` — deterministic rules, content validation, and save contracts
3. `add-world-exploration` — Tiled district, movement, collision, camera, and interactions
4. `add-canvas-ui-and-saves` — canvas UI, dialogue choices, browser saves, audio, and QA

All four changes are implemented: the deterministic simulation core, the Tiled world layer, the in-canvas UI and dialogue/screens, browser saves and file import/export, gesture-gated audio, and the startup content-validation error screen. The vertical slice is playable from the title screen through sales, restock, charity, police encounters, arrest recovery, and save/load. Host-side manual browser QA is still tracked in [docs/qa/vertical-slice-checklist.md](docs/qa/vertical-slice-checklist.md) (the agent container has no browser binary).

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
- **Controls:** `WASD` or arrow keys move; `E` / `Enter` / `Space` interact or confirm; `Escape` cancels the top modal or opens/closes pause; `I` or `Tab` opens inventory while playing; `P` toggles pause; mouse clicks/hover work on all buttons, lists, and quantity controls.
- **Stream:** talk to Mara to sell candy, visit the supplier to buy stock, visit the charity to donate, and resolve police encounters with a bribe or arrest. The HUD shows money, heat with numeric/label bands (`Low`/`Watch`/`High`/`Critical`/`Bust`), day/time, district, and the interaction prompt.
- **Saves:** three manual slots (`slot-1`..`slot-3`) plus `autosave` under `localStorage` keys `candyland:save:<slotId>`. Saving is blocked in police encounters/arrest; autosave fires when any valid command advances `clock.day` while playing. The save/load screen supports Load/Delete/Export/Import per slot (autosave omits Save/Import), overwrite/delete confirmations, corrupt-slot badges, and `Export Current Session` even when storage is unavailable.
- **Audio:** Web Audio unlocks only on the first title-screen gesture, plays synthesized confirm/cancel/error tones, suspends when the tab is hidden, mutes from the pause menu, and degrades silently if Web Audio is missing.
- **QA seeds:** default content yields first-sale success for `?seed=candyland` and rejection for `?seed=lucky`; full AC1–AC18 steps are in [docs/qa/vertical-slice-checklist.md](docs/qa/vertical-slice-checklist.md).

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

The automated suite covers the simulation core, content/map contracts, integration/replay flows, `GameStore`/`InputMap`/input precedence and suppression, `AudioManager`, the localStorage/browser file/clock/ID adapters, UI selectors and dialogue/modal/toast controllers, and the bitmap font/layout contract. No new runtime dependencies were added, so `Dockerfile` and `docker-compose.yml` remain unchanged for this change.

## WebGL requirement

CandyLand uses Phaser 4.3 with `type: Phaser.WEBGL` and does not silently fall back to the deprecated Canvas renderer. The canvas uses a `640×360` logical size (2× world camera) with `pixelArt` nearest filtering, integer-friendly scaling at `1280×720` (2×) and `1920×1080` (3×), and a preloaded `.fnt`/`.png` bitmap font under `public/assets/fonts/`. `src/main.ts` validates content first and shows an accessible DOM error screen listing content validation issues (no playable session starts); it also checks WebGL availability before creating the Phaser game and shows an explicit WebGL fallback message if the renderer is unavailable.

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

Verification limits in the agent container: the `docker` CLI is unavailable, so Docker-level verification (`docker compose config`/image build) is a host-side step; `Dockerfile` and `docker-compose.yml` were reviewed statically and the Node assertion was tested locally. No browser binary is installed either, so live WebGL canvas rendering, visual widget/screen layout at 720p/1080p, DOM fallback display, nested-subpath serving, file-picker gestures, audio gesture/mute behavior, and browser console-error checks remain host/manual QA (see the QA checklist results log). Automated checks cover the production build, unit/content/integration/UI/platform tests, typechecking, lint, boundaries, and OpenSpec validation; no automated nested-subpath browser check is claimed.

## OpenSpec workflow

Non-trivial changes follow the OpenSpec flow: proposal → design/specs/tasks → apply → validate → archive. Validate a change before implementing or archiving it:

```bash
npx openspec validate bootstrap-project --strict
npx openspec validate add-simulation-core --strict
npx openspec validate add-world-exploration --strict
npx openspec validate add-canvas-ui-and-saves --strict
```

Changes are implemented and archived in order. Keep `docs/architecture.md`, `NOTES.md`, `AGENTS.md`, and OpenSpec artifacts coherent when implementation decisions change.
