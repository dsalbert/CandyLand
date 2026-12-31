import type { ContentRegistry } from '@core/content/ContentRegistry';
import type {
  BuildingDefinition,
  TiledMapContract,
} from '@core/content/content-schemas';
import type { BuildingId } from '@core/types/ids';
import { CollisionLayers } from './CollisionLayers';
import type { InteractionTarget } from './InteractionController';

export interface InteriorWorld {
  building: BuildingDefinition;
  map: TiledMapContract;
  collisions: CollisionLayers;
  targets: InteractionTarget[];
}

/**
 * Pure interior construction from validated content: interior map, collision
 * grid, and the exit interaction target. No Phaser/DOM dependencies so Node
 * tests can validate every building interior.
 */
export function buildInteriorWorld(
  content: ContentRegistry,
  buildingId: BuildingId,
): InteriorWorld {
  const building = content.getBuilding(buildingId);
  const map = content.getMap(building.interiorTilemapKey);
  if (!map) {
    throw new Error(
      `Building '${building.id}' interior map '${building.interiorTilemapKey}' is not validated.`,
    );
  }
  const collisions = CollisionLayers.fromMap(map);
  const targets: InteractionTarget[] = [
    {
      id: building.id,
      type: 'exit',
      x: building.interiorExit.x,
      y: building.interiorExit.y,
      prompt: building.exitPrompt,
    },
  ];
  return { building, map, collisions, targets };
}
