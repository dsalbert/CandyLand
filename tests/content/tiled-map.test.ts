import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ContentRegistry,
  interactionId,
  validateContent,
  type ContentDataset,
  type MapObjectContract,
  type TiledMapContract,
} from '@core/index';
import { gameContentDataset } from '@content/index';
import {
  TILE_SIZE,
  TILESET_COLUMNS,
  TILESET_IMAGE_SIZE,
  TILESET_KEY,
  TILESET_MARGIN,
  TILESET_SPACING,
  TILESET_TILE_COUNT,
} from '@game/world/tileset-contract';
import { cloneDataset } from '../helpers/fixtures';

const DOWNTOWN_TMJ_PATH = resolve(process.cwd(), 'public/assets/maps/downtown.tmj');
const UPTOWN_TMJ_PATH = resolve(process.cwd(), 'public/assets/maps/uptown.tmj');

function loadTmj(path = DOWNTOWN_TMJ_PATH): TiledMapContract {
  return JSON.parse(readFileSync(path, 'utf8')) as TiledMapContract;
}

function cloneTmj(path = DOWNTOWN_TMJ_PATH): TiledMapContract {
  return JSON.parse(JSON.stringify(loadTmj(path))) as TiledMapContract;
}

function datasetWithMap(map: TiledMapContract): ContentDataset {
  return datasetWithDistrictMap('downtown', map);
}

function datasetWithDistrictMap(
  mapKey: string,
  map: TiledMapContract,
): ContentDataset {
  const dataset = cloneDataset();
  dataset.maps[mapKey] = map;
  return dataset;
}

function mapIssues(
  map: TiledMapContract,
  mapKey: 'downtown' | 'uptown' = 'downtown',
): string[] {
  return validateContent(datasetWithDistrictMap(mapKey, map)).map(
    (issue) => `${issue.path}: ${issue.message}`,
  );
}

function expectMapIssue(map: TiledMapContract, pattern: RegExp): void {
  const issues = mapIssues(map);
  expect(issues.length, 'expected a map validation issue').toBeGreaterThan(0);
  expect(issues.join('\n')).toMatch(pattern);
}

function objectsOf(map: TiledMapContract): MapObjectContract[] {
  return map.layers?.find((layer) => layer.name === 'objects')?.objects ?? [];
}

function setContentId(object: MapObjectContract, contentId: string): void {
  object.properties = [{ name: 'contentId', type: 'string', value: contentId }];
}

describe('shared tileset contract constants', () => {
  it('matches the 16px 8x8 placeholder tileset geometry', () => {
    expect(TILESET_KEY).toBe('tileset-16');
    expect(TILE_SIZE).toBe(16);
    expect(TILESET_COLUMNS).toBe(8);
    expect(TILESET_TILE_COUNT).toBe(64);
    expect(TILESET_MARGIN).toBe(0);
    expect(TILESET_SPACING).toBe(0);
    expect(TILESET_IMAGE_SIZE).toBe(128);
    expect(TILESET_COLUMNS * TILE_SIZE).toBe(TILESET_IMAGE_SIZE);
    expect(TILESET_COLUMNS * TILESET_COLUMNS).toBe(TILESET_TILE_COUNT);
  });
});

