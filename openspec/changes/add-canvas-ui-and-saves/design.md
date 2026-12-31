# Design

## Context

See `proposal.md` — Why. This change implements the UI, dialogue, browser persistence, audio, and QA portions of `docs/architecture.md` §§9–14 on top of the simulation core and world layer. It resolves the UI-related critique findings (`HIGH-02`, `HIGH-05`, `MED-01`–`MED-04`, `CRIT-01`).

## Goals / Non-Goals

**Goals:**

- Make every MVP flow playable with keyboard and mouse at `1280×720` and `1920×1080`.
- Guarantee dialogue choices open sale/restock screens directly with no world-input flash.
- Persist/restore safely through `localStorage` with clear corrupt/quota behavior.
- Provide deterministic QA seed entry and a complete AC1–AC18 QA checklist.

**Non-Goals:**

- No React/Svelte DOM menu rewrite; only minimal DOM fallback for WebGL/content errors and the hidden file input required for import.
- No mobile touch controls, full screen-reader support, or final art/audio assets.
- No browser automation suite; manual browser verification plus Vitest/Node tests.

## Decisions

### 1. Dual-resolution canvas and bitmap font

Phaser canvas logical size is `640×360`; the world camera uses `2×` zoom, giving a `320×180` logical pixel-art world view. UI renders at `640×360` logical units. At `1280×720` scaling is exactly `2×`; at `1920×1080` exactly `3×`; other viewports use aspect-preserving fit with letterboxing. All screens are laid out to fit `640×360` without scrolling or clipping. Text uses a bitmap font (`.fnt` + `.png`) loaded in `PreloadScene`, avoiding web-font load races. `pixelArt: true`/nearest filtering is used, and Phaser 4 WebGL is required with the DOM fallback from `bootstrap-project`.

**Alternative considered:** Keep `426×240` and use a DOM overlay for menus. Rejected because `426×240` does not scale integrally to 720p/1080p and mixes two input systems; `640×360` with a `2×` world camera keeps a unified canvas UI while fitting dense save/sale screens.

### 2. Modal stack, input precedence, and suppression

`InputPrecedence` routes input to the top of the modal stack: `Escape` closes the top non-blocking modal/dialogue first, opens Pause only when the stack is empty, and closes Pause; `Enter`/`E`/`Space` activate the focused control in modals and world Interact only in the world. `P` and `I`/`Tab` are ignored inside modals, dialogue, `policeEncounter`, title, and `arrested`; `P` opens/closes Pause only with an empty modal stack in `playing`, and `I`/`Tab` toggles Inventory only while `playing` with no blocking modal. `Escape` never dismisses the police encounter or arrest screen. Keys are edge-triggered via `JustDown`; after closing a modal a `150 ms` or key-up suppression prevents the closing key from re-triggering world Interact. Handled keys call `preventDefault` (`Arrow*`, `Space`, `Tab`, etc.), and held keys clear on `blur`, hidden `visibilitychange`, and file-dialog open. `I` is the primary inventory key; `Tab` is also accepted only while prevented from browser focus traversal.

### 3. Dialogue choices and direct action transitions

Dialogue is UI-local (`DialogueController`), not `GameState`. Nodes support `nextNodeId`, `choices`, and `action` (`OPEN_STREET_SALE`, `OPEN_SUPPLIER`, `CLOSE`). Selecting `Sell candy` closes the dialogue and opens the sale screen in the same modal transition, replacing the top modal without popping back to world input. Cancel and `Leave` skip pending actions; the underlying `world input enabled` state is computed from the modal stack so there is no intermediate world-enabled frame.

### 4. Screens and save/browser adapters

