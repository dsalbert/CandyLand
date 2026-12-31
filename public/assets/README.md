# CandyLand `public/assets/`

This directory contains the only static art assets shipped with the game. Everything here is an original, project-created placeholder; no third-party art, fonts, sprites, tilesets, or audio files were imported. See [docs/asset-licenses.md](../../docs/asset-licenses.md) for the full provenance and licensing record.

All URLs are relative (`assets/...`, never leading-slash `/assets/...`) so the Vite build (`base: './'`) works from nested subpaths.

## Layout

| Path | Contents | Runtime notes |
| --- | --- | --- |
| `fonts/candyland.fnt` | AngelCode XML bitmap-font descriptor (`face="Candyland"`, 95 printable ASCII glyphs, 32–126) | Preloaded by `PreloadScene` from relative URL `assets/fonts/candyland.fnt`. |
| `fonts/candyland.png` | 96×54 RGBA bitmap font atlas (16×6 cells of 6×9 px, 5×7 glyph boxes, white on transparent) | Preloaded alongside the `.fnt` descriptor; tinted by `Label`/bitmap text widgets. |
| `maps/*.tmj` | Tiled JSON district maps (for example `downtown.tmj`; district branches add further map files) | Loaded at runtime by relative URL (`assets/maps/<tilemapKey>.tmj`). The map embeds the `tileset-16` metadata and references `assets/tilesets/tileset-16.png` for tooling. |
| `tilesets/tileset-16.png` | 128×128 PNG, 8×8 grid of 16×16 tiles (64 tiles) | Static reference mirror of the runtime-generated `tileset-16` canvas texture. Runtime `MapLoader` binds the generated texture; the PNG is not fetched at runtime but is kept pixel-identical by an automated test. |
| `sprites/` | No files bundled | `player`, `npc`, `supplier`, `charity`, and generated NPC sprite keys are 16×16 canvas textures drawn procedurally in `src/game/world/placeholder-textures.ts` by `BootScene`. |
| `audio/` | No files bundled | `confirm`, `cancel`, and `error` tones are synthesized in `src/game/audio/AudioManager.ts` after the title-screen gesture unlock. |

## Asset contracts

- **Tileset geometry:** `TILE_SIZE = 16`, `TILESET_COLUMNS = 8`, `TILESET_TILE_COUNT = 64`, `TILESET_IMAGE_SIZE = 128` (see `src/game/world/tileset-contract.ts`). Tile index 0 is the dark street/cobblestone base (`GID 1`); index 1 is the light sidewalk paver (`GID 2`). All 64 tiles are fully opaque and distinct.
- **Runtime tileset vs static PNG:** `src/game/world/placeholder-textures.ts` builds the 128×128 pixel buffer and the static `tilesets/tileset-16.png` is generated from that same buffer. `tests/assets/asset-integrity.test.ts` decodes the PNG and asserts exact pixel equality with the runtime texture, so regenerate the PNG whenever the tile routine changes.
- **Character sprites:** 16×16 RGBA with transparent margins, bottom-center placement (`origin 0.5, 1`), and opaque content touching the bottom row. Existing exported texture keys/constants in `placeholder-textures.ts` are part of the world rendering contract.
- **Bitmap font:** 95 chars `U+0020`–`U+007E`, `xadvance` 6 px (space 4 px), `lineHeight=10`, `base=8`; keep `96×54` PNG dimensions and cell layout compatible with `tests/ui/font-layout.test.ts` and `tests/assets/asset-integrity.test.ts`.

## Verification and maintenance

- Automated coverage:
  - `tests/assets/asset-integrity.test.ts` — PNG parse/dimension checks, font glyph completeness/packing, runtime placeholder texture keys/dimensions, static tileset pixel parity, and map reference resolution.
  - `tests/ui/font-layout.test.ts` — font descriptor/atlas contract and 640×360 layout bounds.
  - `tests/game/audio-manager.test.ts` — gesture-only unlock, mute, hidden-tab suspend, silent degradation, and tuned tone scheduling/envelopes.
- No browser binary is available in the agent container, so live canvas rendering and audio playback remain host/manual QA checks; automated tests cover the asset/data contracts above.
- If you add a real font, tileset, sprite, or sound file, follow the provenance process in [docs/asset-licenses.md](../../docs/asset-licenses.md) and update this README and the asset tests.