describe('shipped downtown.tmj map', () => {
  it('passes content validation and matches the embedded tileset contract', () => {
    const map = loadTmj();
    expect(validateContent(datasetWithMap(map))).toEqual([]);
    expect(new ContentRegistry(datasetWithMap(map)).getDistrict('downtown' as never).id).toBe(
      'downtown',
    );

    expect(map).toMatchObject({
      type: 'map',
      orientation: 'orthogonal',
      infinite: false,
      renderorder: 'right-down',
      width: 44,
      height: 26,
      tilewidth: TILE_SIZE,
      tileheight: TILE_SIZE,
    });
    expect(map.layers?.map((layer) => layer.name)).toEqual([
      'ground',
      'collision',
      'objects',
    ]);
    const layers = map.layers ?? [];
    expect(layers[0]?.type).toBe('tilelayer');
    expect(layers[1]?.type).toBe('tilelayer');
    expect(layers[2]?.type).toBe('objectgroup');
    expect(layers[0]?.data).toHaveLength(44 * 26);
    expect(layers[1]?.data).toHaveLength(44 * 26);

    expect(map.tilesets).toHaveLength(1);
    const tileset = map.tilesets![0]!;
    expect(tileset.source).toBeUndefined();
    expect(tileset.name).toBe(TILESET_KEY);
    expect(tileset.tilewidth).toBe(TILE_SIZE);
    expect(tileset.tileheight).toBe(TILE_SIZE);
    expect(tileset.margin).toBe(TILESET_MARGIN);
    expect(tileset.spacing).toBe(TILESET_SPACING);
    expect(tileset.tilecount).toBe(TILESET_TILE_COUNT);
    expect(tileset.columns).toBe(TILESET_COLUMNS);
    expect(tileset.imagewidth).toBe(TILESET_IMAGE_SIZE);
    expect(tileset.imageheight).toBe(TILESET_IMAGE_SIZE);
    expect(tileset.image).toBe('assets/tilesets/tileset-16.png');
    expect(tileset.image?.startsWith('/')).toBe(false);
    expect(tileset.image?.includes('://')).toBe(false);

    const markers = objectsOf(map);
    expect(
      markers.map((object) => ({
        type: object.type ?? object.class,
        contentId: object.properties?.find((prop) => prop.name === 'contentId')?.value,
      })),
    ).toEqual([
      { type: 'spawn', contentId: 'downtown' },
      { type: 'npc', contentId: 'mara' },
      { type: 'supplier', contentId: 'candy-wholesaler' },
      { type: 'charity', contentId: 'city-charity' },
      { type: 'object', contentId: 'downtown-plaza-bench' },
      { type: 'object', contentId: 'downtown-park-bench' },
      { type: 'object', contentId: 'downtown-plaza-fountain' },
      { type: 'object', contentId: 'downtown-plaza-clock' },
      { type: 'building', contentId: 'downtown-sweet-spot' },
      { type: 'building', contentId: 'downtown-civic-hall' },
    ]);
  });

  it('matches the runtime dataset layers, markers, and bounds', () => {
    const map = loadTmj();
    const datasetMap = gameContentDataset.maps.downtown!;
    for (const layerName of ['ground', 'collision'] as const) {
      expect(map.layers?.find((layer) => layer.name === layerName)?.data).toEqual(
        datasetMap.layers?.find((layer) => layer.name === layerName)?.data,
      );
    }
    expect(objectsOf(map).map((object) => ({
      name: object.name,
      type: object.type ?? object.class,
      x: object.x,
      y: object.y,
      contentId: object.properties?.find((prop) => prop.name === 'contentId')?.value,
    }))).toEqual(
      (datasetMap.layers?.find((layer) => layer.name === 'objects')?.objects ?? []).map(
        (object) => ({
          name: object.name,
          type: object.type ?? object.class,
          x: object.x,
          y: object.y,
          contentId: object.properties?.find((prop) => prop.name === 'contentId')?.value,
        }),
      ),
    );
    expect(map.width).toBe(44);
    expect(map.height).toBe(26);
    expect(gameContentDataset.districts[0]?.bounds).toEqual({
      widthPx: (map.width ?? 0) * TILE_SIZE,
      heightPx: (map.height ?? 0) * TILE_SIZE,
    });
    expect(gameContentDataset.districts[0]?.spawnPoint).toEqual({ x: 80, y: 96 });
  });
});

