import type {
  MapObjectContract,
  TiledMapContract,
} from '@core/content/content-schemas';

export type WorldMarkerKind =
  | 'spawn'
  | 'npc'
  | 'charity'
  | 'supplier'
  | 'object'
  | 'building';

export interface WorldMarker {
  kind: WorldMarkerKind;
  contentId: string;
  x: number;
  y: number;
  name?: string;
}

export interface WorldMarkers {
  spawn: WorldMarker;
  npcs: WorldMarker[];
  charities: WorldMarker[];
  suppliers: WorldMarker[];
  cityObjects: WorldMarker[];
  buildings: WorldMarker[];
}

function getContentId(object: MapObjectContract): string | undefined {
  if (!Array.isArray(object.properties)) return undefined;
  const prop = object.properties.find((entry) => entry.name === 'contentId');
  return typeof prop?.value === 'string' && prop.value.length > 0
    ? prop.value
    : undefined;
}

function getMarkerKind(object: MapObjectContract): string | undefined {
  const kind = object.type ?? object.class;
  return typeof kind === 'string' ? kind : undefined;
}

function parseMarker(object: MapObjectContract, index: number): WorldMarker {
  const kind = getMarkerKind(object);
  if (
    kind !== 'spawn' &&
    kind !== 'npc' &&
    kind !== 'charity' &&
    kind !== 'supplier' &&
    kind !== 'object' &&
    kind !== 'building'
  ) {
    throw new Error(
      `Map object ${index} has unsupported marker class/type '${String(kind ?? '')}'.`,
    );
  }
  const contentId = getContentId(object);
  if (!contentId) {
    throw new Error(`Map ${kind} marker ${index} is missing a contentId property.`);
  }
  if (
    typeof object.x !== 'number' ||
    !Number.isFinite(object.x) ||
    typeof object.y !== 'number' ||
    !Number.isFinite(object.y)
  ) {
    throw new Error(`Map ${kind} marker ${index} must have finite x/y coordinates.`);
  }
  return {
    kind,
    contentId,
    x: object.x,
    y: object.y,
    ...(typeof object.name === 'string' && object.name.length > 0
      ? { name: object.name }
      : {}),
  };
}

/**
 * Extracts and normalizes the validated object markers from a Tiled map
 * contract. The loader accepts both `type` (Tiled JSON) and `class` exports.
 */
export function extractWorldMarkers(map: TiledMapContract): WorldMarkers {
  const objectsLayer = map.layers?.find((layer) => layer.name === 'objects');
  if (!objectsLayer || !Array.isArray(objectsLayer.objects)) {
    throw new Error("Map is missing the validated 'objects' layer.");
  }

  const markers = objectsLayer.objects.map((object, index) =>
    parseMarker(object, index),
  );
  const spawn = markers.find((marker) => marker.kind === 'spawn');
  if (!spawn) {
    throw new Error('Map is missing a spawn marker.');
  }
  if (markers.filter((marker) => marker.kind === 'spawn').length > 1) {
    throw new Error('Map must contain exactly one spawn marker.');
  }

  return {
    spawn,
    npcs: markers.filter((marker) => marker.kind === 'npc'),
    charities: markers.filter((marker) => marker.kind === 'charity'),
    suppliers: markers.filter((marker) => marker.kind === 'supplier'),
    cityObjects: markers.filter((marker) => marker.kind === 'object'),
    buildings: markers.filter((marker) => marker.kind === 'building'),
  };
}
