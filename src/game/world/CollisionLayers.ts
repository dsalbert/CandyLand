import type { TiledMapContract } from '@core/content/content-schemas';
import { MAP_TILE_SIZE } from '@core/content/content-schemas';

export interface SolidRectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CollisionGrid {
  width: number;
  height: number;
  tileWidth: number;
  tileHeight: number;
  data: readonly number[];
}

function hasSolidProperty(map: TiledMapContract): boolean {
  return Array.isArray(map.layers);
}

function isTruthySolid(value: unknown): boolean {
  return value === true || value === 'true' || value === 1;
}

/** Collects optional solid rectangles declared by object markers (`solid: true`). */
export function extractSolidRectangles(map: TiledMapContract): SolidRectangle[] {
  if (!hasSolidProperty(map)) return [];
  const objectsLayer = map.layers?.find((layer) => layer.name === 'objects');
  const objects = objectsLayer?.objects ?? [];
  const rectangles: SolidRectangle[] = [];
  for (const object of objects) {
    const solid = object.properties?.find((prop) => prop.name === 'solid');
    if (!solid || !isTruthySolid(solid.value)) continue;
    const width = typeof object.width === 'number' ? object.width : 0;
    const height = typeof object.height === 'number' ? object.height : 0;
    if (
      typeof object.x !== 'number' ||
      typeof object.y !== 'number' ||
      width <= 0 ||
      height <= 0
    ) {
      continue;
    }
    rectangles.push({
      x: object.x,
      y: object.y,
      width,
      height,
    });
  }
  return rectangles;
}

export class CollisionLayers {
  private readonly grid: CollisionGrid;
  private readonly solids: readonly SolidRectangle[];
  readonly widthPx: number;
  readonly heightPx: number;

  constructor(grid: CollisionGrid, solids: readonly SolidRectangle[] = []) {
    this.grid = grid;
    this.solids = solids;
    this.widthPx = grid.width * grid.tileWidth;
    this.heightPx = grid.height * grid.tileHeight;
  }

  static fromMap(map: TiledMapContract): CollisionLayers {
    if (
      typeof map.width !== 'number' ||
      typeof map.height !== 'number' ||
      !Number.isInteger(map.width) ||
      !Number.isInteger(map.height) ||
      map.width <= 0 ||
      map.height <= 0
    ) {
      throw new Error('Cannot build collision layers from a map without valid dimensions.');
    }
    const collisionLayer = map.layers?.find((layer) => layer.name === 'collision');
    if (!collisionLayer || !Array.isArray(collisionLayer.data)) {
      throw new Error("Cannot build collision layers: map is missing 'collision' data.");
    }
    if (collisionLayer.data.length !== map.width * map.height) {
      throw new Error('Collision layer data length does not match map dimensions.');
    }
    const grid: CollisionGrid = {
      width: map.width,
      height: map.height,
      tileWidth: map.tilewidth ?? MAP_TILE_SIZE,
      tileHeight: map.tileheight ?? MAP_TILE_SIZE,
      data: collisionLayer.data,
    };
    return new CollisionLayers(grid, extractSolidRectangles(map));
  }

  isTileSolid(tileX: number, tileY: number): boolean {
    if (
      !Number.isInteger(tileX) ||
      !Number.isInteger(tileY) ||
      tileX < 0 ||
      tileY < 0 ||
      tileX >= this.grid.width ||
      tileY >= this.grid.height
    ) {
      return true;
    }
    return (this.grid.data[tileY * this.grid.width + tileX] ?? 0) !== 0;
  }

  isWalkable(x: number, y: number): boolean {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    if (x < 0 || y < 0 || x >= this.widthPx || y >= this.heightPx) return false;
    const tileX = Math.floor(x / this.grid.tileWidth);
    const tileY = Math.floor(y / this.grid.tileHeight);
    if (this.isTileSolid(tileX, tileY)) return false;
    for (const rect of this.solids) {
      if (
        x >= rect.x &&
        x < rect.x + rect.width &&
        y >= rect.y &&
        y < rect.y + rect.height
      ) {
        return false;
      }
    }
    return true;
  }
}
