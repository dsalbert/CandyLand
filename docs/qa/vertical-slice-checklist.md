# CandyLand Vertical Slice — Manual QA Checklist

- **Status:** Implementation complete (2026-12-31), including the `add-city-districts` second-district/City Map/schema v2 expansion. Automated checks pass in the agent container; **manual browser execution is pending/skipped in the agent container because no browser binary is installed** — run this checklist on a host desktop with Chromium/Firefox (and Safari where available). Docker-level checks are also skipped because the `docker` CLI is unavailable (static review only).
- **Scope:** Acceptance criteria AC1–AC19 from `docs/architecture.md` (AC19 covers district travel/City Map/content-expansion migration)
- **Target browsers:** Current desktop Chromium and Firefox (Safari where available), at `1280×720` and `1920×1080`
- **Commands:**
  - `npm run dev` (dev server binds `0.0.0.0`; open the printed URL)
  - `npm run build && npm run preview`
  - `npm run test`, `npm run typecheck`, `npm run typecheck:core`, `npm run lint`, `npm run check:boundaries`

## Deterministic QA seeds

Default content uses `baseSaleSuccess = 0.65`, matching tag affinity bonus `+0.05`, heat `0`, and success chance `0.70` for the first street sale. With the documented `mulberry32` + FNV-1a RNG:

| Seed | First RNG roll | Expected first sale | How to use |
|---|---|---|---|
| `candyland` | `0.1557` | Success (roll `< 0.70`) | Open `?seed=candyland` (or the DEV-only seed input) and select New Game |
| `lucky` | `0.9662` | Rejection (roll `>= 0.70`) | Open `?seed=lucky` (or the DEV-only seed input) and select New Game |

Additional defaults useful during QA: starting money `30`, starting candy `10`, Downtown district multipliers `1.0`/`1.0`/demand `0`, Downtown sale unit price `7`, one-candy success risk `2` heat, rejection risk `1` heat, supplier unit cost `2`, charity `$1` per heat / `$5` per reputation with minimum `$5`, bribe cost `25`, bribe success chance `0.50`, bribe heat reduction `60`, heat labels `Low` (0–24), `Watch` (25–49), `High` (50–74), `Critical` (75–99), `Bust` (100). Uptown (content version `1.1.0`) uses price/risk multipliers `1.25`/`1.2` and demand `+0.05`; Salted Caramel has base price `9`, risk `2`, tags `rich`/`sweet`; `uptown-supplier` sells it for `3`; Jules prefers `rich`/`sweet`; travel costs `30` minutes by default and consumes no RNG. Save schema is version `2`; valid version `1` saves migrate on load/import with Uptown unvisited and default Jules runtime state.

## Automated prerequisites

- [x] `npm run test` passes (includes core/content/integration/UI selectors, dialogue controller, modal stack, input precedence/suppression, audio manager, localStorage/file-adapter mocks, font/layout contract, deterministic travel, two-district map validation, City Map selectors, world map/marker/collision helpers, and schema v1→v2 migration/load/import tests).
- [x] `npm run typecheck` and `npm run typecheck:core` pass.
- [x] `npm run lint` and `npm run check:boundaries` pass (including boundary violation fixtures failing as expected).
- [x] `npm run build` passes and `dist/assets/maps/` contains both `downtown.tmj` and `uptown.tmj` with relative references.
- [x] `npx openspec validate add-city-districts --strict` passes (prior archived changes validated separately).
- [ ] Host/manual browser checks below (not executable inside the agent container; no browser binary). Docker-level checks skipped (`docker` CLI unavailable; `Dockerfile`/`docker-compose.yml` unchanged and statically reviewed).

## Acceptance criteria checklist

### AC1 — Start a new game

- [ ] Load the title screen; confirm New Game, Continue, and Load Game are visible.
- [ ] Select New Game with default seed; confirm the district renders, player is at spawn, and HUD shows money `30`, heat `0` with label `Low`, day/time `Day 1 08:00`, and district name. Open inventory (`I`/`Tab`) and confirm it shows `Sour Strawberry x10`.
- [ ] Reload with `?seed=lucky` and start New Game; confirm the session seed is `lucky` (DEV seed display or core test evidence).

### AC2 — Move and collide

