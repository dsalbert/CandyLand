# Tasks

## 1. Content, dialogue, and map data

- [ ] 1.1 Add the six new NPC definitions (`rosie`, `benny`, `tavi`, `celeste`, `oscar`, `priya`), unique preferences/sprite keys, six valid dialogue trees using `OPEN_STREET_SALE` for their own NPC and `street`, district `npcIds`, and content version `1.8.0`; update content/roster documentation in `README.md`/`NOTES.md`/`docs/architecture.md`. Verify with `npm run typecheck`, `npm run typecheck:core`, and content tests asserting the shipped roster has eight NPCs/four per district with all references valid.
- [ ] 1.2 Extend content validation for exactly-one-district NPC membership, district `npcIds` uniqueness/known IDs, and readable invalid NPC/dialogue/preference issues; add valid and malformed content tests covering duplicate/empty fields, unknown/mismatched dialogue trees, invalid preferences, and missing/multiple district membership. Verify with targeted `npx vitest run tests/content/content-validation.test.ts` and `npm run test`.
- [ ] 1.3 Extend `scripts/generate-district-maps.mjs` to append three new walkable/reachable `npc` markers per district after existing markers while preserving prior marker IDs/order/coordinates/content IDs, regenerate all district `.tmj` and `src/content/district-maps.ts` outputs, and add/update map parity/connectivity/marker-count tests plus QA map checklist notes. Verify `npm run generate:maps` is idempotent, `npm run test`, and `git diff --check`.

## 2. Runtime, interactions, and save schema `7`

- [ ] 2.1 Verify existing `DistrictWorld`/`WorldScene` rendering and prompt targets include all new NPCs automatically, and add/adjust world/source tests asserting all eight NPC entities and talk prompts exist; update any marker-count/map expectations in existing tests and docs/QA checklists. Verify targeted world/content tests and `npm run typecheck`.
- [ ] 2.2 Add content-aware `migrateV6ToV7` backfilling missing active-content NPC runtime entries (`relationship: 0`, `interactions: 0`) while preserving existing entries/status/progress/RNG/contentVersion/envelope metadata and unknown entries; bump `CURRENT_SCHEMA_VERSION` to `7`, register the migration in the default registry, and update custom migration test registries and schema/content assertions. Verify with new/updated migration tests covering schema 6 playing/jailed/court saves, full `1→7` chains, unknown-entry rejection, and untouched stored data; run `npm run test` and `npm run typecheck:core`.
- [ ] 2.3 Add runtime/integration/replay tests for new game initialization of all eight NPCs, each new NPC dialogue opening and street sale using its own preferences, per-NPC `relationship`/`interactions` mutation, invalid-attempt isolation, and deterministic replay/save-load including schema `7` migration. Update save/load documentation in `docs/architecture.md`, `README.md`, `AGENTS.md`, and `NOTES.md`, and record schema `7`/content `1.8.0`/AC27 QA steps in `docs/qa/vertical-slice-checklist.md`. Verify `npm run test`, `npm run typecheck`, and `git diff --check`.

## 3. Browser coverage and documentation

- [ ] 3.1 Extend Playwright coverage (e.g. `tests/e2e/gameplay.spec.ts` or a focused NPC spec) for starting a conversation and completing/validating a street sale with at least one new NPC, update `docs/qa/browser-automation.md` coverage/seed/AC27 list, and verify discovery with `npm run test:e2e:list`; record live Chromium execution as host-side when unavailable.
- [ ] 3.2 Update `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, `docs/qa/vertical-slice-checklist.md`, and `docs/qa/browser-automation.md` with content `1.8.0`, the eight-NPC roster, marker invariants, schema `7`/`6→7` migration, and AC27. Verify static review plus `npm run build` and `npx openspec validate --specs --strict`.

## 4. Environment and final verification

- [ ] 4.1 Confirm no dependencies, assets, services, ports, volumes, environment variables, or container changes are required; statically review `package.json`/lockfile, `Dockerfile`, and `docker-compose.yml`, and record the skipped Docker-level verification (`docker` CLI unavailable) and live browser QA status. Verify `git diff --check` and a concise environment-impact note in the docs/change summary.
- [ ] 4.2 Run the full verification suite: `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npm run test:e2e:list`, `npx openspec validate add-more-npcs --strict`, `npx openspec validate --specs --strict`, and `git diff --check`. Verify every command passes; record any skipped host browser/Docker checks explicitly.

## Workflow follow-up

- After review and verification, sync the `npc-roster`, `world-exploration`, and `save-management` spec deltas into main specs and archive this change with OpenSpec.
- Re-run `npx openspec validate --specs --strict` after archive.
