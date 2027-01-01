# Design

## Context

See `proposal.md` for motivation. After `add-more-npcs`, the content baseline is expected to be content `1.8.0`/schema `7` with eight NPCs distributed across `downtown`/`uptown`. Current district maps place NPCs as static `npc` markers; `buildDistrictWorld` turns them into static entities/targets, and `WorldScene` renders them at fixed coordinates. The simulation clock is action-based (`clock.day`/`clock.minutes`), `GameState` is deterministic and saved, and `src/core` must stay DOM/Phaser-free. The living-city feature is visual/ambient only: no gameplay state, economy, events, or RNG draws may change just because NPCs walk or chat.

## Goals / Non-Goals

**Goals:**
- Add validated ambient content (routes, schedules, social scenes) for all eight NPCs at content `1.9.0`.
- Render deterministic, frame-time-driven NPC walking and pair social exchanges in the active district only.
- Keep moving NPCs interactable through the existing dialogue/street-sale flow, with pause/cleanup behavior and no save-schema change.

**Non-Goals:**
- Real-time simulation, gameplay time advancement, pathfinding around the player, collision changes, NPC crowds/pathfinding for other systems, interior NPC ambience, new dialogue actions, new art/audio assets, or persistent NPC positions/schedules.
- Changing sale/dialogue/input precedence/UI screens or adding new hotkeys; future map expansion must preserve or update validated route anchors separately.

## Decisions

### Ambient content model and validation (content `1.9.0`)

- Add content types under `src/core/content/content-schemas.ts`:
  - `NpcRouteDefinition { id, districtId, waypoints: { x, y }[] }` (at least two distinct in-bounds walkable waypoints in the matching district; cyclic loop).
  - `NpcScheduleEntry { startMinute: number; routeId }` and `NpcAmbientDefinition { schedule: NpcScheduleEntry[] }` attached to every `NpcDefinition`; entries are sorted ascending, unique, start at `0`, and each `startMinute` is an integer in `0..1439`.
  - `NpcSocialSceneDefinition { id, districtId, participantIds: [NpcId, NpcId], startMinute, durationMinutes, anchor: { x, y }, exchanges: { speakerId: NpcId; text: string }[] }`; participants are two distinct NPCs belonging to that district, anchor is in-bounds/walkable/reachable, `startMinute`/`durationMinutes` keep the window inside a day, exchanges are nonempty and speakers are participants, and no NPC participates in overlapping scene windows.
- Extend content validation (using existing district map collision data) to verify route waypoints and social anchors are walkable and connected by deterministic walkable tile paths; reject unknown/duplicate IDs, foreign districts/NPCs, invalid schedule minute ordering/ranges, unreachable/solid points, overlapping scenes, and empty exchanges. Add registry accessors for routes/social scenes and schedule lookup helpers.
- `contentVersion` becomes `1.9.0`; schema remains `7` with no new fields or migration. Planned implementation assumes `add-more-npcs` has landed (eight NPCs/schema `7`); if reordered, content version/necessary migration are rebased in that implementation.

### Deterministic presentation model

- Add pure, framework-free helpers in `src/game/world/ambient-npc.ts` (no Phaser/DOM, no `Math.random`, no seeded RNG access):
  - `selectAmbientScheduleEntry(npc, clock.minutes)` picks the latest schedule entry with `startMinute <= minuteOfDay` (daily repeat).
  - `computeRoutePath(route, mapCollision)` deterministically derives a walkable tile-center polyline for consecutive waypoints using cached deterministic BFS/shortest path on the collision grid; validation rejects unreachable segments first.
  - `computeAmbientPose(npc, schedule/route, clock, elapsedAmbientMs)` returns position/facing/activity (`walking`, `social`, `idle`) with deterministic per-NPC phase offset derived from a pure string hash of the NPC ID (not gameplay RNG), so NPCs do not all move in lockstep and repeated inputs always match.
  - `selectActiveSocialScene(district, clock.minutes, npcId)` returns the active scene/participant/anchor/exchange state; when active, participants deterministically converge/gather at the anchor, face each other, and cycle exchanges on a fixed ambient cadence.