- Title screen: New Game, Continue (latest valid `savedAt`, tie-broken `slot-1` > `slot-2` > `slot-3` > `autosave`), Load Game; `?seed=<value>` supplies the seed for New Game and a dev-only seed input appears under `import.meta.env.DEV`.
- HUD: money, heat numeric + label from `heatLabel` selector, day/time, district, prompt. Selector subscriptions avoid re-render on movement.
- Pause: Resume, Save Game (only `playing`), Load Game, Mute toggle, Return to Title.
- Inventory, Supplier, Sale, Charity, Police Encounter, Arrest, Save/Load screens use the shared widgets and state/selectors; no game rules in UI. On the save/load screen the `autosave` row exposes Load/Delete/Export only (Save and Import are disabled or hidden).
- `LocalStorageSaveStorage` implements `core/ports/SaveStorage` over four fixed keys, isolating corrupt entries per slot. `SaveManager` remains authoritative for validation/migration/target-slot override.
- Import uses a persistent hidden `<input type="file">` clicked synchronously in the Import handler; `value` is cleared after selection/cancel and focus is restored to the screen. Export uses an object URL + temporary anchor download.
- When storage is unavailable, the save/load screen shows a readable warning and disables slot-backed actions; a separate `Export current session` action serializes the active in-memory envelope without storage, while slot-backed import/export remain unavailable until storage returns.
- `GameSession` tracks visible active playtime, accumulates it into envelope `playtimeMs`, and writes `autosave` after any valid domain command increments `clock.day` while `playing` (not only `REST_OR_ADVANCE_TIME`).

### 5. Audio and QA seeds

`AudioManager` creates/resumes an audio context only during the trusted title-screen gesture, plays small synthesized tones for confirm/cancel/error, supports a session mute toggle in Pause, suspends on hidden visibility, and fails silently if Web Audio is unavailable. Documented QA seeds under default content: `candyland` (first sale roll `0.1557` → success) and `lucky` (first sale roll `0.9662` → rejection). The QA checklist maps AC1–AC18 to manual steps and includes corrupt-slot/quota checks.

## Acceptance criteria mapping

| AC | Capability/change |
|---|---|
| AC1 Start new game | `game-shell` (this change), `simulation-core` (core) |
| AC2 Move and collide | `world-exploration` |
| AC3 Discover interactions | `world-exploration` |
| AC4 Talk and choose dialogue option | `npc-dialogue`, `world-exploration`, `candy-sales` |
| AC5 Complete sale | `candy-sales` (core + this change) |
| AC6 Rejected sale | `candy-sales`, `risk-and-consequences` |
| AC7 Invalid/zero-stock sale | `candy-sales` |
| AC8 Police threshold | `risk-and-consequences` |
| AC9 Bribe success | `risk-and-consequences` |
| AC10 Failed bribe / accept arrest | `risk-and-consequences` |
| AC11 Charity | `risk-and-consequences` |
| AC12 Save/load | `save-management` |
| AC13 Export/import | `save-management` |
| AC14 Determinism | `simulation-core` |
| AC15 Core/UI boundary | `bootstrap-project` |
| AC16 Production build | `bootstrap-project`, `game-shell` |
| AC17 Buy candy stock | `inventory-management` |
| AC18 Invalid content fails fast | `simulation-core`, `game-shell` |

## Risks / Trade-offs

- **Canvas text density at 640×360** → Keep copy short, use bitmap font, verify all screens at 720p/1080p, and use list rows/compact metadata.
- **Keyboard focus and modal timing** → Central modal stack + 150 ms/key-up suppression; manual QA for close-then-interact.
- **localStorage limitations** → Typed errors, corrupt-slot isolation, active-session export fallback while slot import/export require storage, and documented behavior.
- **File picker gesture restrictions** → Synchronous hidden-input click in the Import handler; clear `value`; test repeat imports in Safari/Firefox.
- **Audio autoplay policies** → Unlock only on title gesture, degrade silently, suspend hidden.
- **Deterministic QA requires known seeds** → Document seeds and verify them via core tests before manual QA.

## Migration Plan

No deployed data. Browser storage uses namespaced keys (`candyland:save:<slotId>`); schema/migration behavior is owned by `SaveManager`. Rollback is redeploying the previous static build.

## Open Questions

- Final bitmap font and art/audio asset choices/licenses (placeholder bitmap font is required for this slice).
- Whether Continue should later merge cloud saves (out of scope).
