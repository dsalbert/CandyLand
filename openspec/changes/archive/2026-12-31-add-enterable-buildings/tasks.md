# Tasks

## 1. Content, maps, and validation

- [x] 1.1 Add `BuildingId`/`BuildingDefinition`, `buildings` dataset entries, `district.buildingIds`, `ContentRegistry` building accessors/walkability, content version `1.6.0`, and building/interior-map validation.
- [x] 1.2 Extend map marker/validation with `building` markers and interior-map contracts; update generator with four building markers and deterministic interior maps, regenerate `.tmj` files plus `district-maps.ts`/`building-maps.ts`.
- [x] 1.3 Extend world marker extraction/district targets for buildings; add `interior-world.ts` builder and interior map preload helper.

## 2. Core state, commands, events, and saves

- [x] 2.1 Add `PlayerState.interiorId`, `ENTER_BUILDING`/`EXIT_BUILDING` commands, `BuildingEntered`/`BuildingExited` events, deterministic building-system handlers, and travel clearing interior.
- [x] 2.2 Add loaded-state interior validation and position sanitization; bump save schema to `5` with `migrateV4ToV5` and register/chains through `1 -> 2 -> 3 -> 4 -> 5`.
- [x] 2.3 Add core/content/migration/replay tests for building commands, interior state validation/sanitization, travel clearing, and legacy save migration.

## 3. World, HUD, UI, and E2E

- [x] 3.1 Update `WorldScene`/`PreloadScene` to load interior maps, collision, exit targets, camera bounds, and location reloads; update HUD selector to show building name; add world/interaction tests.
- [x] 3.2 Wire `UIScene` building/exit interaction dispatch and event toasts/audio; add Playwright `buildings.spec.ts` list entry for enter/exit/save-load flows; verify UI/source/selector tests.
- [x] 3.3 Update tests/assertions for schema `5`/content `1.6.0` across core/integration/platform/E2E; verify full suite.

## 4. Docs, verification, and archive

- [x] 4.1 Update `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, `docs/qa/vertical-slice-checklist.md`, and `docs/qa/browser-automation.md` with content `1.6.0`, schema `5`, building/interior contracts, commands, controls, AC25, and host QA notes.
- [x] 4.2 Confirm no dependency/container changes; record Docker and live browser QA skipped/pending.
- [x] 4.3 Run `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npm run test:e2e:list`, `npx openspec validate add-enterable-buildings --strict`, `npx openspec validate --specs --strict`, and `git diff --check`.

## Workflow follow-up

- [x] Review, sync `building-interiors` specs into main specs, update docs status, and archive the change after verification.