- [ ] Move with WASD and arrow keys; confirm the player moves in the requested direction and cannot cross collision tiles/objects.
- [ ] Hold a diagonal (e.g., Up+Right); confirm diagonal speed matches cardinal speed and facing is `right` (horizontal priority).
- [ ] Hold a cardinal vertical direction; confirm facing is up/down.
- [ ] Hold a key and Alt-Tab/blur the window; confirm movement stops and no key sticks when focus returns.

### AC3 — Discover interactions

- [ ] Approach the NPC, supplier, and charity point; confirm each prompt appears inside its radius and disappears after leaving.

### AC4 — Talk to an NPC and choose an option

- [ ] Press Interact near the NPC; confirm dialogue opens with NPC name, text, and `Sell candy`, `Talk`, `Leave` choices, and world movement is blocked.
- [ ] Select `Sell candy`; confirm the sale screen opens directly with no visible frame where world movement is restored.
- [ ] Close the sale screen; confirm world control returns.
- [ ] Open dialogue again, advance/cancel with Escape; confirm dialogue closes, world control returns, and no sale screen opens.

### AC5 — Complete a candy sale

- [ ] With seed `candyland`, open the sale screen from dialogue; confirm preview shows unit price `7`, total `7` for quantity `1`, success chance ~`70%`, risk `2`, and integer money values.
- [ ] Confirm the sale; confirm inventory decreases by 1, money increases by 7, heat increases by 2, time advances by 10 minutes, and success feedback appears.
- [ ] Verify bulk quantity preview updates total/risk and uses one outcome for the whole quantity.

### AC6 — Handle a rejected sale

- [ ] With seed `lucky`, sell one candy; confirm candy is not removed, money does not increase, heat increases by 1, time advances 10 minutes, and rejection feedback appears.
- [ ] Confirm a rejection that pushes heat to 100 triggers the police encounter screen.

### AC7 — Prevent invalid sales and handle zero stock

- [ ] Attempt to sell more than owned or zero/negative/non-integer quantity; confirm confirmation is prevented/rejected, state and RNG are unchanged, and a readable error appears.
- [ ] Sell all candy, then open the sale screen; confirm out-of-stock message appears, confirmation is disabled, and closing leaves state unchanged.

### AC8 — Trigger the police threshold

- [ ] Raise heat to 100 via successful sale, rejected sale, or restock/sell sequence; confirm heat clamps to 100 (`Bust`), police modal appears, world movement is blocked, and saving is unavailable.
- [ ] Confirm `Escape` does not open pause while the police modal is open.

### AC9 — Resolve an encounter with a bribe

- [ ] With enough money and a successful bribe roll, choose Bribe; confirm money decreases by 25, heat decreases by 60 (strictly below 100), encounter closes, time advances, and world control returns.
- [ ] Confirm the screen shows bribe cost and affordability before confirming.

### AC10 — Fail a bribe or accept arrest

- [ ] With enough money and a failing bribe roll, choose Bribe; confirm money is unchanged, arrest screen appears, and world/sale/charity/dialogue actions are blocked.
- [ ] In another encounter, choose Accept Arrest; confirm money and RNG are unchanged and arrest screen appears.
- [ ] With less than 25 money, open the encounter; confirm Bribe is unavailable and Accept Arrest is still enabled.
- [ ] From the arrest screen, confirm Load Game and New Game recovery actions work.

### AC11 — Donate to charity

- [ ] With 100 money and heat 50 (use save/debug setup or play), donate 25; confirm money becomes 75, heat becomes 25, reputation increases by 5, time advances 5 minutes, and HUD updates.
- [ ] Attempt invalid donations (0, negative, decimal, below minimum 5, more than money); confirm readable errors and no state change.
- [ ] Compare donating 8 twice vs 16 once; confirm heat reduction is equal (16) and reputation is 2 for the split vs 3 for the single donation (document results).

### AC12 — Save and load

