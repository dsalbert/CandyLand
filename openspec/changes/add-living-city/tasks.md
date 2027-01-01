# Tasks

## 1. Ambient content and validation

- [ ] 1.1 Add ambient content schemas/types for routes, per-NPC daily schedules, and pair social scenes; attach valid schedules and content-routed behavior to all eight shipped NPCs, add route/social definitions and registry accessors, and bump content version to `1.9.0`; update content docs in `README.md`/`NOTES.md`/`docs/architecture.md`. Verify `npm run typecheck`, `npm run typecheck:core`, and content tests asserting shipped ambient content validates at `1.9.0`.
- [ ] 1.2 Extend content/map validation for route/social IDs, district/NPC membership, walkable in-bounds waypoints/anchors, deterministic reachability between waypoints/anchors, unique/sorted schedules starting at minute 0, valid social windows, nonoverlapping participant scenes, and nonempty participant-authored exchanges; add valid and malformed tests for every rejected case. Verify targeted content tests and `npm run test`.
- [ ] 1.3 Validate that shipped ambient routes/social anchors remain valid on the current maps and document the constraint that later map expansion must preserve/update route anchors; add route-anchor checks to content tests and update `docs/qa/vertical-slice-checklist.md` ambient QA notes. Verify `npm run test` and `git diff --check`.

## 2. Pure deterministic ambient helpers

- [ ] 2.1 Implement pure framework-free helpers in `src/game/world/ambient-npc.ts` for schedule selection by `clock.minutes`, cached deterministic walkable route paths, deterministic per-NPC phase/pose/facing, and active social-scene selection/gather/exchange state with no `Math.random`, no DOM/Phaser imports, and no seeded RNG usage. Add unit tests covering fixed-input determinism, schedule boundaries, route loops, social windows/line cadence, path safety, and unchanged state/RNG. Verify targeted Vitest suite and `npm run typecheck`.
- [ ] 2.2 Implement/test ambient playback time accumulation and pause/reset semantics (blocked modal/pause/hidden/title, route/social transitions, scene rebuild) in pure helpers or a small controller; ensure no commands/events/GameState/clock/save fields are touched. Add unit tests for pause/resume, reset on rebuild, and deterministic re-initialization. Verify targeted tests and `npm run test`.

## 3. World scene integration and interactions

- [ ] 3.1 Integrate ambient actors into `WorldScene` using the pure helpers: render existing NPC sprites at computed poses/animations, display non-modal social exchange bubbles using existing bitmap-font/graphics primitives, pause ambient accumulation while world input is blocked/modal/paused/hidden, and clear/rebuild ambient actors on travel, building enter/exit, load/new game, title, and shutdown while leaving interior worlds actor-free. Add/update world tests and source/lifecycle assertions. Verify `npm run test`, `npm run typecheck`, and targeted game tests.
- [ ] 3.2 Synchronize moving NPC `InteractionTarget` coordinates with rendered positions for nearest-target selection, proximity prompts, and dialogue activation; ensure ambient actors do not affect player collision, HUD transform sync, or input precedence and add no hotkeys/modals. Add/update world/interaction/input tests for prompt enter/leave, targeting a moving NPC, dialogue pause/resume, and cleanup; extend Playwright coverage where feasible and verify with `npm run test:e2e:list` and `npm run test` (record live browser QA as host-side if unavailable).

## 4. Documentation and acceptance criteria

- [ ] 4.1 Update `README.md`, `NOTES.md`, `AGENTS.md`, `docs/architecture.md`, `docs/qa/vertical-slice-checklist.md`, and `docs/qa/browser-automation.md` with content `1.9.0`, ambient routes/schedules/social scenes, presentation-only determinism/pause/cleanup rules, schema `7` unchanged/no migration, and AC28. Verify static review plus `npm run build` and `npx openspec validate --specs --strict`.

## 5. Environment and final verification

- [ ] 5.1 Confirm no dependencies, assets, services, ports, volumes, environment variables, or container changes are required; statically review `package.json`/lockfile, `Dockerfile`, and `docker-compose.yml`, and record the skipped Docker-level verification (`docker` CLI unavailable) and host-side live/visual browser QA status. Verify `git diff --check` and the environment-impact note.
- [ ] 5.2 Run the full verification suite: `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, `npm run test:e2e:list`, `npx openspec validate add-living-city --strict`, `npx openspec validate --specs --strict`, and `git diff --check`. Verify every command passes; record skipped checks explicitly.

## Workflow follow-up

- After review and verification, sync the `living-city` and `save-management` spec deltas into main specs and archive this change with OpenSpec.
- Re-run `npx openspec validate --specs --strict` after archive.
