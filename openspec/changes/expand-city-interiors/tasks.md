# Tasks

## 1. Building/shop/residence content and validation

- [ ] 1.1 Add `BuildingKind`/`requiredChannelId` fields and validation, classify existing buildings, add `downtown-corner-store`, `uptown-candy-atelier`, `downtown-rosewood-loft`, and `uptown-sugar-heights`, add `berry-bonbon`/`peppermint-bark` and four shop-counter suppliers in district `interactionIds`, extend registry accessors/content validation, and bump content version to `1.10.0`; update content/building/shop/housing docs in `README.md`/`NOTES.md`/`docs/architecture.md`. Verify `npm run typecheck`, `npm run typecheck:core`, and content tests asserting eight buildings (four shops/two venues/two residences), new candies/suppliers, and valid fields.
- [ ] 1.2 Extend interior map validation to allow only validated `supplier` markers in shop interiors (known district-owned unique supplier, in bounds/walkable/reachable), require at least one per shop, and require empty object layers for venues/residences; add valid/malformed tests for every rule including invalid `requiredChannelId`/kind combinations. Verify targeted content/map tests and `npm run test`.
- [ ] 1.3 Extend `scripts/generate-district-maps.mjs` to expand `downtown` to `56×34` (`896×544`) and `uptown` to `64×38` (`1024×608`) by appending regions without shifting prior cells, preserve all existing marker IDs/order/coordinates/content IDs and living-city route anchors, add new building markers and four new interior maps, update existing Sweet Spot/Confectionery interiors with walkable supplier markers/furniture, regenerate all `.tmj`/`district-maps.ts`/`building-maps.ts`, and add parity/connectivity/marker-preservation/route-anchor tests plus map QA notes. Verify `npm run generate:maps` is idempotent, `npm run test`, and `git diff --check`.

## 2. Core entry rules and world/UI integration

- [ ] 2.1 Add `requiredChannelId` gating to `ENTER_BUILDING` with readable `BUILDING_CHANNEL_LOCKED` rejection (mentions Home lease/Channels), preserving existing entry/exit/travel determinism and ensuring loaded interior states stay structurally valid even if the channel later locks; add core tests for locked/unlocked/exiting after lock/travel/invalid commands and update docs/architecture/QA notes. Verify `npm run test`, `npm run typecheck:core`, and targeted core tests.
- [ ] 2.2 Extend `InteriorWorld`/`buildInteriorWorld`/`WorldScene` to create/render validated interior supplier entities and restock targets with prompts, clean them up on exit/travel, and route activation through the existing supplier restock screen/`BUY_CANDY_STOCK`; keep venue/residence interiors exit-only and add world/integration tests for shop restock purchases/invalid attempts/cleanup and new candy trading. Verify targeted game/world/integration tests, `npm run test`, and `npm run typecheck`.
- [ ] 2.3 Update content/fixture/schema expectations for content `1.10.0`/schema `7` (no new migration), add integration/replay/save-load coverage for expanded maps, shop supplier stock, residence gating, save/load inside shop/residence, legacy chain/unknown interior rejection, and update save/QA documentation (`README.md`/`NOTES.md`/`AGENTS.md`/`docs/architecture.md`/`docs/qa/vertical-slice-checklist.md`). Verify `npm run test`, `npm run typecheck`, and `git diff --check`.

## 3. Browser coverage and acceptance criteria

- [ ] 3.1 Add/update Playwright coverage for entering a shop and restocking from its interior supplier, locked/unlocked residence entry using existing Channels/Home flow, and expanded map/building markers/interiors; update `docs/qa/browser-automation.md` coverage/AC29 list and verify `npm run test:e2e:list` (record live Chromium QA as host-side if unavailable).
- [ ] 3.2 Update `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, `docs/qa/vertical-slice-checklist.md`, and `docs/qa/browser-automation.md` with content `1.10.0`, expanded map dimensions, eight buildings/interiors, shop suppliers/new candies, residence Home lease gating, schema `7` unchanged/no migration, and AC29. Verify static review plus `npm run build` and `npx openspec validate --specs --strict`.

## 4. Environment and final verification

- [ ] 4.1 Confirm no dependencies, external assets, services, ports, volumes, environment variables, or container changes are required; statically review `package.json`/lockfile, `Dockerfile`, and `docker-compose.yml`, and record skipped Docker-level verification (`docker` CLI unavailable) and host-side live/visual browser QA status. Verify `git diff --check` and the environment-impact note.
- [ ] 4.2 Run the full verification suite: `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npm run test:e2e:list`, `npx openspec validate expand-city-interiors --strict`, `npx openspec validate --specs --strict`, and `git diff --check`. Verify every command passes; record skipped checks explicitly.

## Workflow follow-up

- After review and verification, sync the `city-shops`, `city-housing`, `building-interiors`, `city-maps`, and `save-management` spec deltas into main specs and archive this change with OpenSpec.
- Re-run `npx openspec validate --specs --strict` after archive.