describe('shipped uptown.tmj map and two-district validation', () => {
  it('validates both shipped maps together against the dataset contracts', () => {
    const downtownMap = loadTmj(DOWNTOWN_TMJ_PATH);
    const uptownMap = loadTmj(UPTOWN_TMJ_PATH);
    const dataset = cloneDataset();
    dataset.maps.downtown = downtownMap;
    dataset.maps.uptown = uptownMap;
    expect(validateContent(dataset)).toEqual([]);
    const registry = new ContentRegistry(dataset);
    expect(registry.listDistricts().map((district) => district.id)).toEqual([
      'downtown',
      'uptown',
    ]);

    for (const [mapKey, map] of [
      ['downtown', downtownMap],
      ['uptown', uptownMap],
    ] as const) {
      const datasetMap = gameContentDataset.maps[mapKey]!;
      for (const layerName of ['ground', 'collision'] as const) {
        expect(
          map.layers?.find((layer) => layer.name === layerName)?.data,
          `${mapKey}.${layerName}`,
        ).toEqual(
          datasetMap.layers?.find((layer) => layer.name === layerName)?.data,
        );
      }
      expect(
        objectsOf(map).map((object) => ({
          name: object.name,
          type: object.type ?? object.class,
          x: object.x,
          y: object.y,
          contentId: object.properties?.find((prop) => prop.name === 'contentId')
            ?.value,
        })),
        `${mapKey}.objects`,
      ).toEqual(
        (datasetMap.layers?.find((layer) => layer.name === 'objects')?.objects ?? []).map(
          (object) => ({
            name: object.name,
            type: object.type ?? object.class,
            x: object.x,
            y: object.y,
            contentId: object.properties?.find((prop) => prop.name === 'contentId')
              ?.value,
          }),
        ),
      );
      expect(map.tilesets).toEqual(datasetMap.tilesets);
    }

    const uptown = gameContentDataset.districts.find(
      (district) => district.id === 'uptown',
    )!;
    expect(uptown.bounds).toEqual({
      widthPx: (uptownMap.width ?? 0) * TILE_SIZE,
      heightPx: (uptownMap.height ?? 0) * TILE_SIZE,
    });
    expect(uptown.spawnPoint).toEqual({ x: 96, y: 112 });
  });

  it('passes uptown map contract, embedded tileset, markers, and walkability', () => {
    const map = loadTmj(UPTOWN_TMJ_PATH);
    expect(validateContent(datasetWithDistrictMap('uptown', map))).toEqual([]);
    expect(map).toMatchObject({
      type: 'map',
      orientation: 'orthogonal',
      infinite: false,
      renderorder: 'right-down',
      width: 52,
      height: 30,
      tilewidth: TILE_SIZE,
      tileheight: TILE_SIZE,
    });
    expect(map.layers?.map((layer) => layer.name)).toEqual([
      'ground',
      'collision',
      'objects',
    ]);
    expect(map.layers?.[0]?.data).toHaveLength(52 * 30);
    expect(map.layers?.[1]?.data).toHaveLength(52 * 30);
    expect(map.tilesets).toHaveLength(1);
    const tileset = map.tilesets![0]!;
    expect(tileset.source).toBeUndefined();
    expect(tileset.name).toBe(TILESET_KEY);
    expect(tileset.tilewidth).toBe(TILE_SIZE);
    expect(tileset.tileheight).toBe(TILE_SIZE);
    expect(tileset.margin).toBe(TILESET_MARGIN);
    expect(tileset.spacing).toBe(TILESET_SPACING);
    expect(tileset.tilecount).toBe(TILESET_TILE_COUNT);
    expect(tileset.columns).toBe(TILESET_COLUMNS);
    expect(tileset.imagewidth).toBe(TILESET_IMAGE_SIZE);
    expect(tileset.imageheight).toBe(TILESET_IMAGE_SIZE);
    expect(tileset.image).toBe('assets/tilesets/tileset-16.png');
    expect(
      objectsOf(map).map((object) => ({
        type: object.type ?? object.class,
        contentId: object.properties?.find((prop) => prop.name === 'contentId')?.value,
      })),
    ).toEqual([
      { type: 'spawn', contentId: 'uptown' },
      { type: 'npc', contentId: 'jules' },
      { type: 'supplier', contentId: 'uptown-supplier' },
      { type: 'charity', contentId: 'uptown-charity' },
      { type: 'object', contentId: 'uptown-garden-bench' },
      { type: 'object', contentId: 'uptown-pond-bench' },
      { type: 'object', contentId: 'uptown-garden-fountain' },
      { type: 'object', contentId: 'uptown-civic-clock' },
      { type: 'building', contentId: 'uptown-confectionery' },
      { type: 'building', contentId: 'uptown-marble-gallery' },
    ]);

    const registry = new ContentRegistry(datasetWithDistrictMap('uptown', map));
    const district = registry.getDistrict('uptown' as never);
    expect(district.bounds).toEqual({ widthPx: 832, heightPx: 480 });
    expect(registry.isWalkable(district.id, district.spawnPoint.x, district.spawnPoint.y)).toBe(
      true,
    );
    expect(registry.isWalkable(district.id, 1 * TILE_SIZE + 8, 1 * TILE_SIZE + 8)).toBe(
      false,
    );
    expect(registry.isWalkable(district.id, 22 * TILE_SIZE + 8, 12 * TILE_SIZE + 8)).toBe(
      false,
    );
    expect(registry.isWalkable(district.id, -1, 10)).toBe(false);
    expect(registry.isWalkable(district.id, 832, 10)).toBe(false);
    expect(registry.isWalkable(district.id, 10, 480)).toBe(false);
  });

  it('rejects uptown missing/reordered layers, external tilesets, and bad metadata', () => {
    const missingGround = cloneTmj(UPTOWN_TMJ_PATH);
    missingGround.layers = missingGround.layers?.filter(
      (layer) => layer.name !== 'ground',
    );
    expect(mapIssues(missingGround, 'uptown').join('\n')).toMatch(
      /Map 'uptown' (missing required layer 'ground'|layers must be exactly)/,
    );

    const missingCollision = cloneTmj(UPTOWN_TMJ_PATH);
    missingCollision.layers = missingCollision.layers?.filter(
      (layer) => layer.name !== 'collision',
    );
    expect(mapIssues(missingCollision, 'uptown').join('\n')).toMatch(/collision/);

    const missingObjects = cloneTmj(UPTOWN_TMJ_PATH);
    missingObjects.layers = missingObjects.layers?.filter(
      (layer) => layer.name !== 'objects',
    );
    expect(mapIssues(missingObjects, 'uptown').join('\n')).toMatch(/objects/);

    const external = cloneTmj(UPTOWN_TMJ_PATH);
    external.tilesets![0]!.source = 'tileset-16.tsx';
    expect(mapIssues(external, 'uptown').join('\n')).toMatch(/External tileset source/);

    const wrongName = cloneTmj(UPTOWN_TMJ_PATH);
    wrongName.tilesets![0]!.name = 'wrong-tileset';
    expect(mapIssues(wrongName, 'uptown').join('\n')).toMatch(/Tileset name must be "tileset-16"/);

    const wrongColumns = cloneTmj(UPTOWN_TMJ_PATH);
    wrongColumns.tilesets![0]!.columns = 4;
    expect(mapIssues(wrongColumns, 'uptown').join('\n')).toMatch(/Tileset columns must be 8/);

    const wrongTile = cloneTmj(UPTOWN_TMJ_PATH);
    wrongTile.tilewidth = 32;
    expect(mapIssues(wrongTile, 'uptown').join('\n')).toMatch(/tile size must be 16x16/);

    const wrongSize = cloneTmj(UPTOWN_TMJ_PATH);
    wrongSize.width = 20;
    const wrongSizeIssues = mapIssues(wrongSize, 'uptown').join('\n');
    expect(wrongSizeIssues).toMatch(/maps\.uptown|District 'uptown'/);
    expect(wrongSizeIssues).toMatch(/width must match|bounds must match/);
  });

  it('rejects uptown invalid marker classes, contentIds, bounds, and spawn overlap', () => {
    const badClass = cloneTmj(UPTOWN_TMJ_PATH);
    objectsOf(badClass)[1]!.type = 'enemy';
    expect(mapIssues(badClass, 'uptown').join('\n')).toMatch(/invalid class\/type 'enemy'/);

    const badNpc = cloneTmj(UPTOWN_TMJ_PATH);
    setContentId(objectsOf(badNpc)[1]!, 'ghost-npc');
    const badNpcIssues = mapIssues(badNpc, 'uptown').join('\n');
    expect(badNpcIssues).toMatch(/Map 'uptown' npc marker references unknown NPC 'ghost-npc'/);

    const badSupplier = cloneTmj(UPTOWN_TMJ_PATH);
    setContentId(objectsOf(badSupplier)[2]!, 'ghost-supplier');
    expect(mapIssues(badSupplier, 'uptown').join('\n')).toMatch(
      /Map 'uptown' supplier marker references unknown supplier 'ghost-supplier'/,
    );

    const badCharity = cloneTmj(UPTOWN_TMJ_PATH);
    setContentId(objectsOf(badCharity)[3]!, 'ghost-charity');
    expect(mapIssues(badCharity, 'uptown').join('\n')).toMatch(
      /Map 'uptown' charity marker references unknown charity 'ghost-charity'/,
    );

    const badSpawnId = cloneTmj(UPTOWN_TMJ_PATH);
    setContentId(objectsOf(badSpawnId)[0]!, 'downtown');
    expect(mapIssues(badSpawnId, 'uptown').join('\n')).toMatch(
      /Map 'uptown' spawn marker contentId 'downtown' must match district 'uptown'/,
    );

    const outsideWidth = cloneTmj(UPTOWN_TMJ_PATH);
    objectsOf(outsideWidth)[1]!.x = 832;
    expect(mapIssues(outsideWidth, 'uptown').join('\n')).toMatch(
      /Map npc marker at \(832, 112\) is outside the map bounds/,
    );

    const outsideHeight = cloneTmj(UPTOWN_TMJ_PATH);
    objectsOf(outsideHeight)[3]!.y = 480;
    expect(mapIssues(outsideHeight, 'uptown').join('\n')).toMatch(
      /Map charity marker at \(224, 480\) is outside the map bounds/,
    );

    const negative = cloneTmj(UPTOWN_TMJ_PATH);
    objectsOf(negative)[2]!.x = -1;
    expect(mapIssues(negative, 'uptown').join('\n')).toMatch(
      /Map supplier marker at \(-1, 112\) is outside the map bounds/,
    );

    const solidSpawn = cloneTmj(UPTOWN_TMJ_PATH);
    const dataset = datasetWithDistrictMap('uptown', solidSpawn);
    dataset.districts.find((district) => district.id === 'uptown')!.spawnPoint = {
      x: 24,
      y: 24,
    };
    const solidIssues = validateContent(dataset).map((issue) => `${issue.path}: ${issue.message}`).join('\n');
    expect(solidIssues).toMatch(/spawn point overlaps a solid tile/);
  });
});

