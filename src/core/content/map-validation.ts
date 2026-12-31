import type {
  ContentDataset,
  DistrictDefinition,
  MapLayerContract,
  MapObjectContract,
  MapTilesetContract,
  TiledMapContract,
} from '@core/content/content-schemas';
import {
  MAP_TILE_SIZE,
  REQUIRED_MAP_LAYER_NAMES,
  REQUIRED_TILESET_CONTRACT,
} from '@core/content/content-schemas';

interface MapReferenceSets {
  npcIds: ReadonlySet<string>;
  charityIds: ReadonlySet<string>;
  supplierIds: ReadonlySet<string>;
  cityObjectIds: ReadonlySet<string>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInteger(value: unknown): value is number {
  return isFiniteNumber(value) && Number.isInteger(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function collectContentIds(value: unknown): Set<string> {
  const ids = new Set<string>();
  if (!Array.isArray(value)) return ids;
  for (const entry of value) {
    if (isRecord(entry) && nonEmptyString(entry.id)) {
      ids.add(entry.id);
    }
  }
  return ids;
}

function safeDistrictId(district: unknown): string {
  if (isRecord(district) && typeof district.id === 'string') return district.id;
  return '';
}

function safeArray<T>(value: unknown): readonly T[] {
  return Array.isArray(value) ? (value as readonly T[]) : [];
}

function getObjectProperties(
  object: MapObjectContract,
): readonly { name: string; value: unknown }[] {
  if (!Array.isArray(object.properties)) return [];
  return object.properties.filter(
    (prop): prop is { name: string; value: unknown } =>
      isRecord(prop) && typeof prop.name === 'string',
  );
}

function validateObjectProperties(properties: unknown): boolean {
  if (properties === undefined) return true;
  if (!Array.isArray(properties)) return false;
  return properties.every(
    (prop) => isRecord(prop) && typeof prop.name === 'string' && 'value' in prop,
  );
}

function validateTileLayer(
  mapKey: string,
  layerName: string,
  layer: MapLayerContract | undefined,
  mapWidth: number | undefined,
  mapHeight: number | undefined,
  expectedType: string,
  push: (path: string, message: string) => void,
): number[] | undefined {
  const path = `maps.${mapKey}.layers.${layerName}`;
  if (!layer) {
    push(path, `Map '${mapKey}' is missing required layer '${layerName}'.`);
    return undefined;
  }
  if (layer.type !== expectedType) {
    push(path, `Layer '${layerName}' must be of type '${expectedType}'.`);
  }
  if (!isInteger(layer.width) || layer.width <= 0) {
    push(`${path}.width`, `Layer '${layerName}' must have a positive integer width.`);
  }
  if (!isInteger(layer.height) || layer.height <= 0) {
    push(`${path}.height`, `Layer '${layerName}' must have a positive integer height.`);
  }
  if (isInteger(mapWidth) && isInteger(layer.width) && layer.width !== mapWidth) {
    push(`${path}.width`, `Layer '${layerName}' width must match map width ${mapWidth}.`);
  }
  if (isInteger(mapHeight) && isInteger(layer.height) && layer.height !== mapHeight) {
    push(`${path}.height`, `Layer '${layerName}' height must match map height ${mapHeight}.`);
  }
  if (!Array.isArray(layer.data)) {
    push(`${path}.data`, `Layer '${layerName}' must contain tile data.`);
    return undefined;
  }
  if (
    isInteger(layer.width) &&
    isInteger(layer.height) &&
    layer.data.length !== layer.width * layer.height
  ) {
    push(
      `${path}.data`,
      `Layer '${layerName}' data length must be width * height (${layer.width * layer.height}).`,
    );
  }
  for (let index = 0; index < layer.data.length; index += 1) {
    const value = layer.data[index];
    if (!isInteger(value) || value < 0) {
      push(
        `${path}.data[${index}]`,
        `Layer '${layerName}' tile GIDs must be nonnegative integers.`,
      );
      break;
    }
  }
  return layer.data;
}

function resolveContentId(object: MapObjectContract): string | undefined {
  const property = getObjectProperties(object).find((entry) => entry.name === 'contentId');
  return nonEmptyString(property?.value) ? property.value : undefined;
}

function validateObjectMarker(
  mapKey: string,
  district: DistrictDefinition,
  object: MapObjectContract,
  objectIndex: number,
  mapWidthPx: number | undefined,
  mapHeightPx: number | undefined,
  refs: MapReferenceSets,
  seenMarkers: Map<string, number>,
  spawnMarkers: MapObjectContract[],
  push: (path: string, message: string) => void,
): void {
  const path = `maps.${mapKey}.layers.objects.objects[${objectIndex}]`;
  if (!isRecord(object)) {
    push(path, 'Map object must be an object.');
    return;
  }
  const rawType = object.type ?? object.class;
  if (
    rawType !== 'spawn' &&
    rawType !== 'npc' &&
    rawType !== 'charity' &&
    rawType !== 'supplier' &&
    rawType !== 'object'
  ) {
    push(
      path,
      `Map object ${objectIndex} has invalid class/type '${String(rawType ?? '')}'.`,
    );
    return;
  }
  if (!isFiniteNumber(object.x) || !isFiniteNumber(object.y)) {
    push(path, `Map ${rawType} marker must have finite x/y coordinates.`);
  } else if (
    mapWidthPx !== undefined &&
    mapHeightPx !== undefined &&
    (object.x < 0 || object.y < 0 || object.x >= mapWidthPx || object.y >= mapHeightPx)
  ) {
    push(
      path,
      `Map ${rawType} marker at (${object.x}, ${object.y}) is outside the map bounds.`,
    );
  }
  if (!validateObjectProperties(object.properties)) {
    push(path, 'Map object properties must be an array of named values.');
  }
  const contentId = resolveContentId(object);
  if (contentId === undefined) {
    push(path, `Map ${rawType} marker is missing a nonempty contentId property.`);
    return;
  }
  const markerKey = `${rawType}:${contentId}`;
  const previousIndex = seenMarkers.get(markerKey);
  if (previousIndex !== undefined) {
    push(
      path,
      `Duplicate ${rawType} marker for contentId '${contentId}' (first seen at object ${previousIndex}).`,
    );
  } else {
    seenMarkers.set(markerKey, objectIndex);
  }

  const districtId = safeDistrictId(district);
  const districtNpcIds = safeArray<unknown>(district.npcIds);
  const districtInteractionIds = safeArray<unknown>(district.interactionIds);
  const districtCityObjectIds = safeArray<unknown>(district.cityObjectIds);

  if (rawType === 'spawn') {
    spawnMarkers.push(object);
    if (contentId !== districtId) {
      push(
        path,
        `Map '${mapKey}' spawn marker contentId '${contentId}' must match district '${districtId}'.`,
      );
    }
    return;
  }

  if (rawType === 'npc') {
    if (!refs.npcIds.has(contentId)) {
      push(path, `Map '${mapKey}' npc marker references unknown NPC '${contentId}'.`);
    } else if (!districtNpcIds.includes(contentId)) {
      push(
        path,
        `Map '${mapKey}' npc marker '${contentId}' is not listed in district '${districtId}'.npcIds.`,
      );
    }
    return;
  }

  if (rawType === 'charity') {
    if (!refs.charityIds.has(contentId)) {
      push(path, `Map '${mapKey}' charity marker references unknown charity '${contentId}'.`);
    } else if (!districtInteractionIds.includes(contentId)) {
      push(
        path,
        `Map '${mapKey}' charity marker '${contentId}' is not listed in district '${districtId}'.interactionIds.`,
      );
    }
    return;
  }

  if (rawType === 'object') {
    if (!refs.cityObjectIds.has(contentId)) {
      push(
        path,
        `Map '${mapKey}' object marker references unknown city object '${contentId}'.`,
      );
    } else if (!districtCityObjectIds.includes(contentId)) {
      push(
        path,
        `Map '${mapKey}' object marker '${contentId}' is not listed in district '${districtId}'.cityObjectIds.`,
      );
    }
    return;
  }

  if (!refs.supplierIds.has(contentId)) {
    push(path, `Map '${mapKey}' supplier marker references unknown supplier '${contentId}'.`);
  } else if (!districtInteractionIds.includes(contentId)) {
    push(
      path,
      `Map '${mapKey}' supplier marker '${contentId}' is not listed in district '${districtId}'.interactionIds.`,
    );
  }
}

function validateTilesets(
  mapKey: string,
  tilesets: readonly MapTilesetContract[] | undefined,
  push: (path: string, message: string) => void,
): void {
  const path = `maps.${mapKey}.tilesets`;
  const list = Array.isArray(tilesets) ? tilesets : [];
  if (!Array.isArray(tilesets) || list.length !== 1) {
    push(path, `Map '${mapKey}' must contain exactly one embedded tileset.`);
  }
  for (let index = 0; index < list.length; index += 1) {
    const tileset = list[index];
    if (!tileset || !isRecord(tileset)) continue;
    const tsPath = `${path}[${index}]`;
    if (tileset.source !== undefined) {
      push(
        `${tsPath}.source`,
        `External tileset source '${String(tileset.source)}' is not supported; embed the tileset.`,
      );
    }
    for (const [field, expected] of Object.entries(REQUIRED_TILESET_CONTRACT)) {
      const actual = (tileset as unknown as Record<string, unknown>)[field];
      if (actual !== expected) {
        push(
          `${tsPath}.${field}`,
          `Tileset ${field} must be ${JSON.stringify(expected)} (got ${JSON.stringify(actual)}).`,
        );
      }
    }
    const image = tileset.image;
    if (typeof image !== 'string' || image.trim().length === 0) {
      push(
        `${tsPath}.image`,
        'Tileset image must be a non-empty relative path.',
      );
    } else if (
      image.startsWith('/') ||
      image.startsWith('\\') ||
      /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(image)
    ) {
      push(
        `${tsPath}.image`,
        `Tileset image path '${image}' must be relative (no leading slash or URL scheme).`,
      );
    }
  }
}

export function validateDistrictMap(
  dataset: ContentDataset,
  district: DistrictDefinition,
  map: TiledMapContract,
  push: (path: string, message: string) => void,
): void {
  const rawDistrict = district as unknown as Record<string, unknown>;
  const mapKey =
    typeof rawDistrict.tilemapKey === 'string' ? rawDistrict.tilemapKey : '';
  const districtId = typeof rawDistrict.id === 'string' ? rawDistrict.id : '';
  const path = `maps.${mapKey}`;
  if (typeof map !== 'object' || map === null || Array.isArray(map)) {
    push(path, `Map '${mapKey}' must be an object.`);
    return;
  }
  if (map.orientation !== 'orthogonal') {
    push(`${path}.orientation`, `Map '${mapKey}' must be orthogonal.`);
  }
  if (map.infinite !== false) {
    push(`${path}.infinite`, `Map '${mapKey}' must be finite (infinite: false).`);
  }
  if (map.renderorder !== 'right-down') {
    push(`${path}.renderorder`, `Map '${mapKey}' renderorder must be 'right-down'.`);
  }
  if (map.tilewidth !== MAP_TILE_SIZE || map.tileheight !== MAP_TILE_SIZE) {
    push(
      `${path}.tilewidth`,
      `Map '${mapKey}' tile size must be ${MAP_TILE_SIZE}x${MAP_TILE_SIZE}.`,
    );
  }
  const hasDimensions =
    isInteger(map.width) && map.width > 0 && isInteger(map.height) && map.height > 0;
  if (!isInteger(map.width) || map.width <= 0) {
    push(`${path}.width`, `Map '${mapKey}' width must be a positive integer.`);
  }
  if (!isInteger(map.height) || map.height <= 0) {
    push(`${path}.height`, `Map '${mapKey}' height must be a positive integer.`);
  }
  const mapWidthPx = hasDimensions ? map.width! * MAP_TILE_SIZE : undefined;
  const mapHeightPx = hasDimensions ? map.height! * MAP_TILE_SIZE : undefined;

  const bounds = isRecord(district.bounds) ? district.bounds : undefined;
  if (bounds && mapWidthPx !== undefined && mapHeightPx !== undefined) {
    if (bounds.widthPx !== mapWidthPx || bounds.heightPx !== mapHeightPx) {
      push(
        `districts.${districtId}.bounds`,
        `District '${districtId}' bounds must match map '${mapKey}' pixel dimensions (${mapWidthPx}x${mapHeightPx}).`,
      );
    }
  }

  const layers = safeArray<MapLayerContract>(map.layers);
  if (!Array.isArray(map.layers)) {
    push(`${path}.layers`, `Map '${mapKey}' must contain a layers array.`);
  }
  if (
    layers.length !== REQUIRED_MAP_LAYER_NAMES.length ||
    REQUIRED_MAP_LAYER_NAMES.some((name, index) => {
      const layer = layers[index];
      return !isRecord(layer) || layer.name !== name;
    })
  ) {
    push(
      `${path}.layers`,
      `Map '${mapKey}' layers must be exactly ${REQUIRED_MAP_LAYER_NAMES.join(', ')} in that order.`,
    );
  }
  const findLayer = (name: string): MapLayerContract | undefined =>
    layers.find(
      (layer): layer is MapLayerContract =>
        isRecord(layer) && layer.name === name,
    );

  validateTileLayer(
    mapKey,
    'ground',
    findLayer('ground'),
    map.width,
    map.height,
    'tilelayer',
    push,
  );
  const collisionData = validateTileLayer(
    mapKey,
    'collision',
    findLayer('collision'),
    map.width,
    map.height,
    'tilelayer',
    push,
  );
  const objectsLayer = findLayer('objects');
  if (!objectsLayer) {
    push(
      `${path}.layers.objects`,
      `Map '${mapKey}' is missing required layer 'objects'.`,
    );
  } else if (objectsLayer.type !== 'objectgroup') {
    push(
      `${path}.layers.objects`,
      `Layer 'objects' must be of type 'objectgroup'.`,
    );
  }

  validateTilesets(mapKey, map.tilesets, push);

  const rawDataset = dataset as unknown as Record<string, unknown>;
  const refs: MapReferenceSets = {
    npcIds: collectContentIds(rawDataset.npcs),
    charityIds: collectContentIds(rawDataset.charities),
    supplierIds: collectContentIds(rawDataset.suppliers),
    cityObjectIds: collectContentIds(rawDataset.cityObjects),
  };
  const seenMarkers = new Map<string, number>();
  const spawnMarkers: MapObjectContract[] = [];
  const objects = safeArray<MapObjectContract>(objectsLayer?.objects);
  if (objectsLayer && !Array.isArray(objectsLayer.objects)) {
    push(
      `${path}.layers.objects.objects`,
      `Map '${mapKey}' objects layer must contain an objects array.`,
    );
  }
  for (let index = 0; index < objects.length; index += 1) {
    const object = objects[index];
    if (object === undefined) continue;
    validateObjectMarker(
      mapKey,
      district,
      object,
      index,
      mapWidthPx,
      mapHeightPx,
      refs,
      seenMarkers,
      spawnMarkers,
      push,
    );
  }

  const spawnPoint = isRecord(district.spawnPoint)
    ? (district.spawnPoint as { x?: unknown; y?: unknown })
    : undefined;
  if (spawnMarkers.length === 0) {
    push(
      `${path}.layers.objects`,
      `Map '${mapKey}' must contain exactly one spawn marker.`,
    );
  } else if (spawnMarkers.length > 1) {
    push(
      `${path}.layers.objects`,
      `Map '${mapKey}' must contain exactly one spawn marker (found ${spawnMarkers.length}).`,
    );
  } else {
    const spawn = spawnMarkers[0];
    if (
      spawn &&
      spawnPoint &&
      isFiniteNumber(spawn.x) &&
      isFiniteNumber(spawn.y) &&
      isFiniteNumber(spawnPoint.x) &&
      isFiniteNumber(spawnPoint.y) &&
      (spawn.x !== spawnPoint.x || spawn.y !== spawnPoint.y)
    ) {
      push(
        `${path}.layers.objects.spawn`,
        `Map '${mapKey}' spawn marker position must match district '${districtId}'.spawnPoint.`,
      );
    }
  }

  if (
    collisionData &&
    isInteger(map.width) &&
    isInteger(map.height) &&
    spawnPoint &&
    isFiniteNumber(spawnPoint.x) &&
    isFiniteNumber(spawnPoint.y)
  ) {
    const tileX = Math.floor(spawnPoint.x / MAP_TILE_SIZE);
    const tileY = Math.floor(spawnPoint.y / MAP_TILE_SIZE);
    if (
      tileX < 0 ||
      tileY < 0 ||
      tileX >= map.width ||
      tileY >= map.height ||
      collisionData[tileY * map.width + tileX] !== 0
    ) {
      push(
        `districts.${districtId}.spawnPoint`,
        `District '${districtId}' spawn point overlaps a solid tile or is out of bounds.`,
      );
    }
  }
}
