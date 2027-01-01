# Proposal

## Why

Even with a larger NPC roster, NPCs placed statically on map markers make the districts feel like frozen sets rather than a city. Adding deterministic ambient schedules, walking routes, and NPC-to-NPC social scenes makes the city feel alive while keeping the simulation action-based, seeded-RNG-free for ambience, and unaffected in saved state.

## What Changes

- Add content version `1.9.0` with validated ambient content: per-NPC daily schedules, cyclic walking route definitions, and pair-based social scene definitions for every shipped NPC in their home district. Planned after `add-more-npcs`; if implemented against a later content baseline, content version and routes are rebased onto that roster/map contract.
- Add deterministic presentation-only NPC ambience: NPCs follow walkable district routes selected by the action-clock minute, gather at validated social anchors during scheduled scene windows, face each other, and display non-modal ambient exchange bubbles/lines. Ambient playback pauses while the world is blocked/paused/hidden and is rebuilt or cleared on travel, building entry/exit, load/new game, title, and scene shutdown.
- Keep world interaction targets synchronized with moving NPC positions so proximity prompts, Interact, dialogue, and street sales continue to target the correct NPC. Ambient NPCs do not alter collision, `GameState`, clock, events, seeded RNG, or save data.
- Add no new commands, events, screens, modal kinds, global hotkeys, or precedence rules; interiors remain free of exterior ambient actors.
- Keep save schema at `7` with no new persistence or migration; new saves use content version `1.9.0`. Update docs, QA/browser automation, and add acceptance criterion AC28.

## Capabilities

### New Capabilities

- `living-city`: Deterministic, presentation-only NPC schedules, walking routes, social encounters, moving interaction targets, and ambient lifecycle/pause behavior.

### Modified Capabilities

- `save-management`: Content version becomes `1.9.0` while schema remains `7`; ambient positions/schedules are not persisted and no new migration is introduced.

## Impact

- **Content/core:** new ambient schedule/route/social-scene definition types and content validation against district bounds, collision walkability, reachability, time windows, participant uniqueness, and social lines; content version `1.9.0`; no `GameState` fields or migrations.
- **Game/world:** pure deterministic route/schedule/social-state helpers, `WorldScene` ambient actor updates/lifecycle, moving NPC interaction target coordinates, pause/blocked-state handling, and interior/travel cleanup; existing dialogue/street-sale/supplier/charity systems remain unchanged.
- **Tests/docs:** content/world helper/input/state-determinism tests, Playwright coverage where feasible, architecture/README/NOTES/AGENTS/QA/browser-automation updates, AC28.
- **Acceptance criteria:** introduces AC28 for living-city ambient NPC behavior.
- **Environment Impact:** No new npm packages, system libraries, assets, services, ports, volumes, environment variables, or test tooling are required; `Dockerfile` and `docker-compose.yml` require no changes. Live browser/visual QA and Docker-level verification remain host-side checks recorded as pending/skipped when unavailable in the agent container.