describe('expanded city maps: buildings, landmarks, and connectivity', () => {
  it('makes both districts 4-5x larger by area than the original maps', () => {
    const downtown = loadTmj(DOWNTOWN_TMJ_PATH);
    const uptown = loadTmj(UPTOWN_TMJ_PATH);
    const downtownRatio = ((downtown.width ?? 0) * (downtown.height ?? 0)) / (20 * 12);
    const uptownRatio = ((uptown.width ?? 0) * (uptown.height ?? 0)) / (24 * 14);
    expect(downtownRatio).toBeGreaterThanOrEqual(4);
    expect(downtownRatio).toBeLessThanOrEqual(5);
    expect(uptownRatio).toBeGreaterThanOrEqual(4);
    expect(uptownRatio).toBeLessThanOrEqual(5);
  });

  it('includes buildings, roads, parks, plazas, and props in both district tilesets', () => {
    const sharedFeatures = [1, 2, 17, 18, 19, 20, 23, 24];
    const downtown = loadTmj(DOWNTOWN_TMJ_PATH);
    const uptown = loadTmj(UPTOWN_TMJ_PATH);
    for (const [name, map] of [
      ['downtown', downtown],
      ['uptown', uptown],
    ] as const) {
      const ground = map.layers?.find((layer) => layer.name === 'ground')?.data ?? [];
      const collision = map.layers?.find((layer) => layer.name === 'collision')?.data ?? [];
      const distinctGround = new Set(ground);
      const solidTiles = collision.filter((value) => value !== 0).length;
      expect(distinctGround.size, `${name} ground tile variety`).toBeGreaterThanOrEqual(30);
      for (const gid of sharedFeatures) {
        expect(distinctGround.has(gid), `${name} contains tile GID ${gid}`).toBe(true);
      }
      expect(solidTiles, `${name} solid tile count`).toBeGreaterThan(200);
      expect(solidTiles / ground.length, `${name} solid tile ratio`).toBeGreaterThan(0.2);
      expect(solidTiles / ground.length, `${name} solid tile ratio`).toBeLessThan(0.4);
    }
    const downtownGround =
      downtown.layers?.find((layer) => layer.name === 'ground')?.data ?? [];
    for (const landmark of [16, 33, 34, 38, 41, 42, 43, 49, 51, 54]) {
      expect(new Set(downtownGround).has(landmark), `downtown landmark GID ${landmark}`).toBe(
        true,
      );
    }
    const uptownGround =
      uptown.layers?.find((layer) => layer.name === 'ground')?.data ?? [];
    for (const landmark of [16, 33, 34, 38, 41, 42, 43, 44, 47, 48, 49, 59]) {
      expect(new Set(uptownGround).has(landmark), `uptown landmark GID ${landmark}`).toBe(true);
    }
  });

  it('keeps every walkable tile and marker reachable from the spawn', () => {
    for (const path of [DOWNTOWN_TMJ_PATH, UPTOWN_TMJ_PATH]) {
      const map = loadTmj(path);
      const width = map.width ?? 0;
      const height = map.height ?? 0;
      const collision =
        map.layers?.find((layer) => layer.name === 'collision')?.data ?? [];
      const markers = objectsOf(map);
      const spawn = markers.find((marker) => (marker.type ?? marker.class) === 'spawn');
      expect(spawn).toBeDefined();
      const startX = Math.floor((spawn?.x ?? 0) / TILE_SIZE);
      const startY = Math.floor((spawn?.y ?? 0) / TILE_SIZE);
      const seen = new Set<number>([startY * width + startX]);
      const queue: Array<[number, number]> = [[startX, startY]];
      while (queue.length > 0) {
        const [x, y] = queue.shift()!;
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const index = ny * width + nx;
          if (seen.has(index) || collision[index] !== 0) continue;
          seen.add(index);
          queue.push([nx, ny]);
        }
      }
      const walkableCount = collision.filter((value) => value === 0).length;
      expect(seen.size, `${path} connected walkable tiles`).toBe(walkableCount);
      for (const marker of markers) {
        const tileX = Math.floor((marker.x ?? 0) / TILE_SIZE);
        const tileY = Math.floor((marker.y ?? 0) / TILE_SIZE);
        const markerType = marker.type ?? marker.class;
        if (markerType === 'object') {
          const adjacentReachable = (
            [
              [tileX + 1, tileY],
              [tileX - 1, tileY],
              [tileX, tileY + 1],
              [tileX, tileY - 1],
            ] as Array<[number, number]>
          ).some(([nx, ny]) => seen.has(ny * width + nx));
          expect(
            adjacentReachable,
            `${path} object marker ${String(marker.name)} has a reachable adjacent tile`,
          ).toBe(true);
        } else {
          expect(
            seen.has(tileY * width + tileX),
            `${path} marker ${String(marker.name)} is reachable`,
          ).toBe(true);
        }
      }
    }
  });
});

