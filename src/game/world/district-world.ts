import type { ContentRegistry } from '@core/content/ContentRegistry';
import type {
  DistrictDefinition,
  TiledMapContract,
} from '@core/content/content-schemas';
import type { DistrictId } from '@core/types/ids';
import { buildingId, cityObjectId, interactionId, npcId } from '@core/types/ids';
import { CollisionLayers } from './CollisionLayers';
import { extractWorldMarkers, type WorldMarkers } from './map-markers';
import type { InteractionTarget } from './InteractionController';

export interface DistrictEntity {
  kind: 'npc' | 'supplier' | 'charity';
  /** Content ID for the NPC or shared interaction namespace. */
  id: string;
  name: string;
  x: number;
  y: number;
  /** Present for NPCs; supplier/charity use shared placeholder textures. */
  spriteKey?: string;
}

export interface DistrictWorld {
  district: DistrictDefinition;
  map: TiledMapContract;
  markers: WorldMarkers;
  collisions: CollisionLayers;
  entities: DistrictEntity[];
  targets: InteractionTarget[];
}

/**
 * Pure district construction from validated content: map contract, markers,
 * collision grid, entity placement, and interaction targets. No Phaser/DOM
 * dependencies so Node tests can validate every district.
 */
export function buildDistrictWorld(
  content: ContentRegistry,
  districtId: DistrictId,
): DistrictWorld {
  const district = content.getDistrict(districtId);
  const map = content.getMap(district.tilemapKey);
  if (!map) {
    throw new Error(
      `District '${district.id}' map '${district.tilemapKey}' is not validated.`,
    );
  }
  const markers = extractWorldMarkers(map);
  if (markers.spawn.contentId !== district.id) {
    throw new Error(
      `Spawn marker '${markers.spawn.contentId}' does not match district '${district.id}'.`,
    );
  }
  const collisions = CollisionLayers.fromMap(map);
  const entities: DistrictEntity[] = [];
  const targets: InteractionTarget[] = [];

  for (const marker of markers.npcs) {
    const npc = content.getNpc(npcId(marker.contentId));
    entities.push({
      kind: 'npc',
      id: npc.id,
      name: npc.name,
      x: marker.x,
      y: marker.y,
      spriteKey: npc.spriteKey,
    });
    targets.push({
      id: npc.id,
      type: 'npc',
      x: marker.x,
      y: marker.y,
      prompt: `E: Talk to ${npc.name}`,
    });
  }
  for (const marker of markers.suppliers) {
    const supplier = content.getSupplier(interactionId(marker.contentId));
    entities.push({
      kind: 'supplier',
      id: supplier.id,
      name: supplier.name,
      x: marker.x,
      y: marker.y,
    });
    targets.push({
      id: supplier.id,
      type: 'supplier',
      x: marker.x,
      y: marker.y,
      prompt: `E: Restock from ${supplier.name}`,
    });
  }
  for (const marker of markers.charities) {
    const charity = content.getCharity(interactionId(marker.contentId));
    entities.push({
      kind: 'charity',
      id: charity.id,
      name: charity.name,
      x: marker.x,
      y: marker.y,
    });
    targets.push({
      id: charity.id,
      type: 'charity',
      x: marker.x,
      y: marker.y,
      prompt: `E: Donate to ${charity.name}`,
    });
  }
  for (const marker of markers.cityObjects) {
    const cityObject = content.getCityObject(cityObjectId(marker.contentId));
    targets.push({
      id: cityObject.id,
      type: 'object',
      x: marker.x,
      y: marker.y,
      prompt: cityObject.prompt,
    });
  }
  for (const marker of markers.buildings) {
    const building = content.getBuilding(buildingId(marker.contentId));
    targets.push({
      id: building.id,
      type: 'building',
      x: marker.x,
      y: marker.y,
      prompt: building.prompt,
    });
  }

  return {
    district,
    map,
    markers,
    collisions,
    entities,
    targets,
  };
}
