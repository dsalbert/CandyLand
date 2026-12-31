# CandyLand Vertical Slice — Manual QA Checklist

- **Status:** Implementation complete (2026-12-31), including the `add-city-districts` second-district/City Map/schema v2 expansion, the `add-progression-and-skills` XP/level/skill/Skills-screen expansion, and the `add-passive-sales-channels` internet/home/car Channels/schema v3 expansion. Automated checks pass in the agent container; **manual browser execution is pending/skipped in the agent container because no browser binary is installed** — run this checklist on a host desktop with Chromium/Firefox (and Safari where available). Docker-level checks are also skipped because the `docker` CLI is unavailable (static review only).
- **Scope:** Acceptance criteria AC1–AC21 from `docs/architecture.md` (AC19 covers district travel/City Map/content-expansion migration; AC20 covers progression and skills; AC21 covers passive channels, upkeep, capacity, and schemas)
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

Additional defaults useful during QA: starting money `30`, starting candy `10`, starting level `1`, XP `0`, skill points `0`, Downtown district multipliers `1.0`/`1.0`/demand `0`, Downtown sale unit price `7`, one-candy success risk `2` heat, rejection risk `1` heat, supplier unit cost `2`, charity `$1` per heat / `$5` per reputation with minimum `$5`, bribe cost `25`, bribe success chance `0.50`, bribe heat reduction `60`, heat labels `Low` (0–24), `Watch` (25–49), `High` (50–74), `Critical` (75–99), `Bust` (100). Content version `1.3.0` uses price/risk multipliers `1.25`/`1.2` and demand `+0.05` in Uptown; Salted Caramel has base price `9`, risk `2`, tags `rich`/`sweet`; `uptown-supplier` sells it for `3`; Jules prefers `rich`/`sweet`; travel costs `30` minutes by default and consumes no RNG. Progression defaults: successful sale awards flat `20` XP (rejected/invalid sales none), level `L` needs `xpPerLevel * L = 100 * L` XP for the next level (remainder carries; multiple level-ups allowed; `+1` skill point per level), and `LEARN_SKILL` costs `15` minutes with no RNG. Skills: Smooth Talker (`smooth-talker`, max rank `5`, `+3%` sale success/rank) and Cold Reader (`cold-reader`, max rank `3`, `+5%`/rank). Passive channels: `street` active/unlocked; `internet` unlock `$80`, price `x0.9`, risk `x0.5`, success `+10%`, no upkeep/capacity; `home` unlock `$120`, price `x1.0`, risk `x0.5`, success `+5%`, `$10/day` upkeep, `+10` capacity; `car` unlock `$200`, price `x1.1`, risk `x0.75`, success `+0%`, `$5/day` upkeep, `+20` capacity; passive orders cost `20` minutes and consume one RNG draw. Save schema is version `3`; progression fields persist without a schema bump; schema `2` saves migrate on load/import by backfilling locked passive channel runtime entries, and schema `1` saves migrate through v1→v2→v3 with Uptown unvisited and default Jules runtime state.

## Automated prerequisites

- [x] `npm run test` passes (includes core/content/integration/UI selectors, progression/XP/level-up and `LEARN_SKILL` tests, fresh two-session deterministic replay with valid level-ups/learning before and after save/load, progression save/load/autosave tests, Skills selectors/screen-state helpers, passive channel unlock/order/upkeep/capacity tests, channel integration/replay/save-load tests, Channels selectors/screen-wiring tests, pause eight-button layout, dialogue controller, modal stack, input precedence/suppression, audio manager, localStorage/file-adapter mocks, font/layout contract, deterministic travel, two-district map validation, City Map selectors, world map/marker/collision helpers, and schema v1→v2→v3 migration/load/import tests).
- [x] `npm run typecheck` and `npm run typecheck:core` pass.
- [x] `npm run lint` and `npm run check:boundaries` pass (including boundary violation fixtures failing as expected).
- [x] `npm run build` passes and `dist/assets/maps/` contains both `downtown.tmj` and `uptown.tmj` with relative references.
- [x] `npx openspec validate add-passive-sales-channels --strict` passes (prior archived changes validated separately).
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
- [ ] Confirm the sale; confirm inventory decreases by 1, money increases by 7, heat increases by 2, time advances by 10 minutes, XP increases by 20 (level 1), and success feedback appears.
- [ ] Verify bulk quantity preview updates total/risk and uses one outcome for the whole quantity.

### AC6 — Handle a rejected sale

- [ ] With seed `lucky`, sell one candy; confirm candy is not removed, money does not increase, XP/level/skill points do not change, heat increases by 1, time advances 10 minutes, and rejection feedback appears.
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

