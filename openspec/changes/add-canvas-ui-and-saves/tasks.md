# Tasks

## 1. Canvas UI foundation, input, and audio

- [ ] 1.1 Add a bitmap font asset (`.fnt` + `.png`) under `public/assets/fonts/`, preload it in `PreloadScene`, configure the `640×360` logical canvas with `2×` world camera zoom, `pixelArt`/nearest filtering, and integer-friendly scaling; verify all screens fit at `1280×720` and `1920×1080` with no clipping and the font renders without web-font races.
- [ ] 1.2 Implement theme tokens and reusable `Panel`, `Label`, `Button`, `ProgressBar`, `QuantitySelector`, `Modal`, `ListView`, and `Toast` widgets plus the modal stack/focus restoration; verify each widget renders and responds to mouse/keyboard input in a temporary scene and modal blocks underlying input.
- [ ] 1.3 Implement `InputPrecedence` and `InputMap`: Escape closes top non-blocking modal before pause and never dismisses police encounter/arrest, Pause opens only with empty stack in `playing`, `P` toggles Pause only in that context, `I`/`Tab` toggles inventory only while `playing` with no blocking modal, `P` and `I`/`Tab` are ignored in modals/dialogue/`policeEncounter`/title/`arrested`, action keys are edge-triggered/consumed with `150 ms` or key-up post-close suppression, handled keys call `preventDefault`, and held keys clear on blur/visibility/file dialog; verify unit tests for precedence/suppression including `P`/`I`/`Tab` blocking and manual checks for Tab/arrow defaults and blur.
- [ ] 1.4 Implement `AudioManager` with gesture-only unlock on the title screen, synthesized confirm/cancel/error tones, session mute toggle, hidden-tab suspend, and silent degradation when Web Audio is unavailable; verify no audio context exists before gesture, audio unlocks after gesture, mute silences, and hidden tab suspends.

## 2. Shell, HUD, dialogue, and core screens

- [ ] 2.1 Implement `GameSession` for new game (with `?seed=` override and DEV-only seed input), load/save/delete/import/export delegation, active-session export, playtime accumulation while active/visible, and autosave to the `autosave` slot after any valid domain command increments `clock.day` while `playing`; verify seed changes state deterministically and autosave fires on day rollover from any valid command (including a non-rest action crossing midnight) and not during encounter/arrest.
- [ ] 2.2 Build the title screen with New Game, Continue, and Load Game, wiring Continue to the latest valid save with deterministic `savedAt` tie-break `slot-1` > `slot-2` > `slot-3` > `autosave` (or disabled/empty state) and Load Game to the save/load screen; verify New Game starts a session, Continue loads the latest valid save including tie-breaking, and no-save behavior is readable.
- [ ] 2.3 Build the HUD with money, heat value + text label band, 24-hour day/time, district name, and interaction prompt; verify updates after sale/restock/charity/bribe/time changes and that walking alone does not re-render HUD selectors.
- [ ] 2.4 Build the pause menu with Resume, Save Game (disabled outside `playing`), Load Game, Mute toggle, and Return to Title plus modal blocking; verify pause/resume, return-to-title, and save unavailability in encounter/arrest.
- [ ] 2.5 Build the dialogue screen/controller with speaker name, text, linear advance, choice selection, keyboard/mouse focus, and `OPEN_STREET_SALE`/`OPEN_SUPPLIER`/`CLOSE` actions; verify `Sell candy` transitions directly from dialogue to sale screen without world input becoming active, cancel skips actions, and loading/title clears active dialogue.
- [ ] 2.6 Build the toast/notification presenter for sale, rejection, restock, donation, bribe, save, and error events; verify messages appear without blocking the appropriate input context.

## 3. Inventory, sale, supplier, charity, police, arrest, and save/load screens

- [ ] 3.1 Build the inventory screen with owned item rows, quantities, empty state, and close action; verify it reflects completed changes and closes back to the previous context.
- [ ] 3.2 Build the supplier restock screen with candy/unit cost/owned/cap/quantity/total cost and confirm/cancel; verify valid purchases update money/stock/time, unaffordable/over-cap inputs show readable errors and change nothing, and cancel changes nothing.
- [ ] 3.3 Build the street-sale screen with candy details, stock-limited quantity selector, integer price/total/success/risk/heat previews, confirm/cancel, and zero-stock disabled state; verify confirm dispatches sale, cancel/zero-stock leaves state unchanged, and success/rejection feedback matches deterministic seeds.
- [ ] 3.4 Build the charity screen with amount entry/quick controls, minimum-donation and balance display, validation messages, confirm/cancel; verify valid donations update money/heat/reputation and invalid entries change nothing.
- [ ] 3.5 Build the police encounter screen (heat warning, bribe cost/eligibility, bribe action, accept-arrest action) and arrest screen (run summary, Load Game/New Game only); verify affordable/unaffordable/victory/failure/surrender paths dispatch the right commands, block world saves/actions, and arrest recovery works.
- [ ] 3.6 Implement `LocalStorageSaveStorage` (fixed keys, per-slot corrupt isolation, typed quota/unavailable errors) plus browser `Clock`/`IdGenerator`; verify with unit tests using mocked storage that corrupt slots list safely, quota failures preserve existing saves, and unavailable storage surfaces typed errors for slot operations while active-session export needs no storage.
- [ ] 3.7 Build the save/load screen with three manual slots + autosave, metadata summaries, Save/Load/Delete/Export/Import and active-session export, overwrite/delete confirmations, corrupt-slot badges, error display, Continue selection, with Save/Import disabled or hidden on the `autosave` row; verify every slot action and error state including the unavailable-storage warning with slot actions disabled and active-session export still available.
- [ ] 3.8 Implement browser file import/export: hidden file input clicked synchronously in the Import handler, input `value` cleared for repeat imports, focus restored on cancel/close, JSON download via object URL; slot-backed import/export require available storage while active-session export works without storage; verify same-file re-import, invalid file rejection without overwrite, export content matches the envelope, and the unavailable-storage degraded path.

## 4. QA, documentation, and release verification

- [ ] 4.1 Review and update `docs/qa/vertical-slice-checklist.md` so it maps AC1–AC18 to concrete manual browser steps and includes QA seeds `candyland` (first sale success) and `lucky` (first sale rejection), corrupt-slot, quota, subpath-hosting, WebGL-fallback, audio-gesture, and file-picker checks; verify every AC has a checklist row and the documented commands match the repository.
- [ ] 4.2 Execute the manual browser checklist in supported desktop browsers (Chromium and Firefox at minimum, Safari where available), recording any failures as follow-up tasks; verify movement, dialogue→sale, restock, charity, police/bribe/arrest, saves, subpath deployment, audio, and input safety.
- [ ] 4.3 Update `README.md`, `NOTES.md`, `docs/architecture.md`, and `AGENTS.md` to match implemented behavior and commands; verify documentation commands and references match the repository.
- [ ] 4.4 Run `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`, `npm run build`, and `npx openspec validate add-canvas-ui-and-saves --strict`; verify all succeed and record evidence.

## Workflow follow-up

- Archive all four changes in order after review and implementation: `bootstrap-project`, `add-simulation-core`, `add-world-exploration`, then `add-canvas-ui-and-saves`.
- Run `npx openspec validate --all --strict` after archiving and commit implementation, tests, lockfile, and documentation in reviewable commits.
