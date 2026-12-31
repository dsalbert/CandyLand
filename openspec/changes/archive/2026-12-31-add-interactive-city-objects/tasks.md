# Tasks

## 1. Core/content city objects and markers

- [x] 1.1 Add `CityObjectId`/`CityObjectDefinition` types, `cityObjects` dataset entries (8 inspect/rest objects), `DistrictDefinition.cityObjectIds`, content version `1.5.0`, `ContentRegistry` accessors, and content validation (including duplicate membership/foreign refs/actions/fields).
- [x] 1.2 Extend map marker validation/extraction to accept `object` markers referencing district city objects; update `scripts/generate-district-maps.mjs` to emit object markers at visible benches/fountains/clocks and regenerate `public/assets/maps/*.tmj` + `src/content/district-maps.ts`.
- [x] 1.3 Extend `map-markers.ts`/`district-world.ts`/`InteractionController` target types for city objects (prompt from content, no new sprites); verify object markers/targets are present and adjacent walkable points are reachable.

## 2. UI interaction screen and wiring

- [x] 2.1 Add pure `src/ui/selectors/city-object-selectors.ts` (inspect/rest view, rest clock preview, canRest/unavailable/validation errors) and export from `src/ui/index.ts`; verify selector unit tests.
- [x] 2.2 Add `CityObjectScreen` (`cityObject` modal) with description, inspect Close-only, rest clock preview/Rest/Close, inline errors, Escape/cancel, and layout fit; wire `ModalStack`/`UIScene` object interaction routing and `REST_OR_ADVANCE_TIME` dispatch/close-on-success/toast/autosave sync with no new hotkey.
- [x] 2.3 Add world/UI tests (map markers, district targets, interaction activation, selector, screen wiring/source, layout frame, prevented shortcuts) and a Playwright spec/list entry for inspect/rest flows.

## 3. Docs and verification

- [x] 3.1 Update `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, `docs/qa/vertical-slice-checklist.md`, and `docs/qa/browser-automation.md` for content `1.5.0`, city object content/markers, inspect/rest UI, controls, AC24, and host QA notes.
- [x] 3.2 Confirm no dependency/container changes; update schema/content version assertions across tests/docs; record Docker and live browser QA skipped/pending where unavailable.
- [x] 3.3 Run `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npm run test:e2e:list`, `npx openspec validate add-interactive-city-objects --strict`, `npx openspec validate --specs --strict`, and `git diff --check`; verify all pass.

## Workflow follow-up

- [x] Review, sync `city-objects` specs into main specs, update docs status, and archive the change after verification.
