# Tasks

## 1. Map generator and expanded layouts

- [x] 1.1 Add deterministic `scripts/generate-district-maps.mjs` that builds both districts and writes `public/assets/maps/downtown.tmj`, `public/assets/maps/uptown.tmj`, and `src/content/district-maps.ts`; expose `generate:maps` in `package.json` and verify repeated runs are byte-identical.
- [x] 1.2 Build `downtown` at `44×26` (`704×416`) with sidewalk blocks, roads, buildings, central plaza/fountain/clock, park/pond, alley/industrial yards, civic forecourt, and props while keeping spawn/markers on walkable row 96.
- [x] 1.3 Build `uptown` at `52×30` (`832×480`) with marble/shop buildings, garden fountain plaza, candy promenade, pond park, civic/neon forecourt, service alley, and props while keeping spawn/markers on walkable row 112.
- [x] 1.4 Update `src/content/dataset.ts` to import/re-export generated map contracts and set district bounds to `704×416` and `832×480`; verify content validation passes.

## 2. Tests and collision/connectivity guarantees

- [x] 2.1 Update affected content/world tests for new dimensions/bounds/out-of-bounds coordinates while keeping intentional solid anchors and marker position expectations valid.
- [x] 2.2 Add map expansion tests: area multiples within 4–5×, ≥30 ground GIDs with building/road/landmark feature presence, solid tile counts/ratios, and flood-fill reachability of every walkable tile and marker from spawn.
- [x] 2.3 Run targeted tests for maps, content validation, district-world, travel, and save position handling; verify all pass.

## 3. Documentation and verification

- [x] 3.1 Update `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, and `docs/qa/vertical-slice-checklist.md` for the larger maps, buildings/landmarks, generator script, and AC23; verify docs match generated dimensions/spawns.
- [x] 3.2 Confirm no dependencies/services/container changes are needed and `Dockerfile`/`docker-compose.yml` remain unchanged/static; record Docker-level verification skipped (`docker` unavailable) and host visual map QA pending where no browser binary exists.
- [x] 3.3 Run `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npx openspec validate expand-city-maps --strict`, `npx openspec validate --specs --strict`, and `git diff --check`; verify all succeed.

## Workflow follow-up

- [x] Review, sync `city-maps` specs into main specs, update tasks/docs status, and archive the change after verification.