- [ ] Save progress while playing (including after a level-up and learning a skill); refresh the page; load the slot; confirm money, heat, reputation, inventory, position/facing, district, clock, flags, stats, status, level, XP, skill points, and skill ranks restore.
- [ ] Travel to `uptown`, save, refresh, and load; confirm the player restores in `uptown` at the saved position/facing with `districts.uptown.visited = true` and the clock restored.
- [ ] Confirm deterministic continuation: load a save and perform a known action; compare with uninterrupted run evidence from automated tests.
- [ ] Confirm saving is blocked in `policeEncounter` and `arrested`.
- [ ] Cross midnight via a valid non-rest action while `playing` (e.g., sale/passive order/restock/donation/successful bribe or travel) and confirm the `autosave` slot updates (including any upkeep deductions/locks for an unlocked channel); confirm no autosave occurs in `policeEncounter` or `arrested`.
- [ ] Load/import a real schema version `1` save (content version `1.0.0`, only `downtown`/`mara` runtime entries); confirm it migrates to schema `3`, becomes `uptown` unvisited, adds default `jules` runtime state and locked passive channels, preserves existing progress/RNG/saveId/contentVersion, and target-slot override still wins on import. Also import/load a schema version `2` save containing only legacy channel entries; confirm locked `internet`/`home`/`car` runtime entries are backfilled and existing channel counts survive. Confirm corrupt/missing-runtime v3 saves and future versions are rejected without overwriting existing slots.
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

- [ ] Automated evidence: same seed + command sequence (including sales and `LEARN_SKILL`) produces strict deep-equal `GameState` and `GameEvent[]`; save/load mid-sequence continues identically.
- [ ] Browser: `?seed=candyland` first sale succeeds; `?seed=lucky` first sale is rejected; reload/repeat produces the same result for the same sequence.
- [ ] Confirm invalid commands (including invalid `LEARN_SKILL`) do not advance RNG or time (automated test evidence).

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

### AC20 — Progression and skills (add-progression-and-skills)

- [ ] Start a new game; open Pause (`Esc`/`P`) and choose `Skills`; confirm the screen shows `Level 1`, `XP 0/100`, `Skill Points 0`, learn cost `15 min`, and rows for Smooth Talker (`Rank 0/5`, sale bonus `+0%`, next `+3%`) and Cold Reader (`Rank 0/3`, next `+5%`), with learning blocked/disabled and a readable reason inline when no points are available (layout fits `640×360` at `1280×720`/`1920×1080`).
- [ ] Press `Escape` in Skills; confirm only Skills closes back to Pause with state/clock/RNG unchanged; confirm `P`/`I`/`Tab` are ignored while Skills is open.
- [ ] Complete five successful sales (20 XP each → 100 XP) or set up an equivalent near-threshold state; confirm the fifth sale triggers `LevelUp` toast/audio, reaches level `2` with XP `0` and `1` skill point, and Skills shows `Level 2`, `XP 0/200`, `Skill Points 1` with learnable rows marked ready.
- [ ] Select Smooth Talker and choose `Learn Skill`; confirm `LEARN_SKILL` spends 1 skill point, changes rank to `1/5`, adds `+3%` sale bonus (next `+6%`), advances the clock by 15 minutes (day rollover/autosave when crossing midnight), consumes no RNG, refreshes the Skills screen, and shows success toast/audio; confirm the post-learn zero-points refresh shows the blocked-row inline reason rather than a blank message.
- [ ] Open a sale preview after learning; confirm the preview skill bonus is `+3%` and success chance increased from `70%` to `73%` at heat 0 (within bounds), using `candyland` seed evidence.
- [ ] Attempt to learn with zero skill points or at max rank; confirm Learn is disabled/shows the reason, any attempted command is rejected with an inline error and keeps the Skills screen open, and state/clock/RNG stay unchanged. Automated evidence covers unknown skill, maxed rank, zero points, non-playing status, day rollover autosave, deterministic fresh two-session replay with valid learning before/after save/load, and invalid progression save rejection.
- [ ] Save and load after leveling/learning; confirm level, XP, skill points, skill ranks, clock, and RNG restore.

### AC21 — Passive sales channels (add-passive-sales-channels)

