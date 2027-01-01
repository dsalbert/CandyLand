# Proposal

## Why

Jail currently resolves only through two fixed options: Pay Bail or Serve Time. The heat/justice loop has no courtroom phase, so arrests feel like a flat timed penalty rather than a risk-and-roleplay encounter. Adding an optional deterministic court/trial mini-game gives arrested players a meaningful choice with upside (dismissal, reduced bail) and downside (upheld terms or contempt), while keeping action-based time, seeded RNG, and existing bail/serve recovery intact.

## What Changes

- Add an optional **court/trial mini-game** reachable from the Jail screen (`Request Trial`) once per arrest booking. A trial is a multi-round argument phase where the player picks unused, content-defined arguments; each valid argument consumes exactly one seeded RNG draw using a reputation-scaled success chance.
- Add a new `court` game status and persisted `trial` runtime state, plus a `jail.trialUsed` flag so a booking can only go to trial once.
- Add deterministic verdicts: `dismissed` (release immediately, charges dropped), `reduced` (return to jail with reduced bail), `upheld` (return to jail with original terms), and `contempt` (return to jail with an extra day and increased bail).
- Add content version `1.7.0` with validated `court` balance defaults and content-defined trial approaches (three shipped arguments: `calm-testimony`, `character-witness`, `procedural-motion`).
- Add commands `REQUEST_TRIAL {}` and `PRESENT_ARGUMENT { approachId }`, and events `TrialRequested`, `TrialArgumentPresented`, and `TrialVerdictReached`.
- Add the non-dismissible `court` modal screen showing round/persuasion progress, available arguments with success chances and persuasion points, and threshold/verdict guidance; add a `Request Trial` action to the Jail screen (disabled with a readable reason after use or outside `jailed`). No new global hotkey; Escape/P/I/Tab and saving remain blocked during court.
- Bump save schema to `6` with `migrateV5ToV6` adding `trialUsed: false` to legacy jailed states and preserving all other v5 state/metadata; older schemas chain through `1→2→3→4→5→6`. New saves emit schema `6` / content `1.7.0`.
- Update docs (`docs/architecture.md`, `NOTES.md`, `README.md`, `AGENTS.md`), QA checklist/browser automation specs, and add acceptance criterion AC26.

## Capabilities

### New Capabilities

- `court-trial`: Deterministic court/trial mini-game content/config validation, jail-to-court request, argument rounds with seeded RNG, verdict resolution, trial events, court screen presentation, and input/save blocking during court.

### Modified Capabilities

- `heat-and-justice`: Jail booking records `trialUsed`; only `PAY_BAIL`, `SERVE_JAIL_TIME`, and `REQUEST_TRIAL` are valid while jailed; the Jail screen additionally offers `Request Trial` (or a readable disabled reason) and court status blocks normal play; status/save/decay/upkeep guards account for court.
- `save-management`: Current save schema becomes `6` with a `5→6` migration for trial state/flags; content version becomes `1.7.0`; manual saves are blocked in `court`; validation enforces `trial`/`court`/`jail` invariants.
- `game-shell`: Jail/court blocking contexts and modal/input precedence include the non-dismissible Court screen; Jail screen lists `Request Trial`; `P`/`I`/`Tab` and Escape remain ignored while jailed or in court.

## Impact

- **Core:** content schemas/registry/validation (`court` balance + trial approach definitions), `GameState`/`GameStatus`/`TrialRuntimeState`, command and event catalogs, transition status gates, a new court/trial system module, building/booking hook to set `jail.trialUsed = false`, passive-decay/upkeep/autosave status guards, loaded-state validation, save schema `6`/`migrateV5ToV6`.
- **Content:** `src/content/dataset.ts` adds `balance.court`, trial approaches, and content version `1.7.0`.
- **UI/Game:** new pure trial selector, new `CourtScreen`, `JailScreen` `Request Trial` action/disabled-reason layout within `640×360`, `UIScene` modal sync (`court` modal), toasts/audio for trial events, and input context blocking.
- **Tests/Docs:** core/content/integration/migration/selector/screen-layout/E2E specs, QA checklist AC26, and architecture/NOTES/README/AGENTS updates.
- **Environment Impact:** No new npm packages, system libraries, services, ports, volumes, environment variables, or test tooling; `Dockerfile` and `docker-compose.yml` require no changes. Docker-level verification (`docker compose config`/image build) is skipped in the agent container because the `docker` CLI is unavailable; live browser QA remains host-side because no browser binary is installed by default.
