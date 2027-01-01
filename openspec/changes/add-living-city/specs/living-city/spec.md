# Spec Delta

## Purpose

Define deterministic, presentation-only NPC schedules, walking routes, social encounters, moving interaction targets, and ambient lifecycle behavior so city districts feel inhabited without changing simulation state.

## ADDED Requirements

### Requirement: Define and validate ambient NPC schedules, routes, and social scenes

The content dataset SHALL bump to content version `1.9.0` and define district-scoped `npcRoutes`, per-NPC daily schedules, and pair-based `npcSocialScenes` for every shipped NPC. Validation MUST reject unknown or duplicate references, invalid minute windows, unreachable or solid waypoints/anchors, and overlapping participant scenes.

#### Scenario: Shipped ambient content validates

- **GIVEN** the shipped content dataset with its eight NPCs
- **WHEN** content validation runs
- **THEN** validation reports no issues at `contentVersion` `1.9.0`, every NPC has a sorted daily schedule starting at minute `0` with unique route references in its own district, each route has at least two distinct walkable reachable waypoints, and every social scene references two distinct same-district NPCs, a walkable reachable anchor, valid time window, nonempty exchanges, and no overlapping windows for any participant

#### Scenario: Reject invalid ambient content

- **GIVEN** a dataset with an unknown district/NPC/route, duplicate IDs, a schedule missing minute `0` or with duplicate/out-of-range start minutes, route waypoints or social anchors outside bounds/solid/unreachable, a self or cross-district social participant, overlapping social windows for one NPC, or empty exchange text
- **WHEN** content validation runs
- **THEN** validation fails with a readable issue naming the offending route, schedule, or social scene field

### Requirement: Run deterministic ambient movement without mutating simulation state

While `playing` in a district, NPC actors SHALL follow their schedule-selected route using deterministic, presentation-only positions and facing. Ambient motion MUST NOT change `GameState`, clock, events, seeded RNG, or save schema, and MUST pause while the world is blocked and reset/rebuild on travel, building transitions, session load/new game, and scene shutdown.

#### Scenario: Route motion is deterministic and RNG-free

- **GIVEN** a district, content-defined routes/schedules, the action clock, and a fixed elapsed ambient time
- **WHEN** the pure ambient helper computes NPC poses
- **THEN** the route with the latest schedule start minute at or before `clock.minutes` is selected, the same inputs always produce identical in-bounds walkable poses/facing, the route loops deterministically, and neither `GameState`, events, clock, nor seeded RNG is modified or consumed

#### Scenario: Ambient playback pauses and rebuilds safely

- **GIVEN** ambient NPCs are active in a district
- **WHEN** a dialogue/modal or pause/title/hidden-tab blocks the world, or the player travels, enters a building, loads/new-games, or shuts down the scene
- **THEN** ambient movement pauses while blocked and resumes afterward, outdoor actors are cleared on travel/interior transitions, only the active district's actors are rebuilt from current content/clock on return or load, and no ambient position is added to save state

### Requirement: Stage ambient NPC-to-NPC social scenes

During a configured social scene window, participating NPCs SHALL deterministically gather at its anchor, face each other, and display validated ambient text bubbles without opening a modal dialogue or changing state, clock, events, or RNG. Player interaction with either participant MUST still open that NPC's normal dialogue.

#### Scenario: Social scene gathers and displays an exchange

- **GIVEN** two NPC participants in the same district and a clock minute inside one configured social scene window
- **WHEN** the ambient presentation updates
- **THEN** both NPCs deterministically move/gather at the scene anchor, face each other, and cycle through the validated exchange lines without opening a modal or changing state/clock/events/RNG; when the clock advances outside the window they resume their schedule-selected routes

#### Scenario: Interact with a participant during a social scene

- **GIVEN** an active social scene and the player within interaction range of one participant
- **WHEN** the player activates that NPC
- **THEN** the normal NPC dialogue opens for that participant's ID, ambient motion pauses while the dialogue/modal is open, and it resumes after close or cancel with no state/time/RNG changes from ambience

### Requirement: Keep moving NPC interaction targets synchronized and safe

District world targets for ambient NPCs SHALL track their current rendered positions for nearest-target selection, prompts, and interaction activation. Ambient NPCs MUST NOT alter player collision, HUD transform synchronization, interior content, or add hotkeys/modals/precedence rules.

#### Scenario: Moving target prompt follows the NPC

- **GIVEN** an ambient NPC walking in a district and a player standing still
- **WHEN** the NPC's current position enters, remains in, or leaves the player's interaction radius
- **THEN** the proximity prompt appears, stays associated with that NPC, and hides at the correct current distance, and Interact activates that NPC's dialogue ID using the current position rather than the original marker coordinate

#### Scenario: Ambient actors stay presentation-only

- **GIVEN** ambient NPCs are moving in a district
- **WHEN** the player walks through their positions, moves or saves, enters an interior, or uses any existing menu/hotkey
- **THEN** ambient actors do not block player collision or refresh HUD selectors, interiors contain no exterior ambient actors, and no new hotkey, modal, command, or input precedence rule is introduced
