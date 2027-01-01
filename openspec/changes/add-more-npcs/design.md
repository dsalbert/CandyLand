# Design

## Context

See `proposal.md` for motivation. The current baseline is content `1.7.0` and save schema `6`, with two NPCs (`mara`, `jules`), one per district. `NpcDefinition` already supports unique IDs, names, generated placeholder sprite keys, dialogue-tree references, and preference fields (`candyTags`, `priceMultiplier`, `trustBonus`). `GameState.npcs` stores `relationship`/`interactions` per NPC, loaded-state validation requires a runtime entry for every content NPC and rejects unknown IDs, and the deterministic map generator appends typed markers to district maps. Existing dialogue actions already cover street sales (`OPEN_STREET_SALE` with an NPC ID and `street` channel) and no new core command or UI is needed for more NPCs.

## Goals / Non-Goals

**Goals:**
- Expand the shipped roster to eight distinct NPCs (four per district) with unique dialogue content, preferences, map markers, and per-NPC runtime/street-sale behavior.
- Preserve existing marker anchors/order/content IDs and save progress via schema `7` + content-aware `6→7` NPC runtime backfill.
- Reuse existing dialogue, sale, map, and UI systems without new dependencies or screens.

**Non-Goals:**
- NPC schedules, walking routes, or NPC-to-NPC ambient encounters (deferred to `add-living-city`).
- New dialogue actions, new UI screens, interior NPCs, map expansion, new candies/suppliers, or new NPC runtime fields beyond the existing `relationship`/`interactions`.
- Changing existing Mara/Jules preferences, dialogue behavior, or street-sale formulas.

## Decisions

### Roster and dialogue content (content `1.8.0`)

- Ship six new NPCs—Downtown: `rosie`, `benny`, `tavi`; Uptown: `celeste`, `oscar`, `priya`—for four per district and eight total. Each gets `spriteKey: npc-<id>`, a unique `dialogueTreeId: <id>-dialogue`, and a valid preference profile using existing candy tags:
  - `rosie`: `['fruity', 'sour']`, price `1.05`, trust `0.05`
  - `benny`: `['sweet']`, price `0.95`, trust `0`
  - `tavi`: `['sour']`, price `1.0`, trust `0.1`
  - `celeste`: `['rich', 'sweet']`, price `1.1`, trust `0.1`
  - `oscar`: `['sweet']`, price `1.0`, trust `0`
  - `priya`: `['rich']`, price `1.05`, trust `0.05`
- Each new dialogue tree uses the established valid node/choice/action contract: a greeting node with `Sell candy` (`OPEN_STREET_SALE` targeting that same NPC and `street`), `Talk` (unique flavor node), and `Leave` (`CLOSE`), plus a return/leave choice. No new dialogue action types are added.
- Content validation additionally requires each NPC to belong to exactly one district's `npcIds` and requires each district's `npc` markers to cover exactly its listed NPCs. Alternatives considered: adding a district field to `NpcDefinition` (rejected: duplicates existing district membership model); adding new dialogue actions (unnecessary for the roster expansion).

### Map placement and generator parity

- Extend `scripts/generate-district-maps.mjs` to append three new `npc` markers per district after the existing ten pedestrian/marker objects, preserving existing marker IDs/order/coordinates/content IDs. New markers use reachable walkable sidewalk/plaza tiles within the existing `44×26`/`52×30` maps; no dimension or spawn change.
- `district-world`/`WorldScene` already iterate all NPC markers, so the new entities and `E: Talk to <Name>` targets appear automatically. Tests verify `npc` marker uniqueness, district membership, walkable/connected positions, and `.tmj`/dataset parity through `npm run generate:maps`. The generator remains deterministic and comments/documentation identify marker anchors.

### Runtime, sale preferences, and save schema `7`

- Reuse `NpcRuntimeState`; initial state initializes all eight NPCs with `{ relationship: 0, interactions: 0 }`. Existing street-sale preview/success resolution already reads the selected `NpcDefinition` preferences and updates only the requested NPC runtime entry, so each new NPC automatically gets distinct price/success previews and relationship progress.
- Bump `CURRENT_SCHEMA_VERSION` to `7`, set `CONTENT_VERSION` to `1.8.0`, and add content-aware `migrateV6ToV7(envelope, { content })`. It clones the envelope/state/npcs map and adds `{ relationship: 0, interactions: 0 }` for every active-content NPC missing from `state.npcs` only when `state.npcs` is a record; existing entries, status, progress, RNG, `contentVersion`, envelope metadata, and unknown entries are preserved for validation rejection. Register it after `migrateV5ToV6` so `1→2→3→4→5→6→7` chains work; missing `npcs` container remains for loaded-state validation to reject.
- Alternatives considered: lazily defaulting missing NPC state during validation/selection (rejected: weakens loaded-state invariants and makes saves non-canonical); making new NPC runtime entries optional (rejected: all existing runtime maps are total over active content).

### UI/input and environment boundaries

- No new screens, modal kinds, commands, events, hotkeys, or precedence rules. New dialogue text renders through the existing bitmap-font dialogue panel; `OPEN_STREET_SALE` reuses `SaleScreen`/`SELL_CANDY`, and new NPC sprites use the existing keyed palette generation in `placeholder-textures.ts`.
- **Environment Impact:** No new npm/system packages, assets, services, ports, volumes, environment variables, or browser tooling. `Dockerfile` and `docker-compose.yml` require no changes; Docker-level verification remains skipped in the agent container (`docker` CLI unavailable) and is a host-side check. Live browser QA remains host-side when no Chromium binary is installed.
- **Core boundary:** Content schema/validation, migration, and initial/loaded-state logic stay in `src/core` with no Phaser/DOM/browser imports. Map generation remains a Node script writing generated modules; world/UI code consumes validated content. No new core determinism or RNG rules are introduced (dialogue/new NPC markers consume no RNG; sales still consume one valid draw).

## Risks / Trade-offs

- [New markers could overlap existing markers or sit on solid tiles] → Append only new marker IDs, choose open sidewalk/plaza tiles, and enforce unique/reachable/walkable validation plus generator parity tests.
- [Schema bump breaks hardcoded schema/content assertions and custom migration registries] → Add explicit `6→7` migration tests and update current schema/content assertions; retain all historical migration and legacy-arrested chain tests.
- [Dialogue trees could reference wrong/unknown NPCs or duplicate node IDs] → Extend content-validation tests for each new tree and require matching `OPEN_STREET_SALE` NPC/channel references.
- [New NPC sprites could be missing] → Reuse keyed placeholder palette generation for any `npc-*` sprite key and assert every shipped `spriteKey` is registered in BootScene/world tests.
- [Map fixture expectations depend on marker ordering] → Keep existing markers 1–10 untouched and append new NPC markers; update marker-count tests explicitly.

## Migration Plan

1. Add roster/dialogue content, validation, and extension rules, then update map generator and regenerate district maps/contracts.
2. Add schema `7`/`migrateV6ToV7`, migration registration, loaded-state expectations, and new-game/runtime tests.
3. Wire/verify world entities and street-sale interactions via existing paths; update docs/QA/AC27 and full verification before archive.
4. Rollback before release is a revert of content/maps/content version/schema. After release, schema `7` saves are not readable by a schema `6` build; stored saves remain untouched until a new save and can be exported beforehand.

## Open Questions

None.
