/**
 * Pure Tiled tileset contract constants shared by runtime code and Node
 * content tests. This module MUST stay free of Phaser and DOM imports.
 */
export const TILESET_KEY = 'tileset-16' as const;
export const TILE_SIZE = 16 as const;
export const TILESET_COLUMNS = 8 as const;
export const TILESET_TILE_COUNT = 64 as const;
export const TILESET_MARGIN = 0 as const;
export const TILESET_SPACING = 0 as const;
export const TILESET_IMAGE_SIZE = 128 as const;
