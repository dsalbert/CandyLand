import type Phaser from 'phaser';
import { TILESET_KEY } from './tileset-contract';

/** Relative URLs only: the build must work from nested subpaths. */
export const DISTRICT_MAP_DIRECTORY = 'assets/maps';
export const WORLD_MAP_KEY = 'downtown';
export const WORLD_MAP_URL = `${DISTRICT_MAP_DIRECTORY}/${WORLD_MAP_KEY}.tmj`;

/** Pure relative URL mapping for any district or interior Tiled map key. */
export function getTilemapUrl(tilemapKey: string): string {
  return `${DISTRICT_MAP_DIRECTORY}/${tilemapKey}.tmj`;
}

export const getDistrictMapUrl = getTilemapUrl;
export const districtMapUrl = getTilemapUrl;

export interface LoadedWorldMap {
  map: Phaser.Tilemaps.Tilemap;
  tileset: Phaser.Tilemaps.Tileset;
  groundLayer: Phaser.Tilemaps.TilemapLayer;
  collisionLayer: Phaser.Tilemaps.TilemapLayer;
}

export function queueWorldMap(
  scene: Phaser.Scene,
  key = WORLD_MAP_KEY,
  url = getTilemapUrl(key),
): void {
  scene.load.tilemapTiledJSON(key, url);
}

/** Queues one relative Tiled map load per unique configured district map key. */
export function queueDistrictMaps(
  scene: Phaser.Scene,
  districts: readonly { tilemapKey: string }[],
): void {
  const queued = new Set<string>();
  for (const district of districts) {
    if (!district.tilemapKey || queued.has(district.tilemapKey)) continue;
    queued.add(district.tilemapKey);
    queueWorldMap(scene, district.tilemapKey, getTilemapUrl(district.tilemapKey));
  }
}

/** Queues one relative Tiled map load per unique configured interior map key. */
export function queueInteriorMaps(
  scene: Phaser.Scene,
  buildings: readonly { interiorTilemapKey: string }[],
): void {
  const queued = new Set<string>();
  for (const building of buildings) {
    if (!building.interiorTilemapKey || queued.has(building.interiorTilemapKey)) {
      continue;
    }
    queued.add(building.interiorTilemapKey);
    queueWorldMap(
      scene,
      building.interiorTilemapKey,
      getTilemapUrl(building.interiorTilemapKey),
    );
  }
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