describe('Tiled map contract validation from downtown.tmj', () => {
  it('rejects missing or reordered required layers', () => {
    const missingGround = cloneTmj();
    missingGround.layers = missingGround.layers?.filter((layer) => layer.name !== 'ground');
    expectMapIssue(missingGround, /missing required layer 'ground'|layers must be exactly/);

    const missingCollision = cloneTmj();
    missingCollision.layers = missingCollision.layers?.filter(
      (layer) => layer.name !== 'collision',
    );
    expectMapIssue(missingCollision, /missing required layer 'collision'|layers must be exactly/);

    const missingObjects = cloneTmj();
    missingObjects.layers = missingObjects.layers?.filter((layer) => layer.name !== 'objects');
    expectMapIssue(missingObjects, /missing required layer 'objects'|layers must be exactly/);
  });

  it('rejects external .tsx tileset sources', () => {
    const map = cloneTmj();
    const tileset = map.tilesets![0]!;
    tileset.source = 'tileset-16.tsx';
    expectMapIssue(map, /External tileset source 'tileset-16\.tsx' is not supported/);
  });

  it('rejects wrong tile size, tileset metadata, and map metadata', () => {
    const wrongMapTile = cloneTmj();
    wrongMapTile.tilewidth = 32;
    expectMapIssue(wrongMapTile, /tile size must be 16x16/);

    const wrongTilesetTile = cloneTmj();
    wrongTilesetTile.tilesets![0]!.tileheight = 32;
    expectMapIssue(wrongTilesetTile, /Tileset tileheight must be 16/);

    const wrongName = cloneTmj();
    wrongName.tilesets![0]!.name = 'other-tileset';
    expectMapIssue(wrongName, /Tileset name must be "tileset-16"/);

    const wrongColumns = cloneTmj();
    wrongColumns.tilesets![0]!.columns = 4;
    expectMapIssue(wrongColumns, /Tileset columns must be 8/);

    const wrongCount = cloneTmj();
    wrongCount.tilesets![0]!.tilecount = 32;
    expectMapIssue(wrongCount, /Tileset tilecount must be 64/);

    const wrongMargin = cloneTmj();
    wrongMargin.tilesets![0]!.margin = 4;
    expectMapIssue(wrongMargin, /Tileset margin must be 0/);

    const wrongSpacing = cloneTmj();
    wrongSpacing.tilesets![0]!.spacing = 2;
    expectMapIssue(wrongSpacing, /Tileset spacing must be 0/);

    const wrongImageWidth = cloneTmj();
    wrongImageWidth.tilesets![0]!.imagewidth = 64;
    expectMapIssue(wrongImageWidth, /Tileset imagewidth must be 128/);

    const wrongImageHeight = cloneTmj();
    wrongImageHeight.tilesets![0]!.imageheight = 256;
    expectMapIssue(wrongImageHeight, /Tileset imageheight must be 128/);

    const missingImage = cloneTmj();
    delete missingImage.tilesets![0]!.image;
    expectMapIssue(missingImage, /Tileset image must be a non-empty relative path/);

    const emptyImage = cloneTmj();
    emptyImage.tilesets![0]!.image = '   ';
    expectMapIssue(emptyImage, /Tileset image must be a non-empty relative path/);

    const absoluteImage = cloneTmj();
    absoluteImage.tilesets![0]!.image = '/assets/tilesets/tileset-16.png';
    expectMapIssue(absoluteImage, /must be relative \(no leading slash or URL scheme\)/);

    const httpImage = cloneTmj();
    httpImage.tilesets![0]!.image = 'https://example.com/tileset-16.png';
    expectMapIssue(httpImage, /must be relative \(no leading slash or URL scheme\)/);

    const fileImage = cloneTmj();
    fileImage.tilesets![0]!.image = 'file:///tmp/tileset-16.png';
    expectMapIssue(fileImage, /must be relative \(no leading slash or URL scheme\)/);

    const twoTilesets = cloneTmj();
    twoTilesets.tilesets = [...twoTilesets.tilesets!, ...twoTilesets.tilesets!];
    expectMapIssue(twoTilesets, /must contain exactly one embedded tileset/);
  });

  it('validates object type before class when both fields conflict', () => {
    const conflict = cloneTmj();
    const marker = objectsOf(conflict)[1]!;
    marker.type = 'npc';
    marker.class = 'supplier';
    expect(validateContent(datasetWithMap(conflict))).toEqual([]);

    const reverse = cloneTmj();
    const reverseMarker = objectsOf(reverse)[1]!;
    reverseMarker.type = 'supplier';
    reverseMarker.class = 'npc';
    expectMapIssue(reverse, /unknown supplier 'mara'/);
  });

  it('rejects invalid object classes and missing contentId properties', () => {
    const invalidClass = cloneTmj();
    objectsOf(invalidClass)[1]!.type = 'enemy';
    expectMapIssue(invalidClass, /invalid class\/type 'enemy'/);

    const missingContentId = cloneTmj();
    delete objectsOf(missingContentId)[1]!.properties;
    expectMapIssue(missingContentId, /missing a nonempty contentId/);
  });

  it('rejects bad contentId references and spawn mismatches', () => {
    const badNpc = cloneTmj();
    setContentId(objectsOf(badNpc)[1]!, 'ghost-npc');
    const npcIssues = mapIssues(badNpc).join('\n');
    expect(npcIssues).toMatch(/unknown NPC 'ghost-npc'/);

    const badSupplier = cloneTmj();
    setContentId(objectsOf(badSupplier)[2]!, 'ghost-supplier');
    expectMapIssue(badSupplier, /unknown supplier 'ghost-supplier'/);

    const badCharity = cloneTmj();
    setContentId(objectsOf(badCharity)[3]!, 'ghost-charity');
    expectMapIssue(badCharity, /unknown charity 'ghost-charity'/);

    const badSpawn = cloneTmj();
    setContentId(objectsOf(badSpawn)[0]!, 'uptown');
    expectMapIssue(badSpawn, /spawn marker contentId 'uptown' must match district 'downtown'/);

    const duplicateSpawn = cloneTmj();
    objectsOf(duplicateSpawn).push({
      id: 99,
      name: 'spawn-2',
      type: 'spawn',
      x: 80,
      y: 96,
      properties: [{ name: 'contentId', type: 'string', value: 'downtown' }],
    });
    expectMapIssue(duplicateSpawn, /exactly one spawn marker/);
  });
});

