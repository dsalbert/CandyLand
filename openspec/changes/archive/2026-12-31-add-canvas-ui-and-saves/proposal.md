# Proposal

## Why

The simulation rules and world exist, but CandyLand is not yet playable end to end. The vertical slice needs a bounded canvas UI, a dialogue path from an NPC to the street-sale screen, screens for sales/restock/charity/police/arrest/saves, browser persistence, gesture-unlocked audio, and QA coverage at the target resolution and input model.

This is the fourth and final sequential change replacing `add-vertical-slice`.

## What Changes

- Build the `640×360` canvas UI theme and reusable widgets (Panel, Label, Button, ProgressBar, QuantitySelector, Modal, ListView, Toast) with a preloaded bitmap font and modal stack.
- Implement input precedence (Escape closes top non-blocking modal before pause and never dismisses police encounter/arrest, `P`/`I`/`Tab` blocked in modals/dialogue/`policeEncounter`/title/`arrested`, edge-triggered confirm consumption with post-close suppression, `preventDefault` on game keys, held-key clearing on blur/visibility/file dialog, primary `I` inventory with `Tab` guarded).
- Build title screen (New Game with `?seed=`/dev seed input, Continue latest save, Load Game), HUD (money, heat value + text label, day/time, district, prompt), pause menu (Resume, Save Game, Load Game, Mute, Return to Title), and toasts.
- Build choice-driven dialogue with action hooks so `Sell candy` transitions directly from dialogue to the sale screen without restoring world movement; `Talk` and `Leave` paths; Cancel skips pending actions.
- Build inventory, supplier restock, street-sale (preview, zero-stock state, confirmation), charity, police encounter (bribe cost/eligibility + Accept Arrest), arrest recovery, and save/load screens.
- Implement the localStorage `SaveStorage` adapter and browser `Clock`/`IdGenerator`, synchronous hidden-input file picker for import (cleared value for repeat imports; focus restore), JSON export download, overwrite/delete confirmations, corrupt-slot badges, quota/unavailable errors with slot actions disabled and active-session export fallback, Continue with deterministic tie-break, autosave on any valid day-incrementing command, and playtime accumulation.
- Add a minimal audio manager that unlocks only after the title-screen user gesture, plays synthesized feedback tones, supports mute, suspends when hidden, and degrades silently when Web Audio is unavailable.
- Add a readable startup content-validation error screen and ensure WebGL fallback is accessible.
- Add `docs/qa/vertical-slice-checklist.md` mapping AC1–AC18 with QA seeds (`candyland` success, `lucky` rejection), execute manual browser verification, and update `README.md`, `NOTES.md`, `docs/architecture.md`, and `AGENTS.md`.

## Capabilities

### New Capabilities

- `game-shell`: Title/session flow, HUD status, pause/resume, modal input ownership, input precedence/focus safety, audio startup, arrest blocking, startup content-validation error display, and static/WebGL browser behavior.
- `npc-dialogue`: Dialogue start/navigation, choice nodes, action hooks (sale/supplier/close), cancel-skip behavior, and UI-local dialogue state.

### Modified Capabilities

- `inventory-management`: Adds inventory screen, close/resume behavior, and supplier restock screen UI requirements on top of the core capability from `add-simulation-core`.
- `candy-sales`: Adds street-sale screen opening, preview/zero-stock UI, and outcome feedback requirements on top of `add-simulation-core`.
- `risk-and-consequences`: Adds police encounter, charity, and arrest screen UI requirements on top of `add-simulation-core`.
- `save-management`: Adds save/load screen, continue/overwrite/delete UI, corrupt/quota error presentation, and file-picker/export UI requirements on top of `add-simulation-core`.

## Environment Impact

- Uses browser `localStorage`, file input/download, and Web Audio APIs already available in target browsers; no new system packages, services, ports, volumes, or native tools are introduced.
- Uses the bitmap font and static assets under `public/assets/`; no Dockerfile or docker-compose.yml changes are needed. If implementation adds a dependency affecting the container, update both files in the same change.

## Impact

- Creates canvas UI widgets/screens/selectors, dialogue controller, audio manager, browser storage/file/visibility adapters, QA checklist, and browser-facing wiring in `src/game`, `src/ui`, and `src/platform`.
- Completes the playable vertical slice across AC1–AC18 and prepares the changes for review/archive/implementation.
