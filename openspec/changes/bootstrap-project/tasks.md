# Tasks

## 1. Toolchain, configuration, and environment

- [ ] 1.1 Add `phaser` 4.3.x, `vite` 8.4.x, `typescript` 7.1.x, `vitest` 5.1.x, ESLint, and `typescript-eslint >= 8.78.0` to `package.json`; add `"engines": { "node": ">=22.20.0" }` and `.nvmrc`; run `npm install` and verify the lockfile is updated and installed versions satisfy the ranges.
- [ ] 1.2 Update `Dockerfile` comments (including a failing Node `>= 22.20.0` version assertion) and `docker-compose.yml` (exec cache mount, published ports 5173/4173, `0.0.0.0` binding note); verify the assertion logic locally with Node and `docker compose config` when Docker is available, otherwise record that Docker verification was skipped and review the diff.
- [ ] 1.3 Add `dev` (`vite --host 0.0.0.0`), `build`, `preview` (`vite preview --host 0.0.0.0`), `test`, `test:watch`, `typecheck`, `typecheck:core`, `lint`, and `check:boundaries` scripts; verify each script is present in `package.json` and the non-interactive checks exit successfully once the scaffold exists.
- [ ] 1.4 Create `src/core`, `src/content`, `src/game`, `src/ui`, `src/platform`, `public/assets`, and `tests` directories with path aliases in `tsconfig.json`, `vite.config.ts`, and `vitest.config.ts`; verify TypeScript resolves every alias with a minimal import test.
- [ ] 1.5 Add `tsconfig.core.json` (`"lib": ["ES2023"]`, no DOM, includes `src/core/**/*`) and ESLint rules restricting `phaser`, `@content/*`, `@game/*`, `@ui/*`, `@platform/*`, `window`, `document`, `localStorage`, `indexedDB`, `navigator`, `crypto`, `Date`, and `Math.random` inside `src/core/**/*`; verify `npm run typecheck:core` and `npm run lint` pass on the empty scaffold.
- [ ] 1.6 Add `tests/fixtures/boundary-violations/` fixtures (one each for `phaser`, `@content/*`, `@platform/*`, `localStorage`, `Date`, and `Math.random`) and implement `check:boundaries` to prove violations fail and clean core files pass; verify the command exits non-zero on each fixture and zero on clean `src/core`.

## 2. Static build, WebGL bootstrap, and documentation

- [ ] 2.1 Configure `vite.config.ts` with `base: './'` and confirm no source uses leading-slash asset paths; verify the built `index.html` references relative assets.
- [ ] 2.2 Implement `src/main.ts` bootstrap that checks WebGL availability, creates a blank Phaser game with `type: Phaser.WEBGL`, and renders a readable accessible DOM fallback message when WebGL is unavailable or initialization fails; verify `npm run build` succeeds and the page renders a canvas in a WebGL browser.
- [ ] 2.3 Add a minimal starter test in `tests/core/` and verify `npm run test` and `npm run test:watch` run; verify `npm run test` exits successfully.
- [ ] 2.4 Replace `README.md` with setup, run, test, build, Node requirement, Docker/bind notes, subpath-hosting note, and OpenSpec workflow instructions; update `AGENTS.md` and `NOTES.md` links to the split changes; verify every documented command matches `package.json`.
- [ ] 2.5 Build and serve `dist/` under a nested subpath (for example `/candyland/`) with a static HTTP server; verify the page and every requested asset load with no 404s and no console errors.
- [ ] 2.6 Run `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, and `npx openspec validate bootstrap-project --strict`; verify all commands succeed.

## Workflow follow-up

- Archive this change after review so its tooling setup is established before `add-simulation-core` begins.
- Commit configuration, lockfile, documentation, and fixtures in reviewable commits.