- Ambient state is transient scene data owned by `WorldScene`; no `GameState`, events, clock changes, RNG draws, or saved positions are added. Scene update accumulates ambient elapsed time only while the world is visibly active (`playing`, no blocking modal/pause, document visible); blocking freezes accumulation and continuing resumes from the same phase. Rebuild/new game/load/travel reinitialize deterministic pose from content/clock.
- Alternatives considered: mutating NPC positions into `GameState`/saving them (rejected: schema/validation churn and non-action-based real-time state); using seeded gameplay RNG for offsets/animations (rejected: would disturb deterministic command/RNG sequences); full dynamic pathfinding each frame (rejected: unnecessary for eight small routes; cache route paths and process only ambient actors).

### World rendering, interactions, and lifecycle

- Extend `WorldScene` ambient update to move NPC sprites with the computed poses and keep each NPC's `InteractionTarget` coordinates synchronized with rendered position; use a deterministic stable tie-break for nearest-target selection. Static supplier/charity/object/building targets remain unchanged.
- NPCs do not participate in player collision (no path blocking) and do not trigger HUD selector updates from ambient movement. Existing dialogue interaction opens by NPC ID; while any dialogue/modal/pause blocks world input (as owned by `ModalStack`/`WorldInputState`), ambient updates pause; after close/cancel/return they resume. Social exchanges render non-modal ambient text/bubbles using existing bitmap-font/graphics primitives and never open dialogue modals or emit domain events.
- `buildDistrictWorld`/`WorldScene` clear ambient actors/timers on travel, building entry/exit, session changes, title, disposal, and hidden tab; interior worlds load no exterior ambient actors. Existing HUD/dialogue/sale screens, global hotkeys, and input precedence remain unchanged. No new assets are required; NPC sprites use existing generated `npc-*` textures.
- **Environment Impact:** No new npm/system packages, services, ports, volumes, environment variables, assets, or test tooling; `Dockerfile`/`docker-compose.yml` require no changes. Container Docker-level verification is skipped locally (`docker` CLI unavailable) and is a host-side check; live browser/visual verification remains host-side if no Chromium binary is available.
- **Core boundary / determinism:** Content types/validation/registry remain under `src/core` with no Phaser/DOM imports. Pure ambient computation helpers contain no browser APIs or randomness; `WorldScene` is the only Phaser consumer. Ambient updates consume no seeded RNG, add no commands/events, leave `GameState`/clock/save bytes untouched, and preserve same seed+commands replay determinism.

## Risks / Trade-offs

- [Moving targets cause prompt flicker or interact with wrong NPC] → Update target coordinates every update, recompute nearest in-range target deterministically, add tests for enter/leave/interact at moving positions, and pause ambient updates while a modal is open.
- [Ambient motion crosses solid tiles or detaches from map expansion] → Validate route waypoints/anchors and deterministic paths against map collision; future map expansions must preserve route waypoints or update routes; include route walkability tests in `expand-city-interiors`.
- [Frame-time animation makes tests nondeterministic] → Keep all core pose/schedule/social calculations pure functions tested with fixed elapsed values; scene only samples them and ambient state is never saved/RNG-affecting.
- [Schedule window transitions cause abrupt jumps] → Select target route deterministically by clock and converge along a validated walkable path from the NPC's prior position on transitions; tests lock transition behavior.
- [Ambient social scenes conflict with dialogue/pause or block gameplay] → Social exchanges are non-modal visual-only, pause with world blocking, and participant interaction still opens normal dialogue; tests cover both.
- [Performance or input leak] → Only active-district NPCs (eight max) are updated with cached paths; ambience does not register new input handlers or hotkeys and is disposed/cleared on scene shutdown.

## Migration Plan

1. Add route/schedule/social content schemas, registry accessors, validation, and shipped content at `1.9.0` with tests/docs.
2. Add pure ambient state/path/pose helpers and unit tests for schedule selection, deterministic route loops, social windows, and no-RNG/state isolation.
3. Integrate ambient actors/update/target sync/pause/cleanup in `WorldScene` and world tests; verify dialogue/sale interaction while moving and interior/travel cleanup.
4. Update docs/QA/AC28 and full verification before archive. No save schema migration is introduced; existing schema `7` saves load unchanged, and new saves carry content version `1.9.0`. Rollback is a revert of content/world ambient code; no user save format incompatibility is created.

## Open Questions

None.