- [ ] Save progress while playing; refresh the page; load the slot; confirm money, heat, reputation, inventory, position/facing, district, clock, flags, stats, and status restore.
- [ ] Travel to `uptown`, save, refresh, and load; confirm the player restores in `uptown` at the saved position/facing with `districts.uptown.visited = true` and the clock restored.
- [ ] Confirm deterministic continuation: load a save and perform a known action; compare with uninterrupted run evidence from automated tests.
- [ ] Confirm saving is blocked in `policeEncounter` and `arrested`.
- [ ] Cross midnight via a valid non-rest action while `playing` (e.g., sale/restock/donation/successful bribe or travel) and confirm the `autosave` slot updates; confirm no autosave occurs in `policeEncounter` or `arrested`.
- [ ] Load/import a real schema version `1` save (content version `1.0.0`, only `downtown`/`mara` runtime entries); confirm it migrates to schema `2`, becomes `uptown` unvisited, adds default `jules` runtime state, preserves existing progress/RNG/saveId, and target-slot override still wins on import. Confirm corrupt/missing-runtime v2 saves and future versions are rejected without overwriting existing slots.
- [ ] If two valid slots share the same `savedAt` (set via DevTools), confirm Continue prefers `slot-1` > `slot-2` > `slot-3` > `autosave` (automated evidence acceptable).
- [ ] Hand-edit an exported save's player position out of bounds (or onto a solid tile), import it, and load; confirm fallback to district spawn with a notification.

### AC13 — Export and import a save

- [ ] Export an occupied slot; confirm a JSON download contains the `candyland-save` envelope.
- [ ] Import that file into a different manual slot; confirm the target slot receives it (target `slotId` wins) and `saveId` is preserved.
- [ ] Import malformed JSON, a missing-field file, and an unsupported version; confirm readable errors and existing slots unchanged.
- [ ] Import the same file twice into a slot (confirming overwrite the second time) and confirm the file picker processes the second selection.
- [ ] Confirm importing into `autosave` is rejected and the `autosave` row offers Load/Delete/Export but not Save or Import.
- [ ] Corrupt one stored slot via DevTools (`localStorage.setItem('candyland:save:slot-2', '{bad json')`); open the save/load screen and confirm slot 2 shows an error entry while other slots remain usable.
- [ ] Confirm overwrite and delete both require confirmation and canceling leaves data unchanged.
- [ ] Quota failure: occupy a slot, then in DevTools override `Storage.prototype.setItem` to throw `new DOMException('Quota exceeded', 'QuotaExceededError')` (or fill storage) and attempt to save/import; confirm a readable quota error appears, the existing slot is unchanged, and the UI remains usable.
- [ ] Simulate unavailable storage (block `localStorage` via DevTools/private mode); confirm a readable warning, disabled slot actions, and that Export Current Session still downloads the in-memory envelope (with a valid in-memory session active).

### AC14 — Deterministic simulation

- [ ] Automated evidence: same seed + command sequence produces strict deep-equal `GameState` and `GameEvent[]`.
- [ ] Browser: `?seed=candyland` first sale succeeds; `?seed=lucky` first sale is rejected; reload/repeat produces the same result for the same sequence.
- [ ] Confirm invalid commands do not advance RNG or time (automated test evidence).

### AC15 — Core/UI boundary

- [ ] Automated evidence: `tsconfig.core.json` compiles without DOM types; `check:boundaries` passes clean core and fails each fixture violation (Phaser, `@content`, `@platform`, `localStorage`, `Date`, `Math.random`).

### AC16 — Browser production build

- [ ] Serve `dist/` under a nested path (e.g., `/candyland/`) with a static server; confirm title, world, screens, and assets load with no 404s and saves work.
- [ ] Confirm no audio plays before the first title-screen gesture, then confirm audio unlocks and mute toggles in pause.
- [ ] Confirm hiding the tab suspends audio and clears held movement keys.
- [ ] Simulate/force WebGL unavailable (browser flag or block context creation); confirm a readable DOM fallback message appears and no broken canvas starts.

### AC17 — Buy candy stock

- [ ] Approach supplier and open restock screen; confirm unit cost `2`, owned/cap display, quantity selector, and total cost.
- [ ] Buy 5 candies with 30 money; confirm money becomes 20, stock increases by 5, time advances 5 minutes, and HUD updates.
- [ ] Attempt a purchase costing more than money, above `supplier.maxStock` (30), or above total stock cap; confirm readable validation and no changes.
- [ ] Cancel restock; confirm no changes.

### AC18 — Invalid content fails fast

