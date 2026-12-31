# CandyLand

CandyLand is a browser-playable, 16-bit-style city sales and risk RPG. You explore a small city district, sell candy, restock from a supplier, manage heat and police encounters, donate to charity, and save your progress.

The project is currently at the planning stage. The implementation plan is split into four sequential OpenSpec changes:

1. `bootstrap-project` — project tooling, boundaries, and static build setup
2. `add-simulation-core` — deterministic rules, content validation, and save contracts
3. `add-world-exploration` — Tiled district, movement, collision, camera, and interactions
4. `add-canvas-ui-and-saves` — canvas UI, dialogue choices, browser saves, audio, and QA

## Requirements

- Node.js `>=22.20.0` (see `.nvmrc`)
- npm
- A WebGL-capable modern desktop browser (Chrome, Edge, Firefox, or Safari)
- Optional: Docker and Docker Compose for the reproducible development container

## Documentation

- [Architecture specification](docs/architecture.md)
- [Architecture critique and resolution map](ARCHITECTURE_CRITICE.md)
- [Product notes](NOTES.md)
- [Manual QA checklist](docs/qa/vertical-slice-checklist.md)
- [OpenSpec change plans](openspec/changes/)
- [OpenSpec project configuration](openspec/config.yaml)

## Development

The project scripts are added by the first change (`bootstrap-project`). Once implemented:

```bash
npm install
npm run dev
```

The dev server binds to `0.0.0.0` so it is reachable from the host when running in the container. Compose publishes port `5173` for Vite and `4173` for `vite preview`.

```bash
npm run build
npm run preview
```

The production build uses `base: './'` and relative asset URLs so it can be served from a nested subpath (for example `/candyland/`) or static hosts such as GitHub Pages and itch.io.

## Verification commands

Implemented in `bootstrap-project` and enforced on every change:

```bash
npm run test
npm run typecheck
npm run typecheck:core
npm run lint
npm run check:boundaries
npm run build
```

## OpenSpec workflow

```bash
npx openspec validate bootstrap-project --strict
npx openspec validate add-simulation-core --strict
npx openspec validate add-world-exploration --strict
npx openspec validate add-canvas-ui-and-saves --strict
```

Changes are implemented and archived in order. Keep `docs/architecture.md`, `NOTES.md`, and OpenSpec artifacts coherent when implementation decisions change.