- [ ] Start a new game; open Pause (`Esc`/`P`) and confirm the pause menu shows eight buttons including `Channels`, laid out without overlap at `1280×720` and `1920×1080`. Open `Channels`; confirm `Street` is `ACTIVE`, `Internet` (`$80`), `Home` (`$120`, `$10/day`, `+10` capacity), and `Car` (`$200`, `$5/day`, `+20` capacity) are `LOCKED`, and the header shows `Money: $30`, capacity `30/item`, and orders cost `20 min`.
- [ ] With insufficient money select `Internet`; confirm `Unlock` is disabled and a readable requirement reason appears inline. Press `Escape`; confirm only Channels closes back to Pause and state/clock/RNG are unchanged. Confirm `P`/`I`/`Tab` are ignored while Channels is open.
- [ ] Set up enough money (e.g., save fixture), unlock `Internet` from Channels; confirm money decreases by `$80`, the row refreshes to `OWNED`, no time or RNG changes, and `ChannelUnlocked`/`MoneyChanged` feedback appears. Confirm the row action becomes `Run Order`, owned candy can be selected with `Change Candy`, quantity is capped by stock, and the preview shows Internet unit price `$6` (Downtown Sour Strawberry), success `75%` at heat 0, and risk `+2` success / `+1` rejected.
- [ ] Run a one-candy Internet order with seed `candyland`; confirm inventory decreases by 1, money increases by `$6`, heat increases by 2, time advances by 20 minutes, XP increases by 20, channel sales count increments, the Channels screen refreshes in place, and `PassiveSaleCompleted` toast/audio appears. With seed `lucky`, confirm rejection keeps stock/money/XP, increases heat by 1, advances 20 minutes, and shows rejection feedback.
- [ ] Unlock `Home` and `Car`; confirm restocking capacity expands to `40` (Home) and `60` (Home+Car), and restocking above the current cap is rejected while quantities up to expanded capacity succeed. Cross midnight via a valid playing command with Home/Car active; confirm `$10`/`$5` upkeep is deducted in content order (`UpkeepCharged` plus `MoneyChanged`), `autosave` stores the post-upkeep state, and a channel with insufficient money locks (`ChannelLocked`) without negative money. Confirm day rollover ending in `policeEncounter` or `arrested` charges no upkeep.
- [ ] Save/load after unlocking channels and running orders; confirm channel unlocked/sales states, money, inventory, clock, capacity, and RNG restore. Load/import a schema `2` save; confirm schema `3` migration backfills locked passive channels while preserving existing channel state and legacy `contentVersion`.

## Cross-cutting checks

- [ ] Input precedence: `Escape` closes the top non-blocking modal before opening pause (and cancels an open overwrite/delete confirmation before closing save/load) and never dismisses police encounter/arrest; `P` and `I`/`Tab` are ignored in modals, dialogue, `policeEncounter`, title, and `arrested`; closing a dialogue with Enter/E/Space does not immediately re-interact with the nearby NPC; `Tab` does not move browser focus while playing; arrows/space do not scroll the page.
- [ ] Audio: before any title click/keypress, DevTools shows no running AudioContext and no sound plays; after the first gesture tones play on confirm/cancel/error; mute toggle works; hidden tab suspends audio; unsupported Web Audio produces no errors.
- [ ] File picker: Import opens the OS picker from the direct click/key gesture; canceling restores focus to the Import control/screen; importing the same file twice works.
- [ ] Resolution: all screens (including Skills and Channels) fit without scrolling/clipping at `1280×720` and `1920×1080`; bitmap font renders crisply.
- [ ] Console: no unexpected errors or warnings during the full pass.

## Results log

| Date | Browser/version | Viewport | Result | Notes/follow-ups |
|---|---|---|---|---|
| 2026-12-31 | Agent container (no browser binary) | — | Skipped (automated checks only) | Manual browser checklist cannot be executed inside the agent container per AGENTS.md. Host/manual QA remains pending; automated test/typecheck/lint/boundaries/build/OpenSpec validation passed. |
| 2026-12-31 | Agent container (`add-city-districts`, no browser binary, no `docker` CLI) | — | Skipped (automated/static checks only) | Two-district map validation (both `.tmj` in `dist/assets/maps/`), deterministic travel/autosave/replay, schema v1→v2 migration/load/import, City Map selectors, world map/marker/collision helpers, and full automated suite passed. Live browser QA (City Map travel, Uptown interactions/rendering, nested-subpath both-map loading, browser migration, visual checks) and Docker-level verification remain pending/skipped for host operators. |
| 2026-12-31 | Agent container (`add-progression-and-skills`, no browser binary, no `docker` CLI) | — | Skipped (automated/static checks only) | Skill/balance validation, `CONTENT_VERSION` `1.2.0`, XP/level/multi-level-up and `LEARN_SKILL` rules, no-RNG/invalid isolation, time/rollover/autosave, sale skill-bonus preview, progression save/load and fresh two-session valid-replay determinism, invalid progression save rejection, Skills selectors/screen-state helpers (initial learnable selection, blocked-row inline reason, submit-error precedence), bounded wrapping source check, pause seven-button/frame layout, and full automated suite passed. Live browser QA (Skills screen open/learn/error/refresh flow, toast/audio, visual layout) and Docker-level verification remain pending/skipped for host operators. |
| 2026-12-31 | Agent container (`add-passive-sales-channels`, no browser binary, no `docker` CLI) | — | Skipped (automated/static checks only) | Passive channel content/validation (`CONTENT_VERSION` `1.3.0`), `UNLOCK_CHANNEL`/`RUN_PASSIVE_SALE` formulas/events/no-RNG isolation, one-draw bulk orders, XP/levels/encounters, daily upkeep/locking/playing-only guards, capacity restock/load limits, schema v2→v3 and v1→v3 migrations, passive integration/save-load/replay flows, Channels selectors/screen-wiring source checks, pause eight-button/frame layout, and full automated suite passed. Live browser QA (Channels unlock/order/refresh/inline error flow, visual fit, toast/audio, browser schema v2→v3 migration) and Docker-level verification remain pending/skipped for host operators. |
| | | | | |