describe('collision and spawn walkability from the validated map', () => {
  it('blocks solid tiles/out-of-bounds and allows the spawn point', () => {
    const map = loadTmj();
    const dataset = datasetWithMap(map);
    const registry = new ContentRegistry(dataset);
    const district = registry.getDistrict('downtown' as never);

    expect(registry.isWalkable(district.id, district.spawnPoint.x, district.spawnPoint.y)).toBe(
      true,
    );
    // Solid collision tiles at tile (1,1) and (18,10) -> pixel centers.
    expect(registry.isWalkable(district.id, 1 * TILE_SIZE + 8, 1 * TILE_SIZE + 8)).toBe(false);
    expect(registry.isWalkable(district.id, 18 * TILE_SIZE + 8, 10 * TILE_SIZE + 8)).toBe(
      false,
    );
    expect(registry.isWalkable(district.id, 100, 120)).toBe(true);
    expect(registry.isWalkable(district.id, -1, 10)).toBe(false);
    expect(registry.isWalkable(district.id, district.bounds.widthPx, 10)).toBe(false);
    expect(registry.isWalkable(district.id, 10, district.bounds.heightPx)).toBe(false);
  });

  it('keeps supplier and charity marker IDs in the validated content namespace', () => {
    const map = loadTmj();
    const registry = new ContentRegistry(datasetWithMap(map));
    expect(registry.getSupplier(interactionId('candy-wholesaler')).name).toBe(
      'Candy Wholesaler',
    );
    expect(registry.getCharity(interactionId('city-charity')).name).toBe('City Charity');
  });
});
