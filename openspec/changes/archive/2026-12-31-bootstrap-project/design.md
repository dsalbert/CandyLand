# Design

## Context

CandyLand is a greenfield repository. The architecture critique (`ARCHITECTURE_CRITICE.md`) identified toolchain and boundary defects that must be settled before gameplay code exists: missing `base: './'`, a DOM-free core compile target, incomplete boundary lint rules, TypeScript 7.1 parser compatibility, and Phaser 4.3 WebGL requirements. This change delivers only the scaffold and verification harness; simulation rules and UI arrive in later changes.

## Goals / Non-Goals

**Goals:**

- Produce a deterministic, reproducible build/test/lint toolchain with Node `>=22.20.0`.
- Make the core boundary mechanically enforceable before `src/core` exists.
- Guarantee static subpath hosting with `base: './'` and relative assets.
- Establish a Phaser 4.3 WebGL bootstrap with an explicit fallback when WebGL is absent.
- Keep Docker/Compose consistent with the development workflow.

**Non-Goals:**

- No game state, rules, content, maps, UI, or save logic.
- No browser automation suite yet.
- No deployment pipeline or hosting provider configuration.

## Decisions

### 1. Pin a compatible toolchain

Use Node `>=22.20.0`, TypeScript `7.1.x`, Vite `8.4.x`, Vitest `5.1.x`, Phaser `4.3.x`, ESLint, and `typescript-eslint >= 8.78.0`. The `typescript-eslint` floor is required because earlier versions are incompatible with TypeScript 7.1's parser/ESTree API.

**Alternative considered:** Leave versions floating until gameplay starts. Rejected because a broken parser or Phaser 4 incompatibility would block every later change.

### 2. Enforce the core boundary at compile time, lint time, and with fixtures

- `tsconfig.core.json` compiles `src/core/**/*` with `"lib": ["ES2023"]` and no `"DOM"`.
- ESLint restricts `phaser`, `@content/*`, `@game/*`, `@ui/*`, and `@platform/*` imports, plus `window`, `document`, `localStorage`, `indexedDB`, `navigator`, `crypto`, `Date`, and `Math.random` in `src/core/**/*`.
- `scripts/check-boundaries` runs the core typecheck/lint and a self-test over deliberately violating fixture files under `tests/fixtures/boundary-violations/` (kept outside `tsconfig.core` include) to prove each rule fails. Clean `src/core` passes.

**Alternative considered:** A custom import scanner only. Rejected because TypeScript's DOM-free compile catches ambient browser globals that an import scanner misses.

### 3. Static subpath-safe Vite configuration and WebGL bootstrap

`vite.config.ts` sets `base: './'`. All runtime asset paths are relative (`assets/...`). The bootstrap checks WebGL support before creating the Phaser game and uses `Phaser.WEBGL` explicitly. If WebGL is unavailable (or Phaser fails to start), render an accessible DOM message instead of silently falling back to the deprecated Phaser 4 Canvas renderer. The MVP avoids WebGL-only mask/filter APIs.

**Alternative considered:** `Phaser.AUTO`. Rejected because Phaser 4 silently degrades to Canvas, which the project does not support or test.

### 4. Project scripts and Docker alignment

`dev` runs `vite --host 0.0.0.0`; `preview` runs `vite preview --host 0.0.0.0`; `build` runs `vite build`. Compose publishes `127.0.0.1:5173:5173` and `127.0.0.1:4173:4173` by default. The cache tmpfs mount becomes `rw,exec,nosuid` so tools that execute binaries from cache or download browser tooling are not blocked. `Dockerfile` documents the Node `>=22.20.0` floor and host-binding requirement.

**Alternative considered:** Keep `noexec` for cache isolation. Rejected because it can break executable cache tooling and browser downloads required by later QA.

## Risks / Trade-offs

- **TypeScript 7.1 / tooling compatibility** → Pin `typescript-eslint >= 8.78.0`, commit the lockfile, and run lint/typecheck in bootstrap verification.
- **Phaser 4.3 API changes** → Keep the bootstrap to a blank canvas; if Phaser 4 blocks the slice, fall back to Phaser 3 and update the architecture spec.
- **WebGL unavailable in some environments** → Explicit DOM message and documented browser requirement; manual QA covers the fallback.
- **Boundary fixture false confidence** → Fixtures cover each restricted import/global/property and are asserted to fail, not only that clean code passes.
- **Docker not available in the agent environment** → Validate compose syntax if Docker is present; otherwise document the unverified command and keep the configuration reviewable.

## Migration Plan

No persisted data or deployed service exists. Bootstrap creates the initial configuration; rollback is deleting the scaffold files before later changes start.

## Verification

- `npm install` succeeds and updates `package-lock.json`.
- `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, and `npm run build` pass.
- Boundary fixtures fail lint/check as designed.
- Serving `dist/` from a nested path (for example `/candyland/`) loads `index.html` and its assets with no 404s.
- `npx openspec validate bootstrap-project --strict` passes.
