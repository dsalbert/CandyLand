# Proposal

## Why

CandyLand has product notes, a revised architecture specification, and no application code yet. Before gameplay rules can be implemented, the repository needs a reproducible Vite + TypeScript + Phaser toolchain with strict core boundaries, subpath-safe static builds, and a verified WebGL bootstrap so later changes do not bake in structural defects.

This is the first of four sequential changes that replace the oversized `add-vertical-slice` plan after the architecture critique in `ARCHITECTURE_CRITICE.md`. It is pure tooling/scaffolding and declares `skip_specs: true` because it changes no user-observable game behavior.

## What Changes

- Add pinned development and runtime dependencies: Phaser 4.3 (WebGL), Vite 8.4, TypeScript 7.1.x, Vitest 5.1, ESLint, and `typescript-eslint >= 8.78.0`.
- Declare Node `>=22.20.0` in `package.json` and `.nvmrc`.
- Add `dev`, `build`, `preview`, `test`, `test:watch`, `typecheck`, `typecheck:core`, `lint`, and `check:boundaries` scripts. Dev/preview bind `0.0.0.0` for the Docker environment.
- Add the `src/core`, `src/content`, `src/game`, `src/ui`, `src/platform`, `public/assets`, and `tests` structure with path aliases.
- Enforce the core boundary with `tsconfig.core.json` (`ES2023`, no DOM), ESLint restricted imports/globals/properties, and a fixture-based boundary check that proves violations fail.
- Configure Vite with `base: './'`, relative asset URLs, and a blank Phaser `WEBGL` bootstrap that shows a readable DOM fallback message when WebGL is unavailable.
- Align `Dockerfile` and `docker-compose.yml`: executable cache mount, published Vite/preview ports, and documented `0.0.0.0` binding.
- Replace the placeholder README with setup, run, test, build, subpath-hosting, and OpenSpec instructions, and update `AGENTS.md`/`NOTES.md` links to the split change set.

## Capabilities

### New Capabilities

None. This change is pure project bootstrap/tooling (`skip_specs: true`).

### Modified Capabilities

None.

## Environment Impact

- `package.json` gains the Node engine floor plus build/test/lint dependencies and scripts; `package-lock.json` is updated.
- `Dockerfile` documents the Node floor and the `0.0.0.0` binding requirement.
- `docker-compose.yml` changes `/home/node/.cache` from `noexec` to `exec` so cached/downloaded tool binaries (for example Playwright browsers) can run, and documents the published Vite (`5173`) and preview (`4173`) ports.
- No new system packages or services are introduced beyond the existing Docker toolchain.

## Impact

- Creates the application scaffolding, TypeScript/ESLint/Vite/Vitest configuration, boundary fixtures, and npm lockfile.
- Updates `README.md`, `AGENTS.md`, `NOTES.md`, `Dockerfile`, and `docker-compose.yml`.
- Uses `docs/architecture.md` as the technical reference and `ARCHITECTURE_CRITICE.md` for resolved decisions.
