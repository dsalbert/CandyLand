# Proposal

## Why

Each district currently has only one street seller (Mara in Downtown, Jules in Uptown), so the city feels sparsely populated and the existing NPC dialogue, preference, relationship, and street-sale systems are underused. Adding a larger, distinct NPC roster gives each district more personality and selling options while laying the content foundation for a living city.

## What Changes

- Expand shipped content to version `1.8.0` with six new NPCs (three per district, eight total): `rosie`, `benny`, and `tavi` in Downtown, plus `celeste`, `oscar`, and `priya` in Uptown.
- Give every new NPC a unique name, sprite key, preference profile, and valid dialogue tree that offers a street sale through the existing `OPEN_STREET_SALE` action and `street` channel.
- Add one `npc` marker per new NPC to the generated district maps at reachable, walkable positions while preserving existing spawn, NPC, supplier, charity, object, and building markers and their coordinates/order/content IDs.
- Reuse the existing dialogue, street-sale, relationship, interaction, and map-validation systems without adding commands, events, screens, hotkeys, or UI precedence rules.
- Bump save schema to `7` with a content-aware `migrateV6ToV7` migration that backfills runtime entries for newly added NPCs (`relationship: 0`, `interactions: 0`) while preserving existing NPC progress, RNG, progress, content version, and envelope metadata; chain legacy saves through `1→2→3→4→5→6→7`. New saves emit schema `7` / content `1.8.0`.
- Update tests, docs, QA/browser-automation coverage, and add acceptance criterion AC27.

## Capabilities

### New Capabilities

- `npc-roster`: Defines the expanded shipped NPC roster, dialogue/preference content, district map placement, and runtime behavior for each new street seller.

### Modified Capabilities

- `world-exploration`: The active district renders and exposes interaction prompts/targets for all configured district NPCs rather than a single NPC.
- `save-management`: Current save schema becomes `7` with a `6→7` content-aware NPC runtime backfill migration and content version `1.8.0`.

## Impact

- **Content/core:** `NpcDefinition`/dialogue content and validation, district `npcIds`, generated district maps/markers, content version `1.8.0`, save schema `7`, `migrateV6ToV7`, migration registry, and loaded-state/NPC runtime tests.
- **World/UI/tests:** map marker extraction and district-world entity/target lists for all new NPCs; no new screens or controls; content/core/map/integration/replay/selector/Playwright coverage updates.
- **Docs:** architecture, README, NOTES, AGENTS, QA checklist, browser automation, AC27.
- **Acceptance criteria:** introduces AC27 for the expanded NPC roster and schema `7` backfill.
- **Environment Impact:** No new npm packages, system libraries, services, ports, volumes, environment variables, or test tooling are introduced; `Dockerfile` and `docker-compose.yml` require no changes. Live browser QA and Docker-level verification remain host-side checks recorded as pending/skipped when unavailable in the agent container.