- [ ] Introduce a temporary invalid content reference/bad map marker in a test branch/build; start the game; confirm a readable startup error screen lists the issues and no playable session starts. Revert after verification.
- [ ] Confirm the shipped `downtown.tmj` and `uptown.tmj` both validate at startup (no startup error screen) and that invalid `uptown.tmj` layers/tileset metadata/markers fail with readable `maps.uptown` issues (automated evidence acceptable).

### AC19 — City Map travel and second district

- [ ] Start a new game in Downtown; open Pause (`Esc`/`P`) and choose `City Map`; confirm `Downtown` is marked current/disabled and `Uptown` is visible with visited state and `30 min` travel time.
- [ ] Press `Escape` in City Map; confirm only City Map closes back to Pause and state/time do not change.
- [ ] Reopen City Map, select `Uptown`, confirm `Travel`; confirm `TRAVEL_TO_DISTRICT` advances clock by `30` minutes (day rollover if crossing midnight, with autosave when crossing into the next day), consumes no RNG, places the player at Uptown spawn `(96, 112)` facing down, closes City Map and Pause, renders the 24×14 Uptown map/entities, and updates the HUD district name to `Uptown`.
- [ ] In Uptown, approach and interact with Jules, the Uptown Supplier, and the Uptown Charity; confirm prompts/dialogue/screens use `jules`, `uptown-supplier`, and `uptown-charity` without changing world-layer rules. After buying Salted Caramel from the Uptown Supplier, open Jules's sale screen and confirm the owned Salted Caramel is selected by default (with `Change Candy` available when multiple candies are owned), showing Uptown price/risk behavior (unit price `11`, success chance `75%` at heat 0, success risk `3`) and confirming the sale.
- [ ] Reopen City Map in Uptown and confirm `Uptown` is current/disabled, `Downtown` can be selected, and traveling back restores Downtown spawn and keeps both `visited` flags true.
- [ ] Confirm the current district row is disabled in City Map (same-district travel is unreachable through the UI and state/time/RNG/visited flags remain unchanged); confirm invalid unknown-district and blocked police-encounter/arrest travel leave state/time/RNG unchanged via automated evidence. For a UI-level travel rejection, confirm the City Map stays open and shows a readable inline error.
- [ ] Confirm `City Map` adds no global hotkey: `P`/`I`/`Tab` precedence tests remain unchanged and `P`/`I`/`Tab` are ignored inside City Map.

## Cross-cutting checks

- [ ] Input precedence: `Escape` closes the top non-blocking modal before opening pause (and cancels an open overwrite/delete confirmation before closing save/load) and never dismisses police encounter/arrest; `P` and `I`/`Tab` are ignored in modals, dialogue, `policeEncounter`, title, and `arrested`; closing a dialogue with Enter/E/Space does not immediately re-interact with the nearby NPC; `Tab` does not move browser focus while playing; arrows/space do not scroll the page.
- [ ] Audio: before any title click/keypress, DevTools shows no running AudioContext and no sound plays; after the first gesture tones play on confirm/cancel/error; mute toggle works; hidden tab suspends audio; unsupported Web Audio produces no errors.
- [ ] File picker: Import opens the OS picker from the direct click/key gesture; canceling restores focus to the Import control/screen; importing the same file twice works.
- [ ] Resolution: all screens fit without scrolling/clipping at `1280×720` and `1920×1080`; bitmap font renders crisply.
- [ ] Console: no unexpected errors or warnings during the full pass.

## Results log

| Date | Browser/version | Viewport | Result | Notes/follow-ups |
|---|---|---|---|---|
| 2026-12-31 | Agent container (no browser binary) | — | Skipped (automated checks only) | Manual browser checklist cannot be executed inside the agent container per AGENTS.md. Host/manual QA remains pending; automated test/typecheck/lint/boundaries/build/OpenSpec validation passed. |
| 2026-12-31 | Agent container (`add-city-districts`, no browser binary, no `docker` CLI) | — | Skipped (automated/static checks only) | Two-district map validation (both `.tmj` in `dist/assets/maps/`), deterministic travel/autosave/replay, schema v1→v2 migration/load/import, City Map selectors, world map/marker/collision helpers, and full automated suite passed. Live browser QA (City Map travel, Uptown interactions/rendering, nested-subpath both-map loading, browser migration, visual checks) and Docker-level verification remain pending/skipped for host operators. |
| | | | | |
