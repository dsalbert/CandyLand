import type Phaser from 'phaser';
import { TILESET_KEY } from './tileset-contract';

/** Relative URLs only: the build must work from nested subpaths. */
export const WORLD_MAP_KEY = 'downtown';
export const WORLD_MAP_URL = 'assets/maps/downtown.tmj';

export interface LoadedWorldMap {
  map: Phaser.Tilemaps.Tilemap;
  tileset: Phaser.Tilemaps.Tileset;
  groundLayer: Phaser.Tilemaps.TilemapLayer;
  collisionLayer: Phaser.Tilemaps.TilemapLayer;
}

export function queueWorldMap(
  scene: Phaser.Scene,
  key = WORLD_MAP_KEY,
  url = WORLD_MAP_URL,
): void {
  scene.load.tilemapTiledJSON(key, url);
}

export function createWorldMap(
  scene: Phaser.Scene,
  key = WORLD_MAP_KEY,
): LoadedWorldMap {
  const map = scene.make.tilemap({ key });
  const tileset = map.addTilesetImage(TILESET_KEY, TILESET_KEY);
  if (!tileset) {
    throw new Error(
      `Unable to bind runtime tileset texture '${TILESET_KEY}' to map '${key}'.`,
    );
  }
  const groundLayer = map.createLayer('ground', tileset, 0, 0) as
    | Phaser.Tilemaps.TilemapLayer
    | null;
  const collisionLayer = map.createLayer('collision', tileset, 0, 0) as
    | Phaser.Tilemaps.TilemapLayer
    | null;
  if (!groundLayer || !collisionLayer) {
    throw new Error(`Map '${key}' is missing required ground/collision layers.`);
  }
  collisionLayer.setVisible(false);
  // Tiled GID 0 / index -1 are empty; every non-zero collision tile is solid.
  collisionLayer.setCollisionByExclusion([-1, 0]);
  return { map, tileset, groundLayer, collisionLayer };
}
