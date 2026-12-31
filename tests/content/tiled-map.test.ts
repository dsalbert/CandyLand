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

function loadTmj(): TiledMapContract {
  return JSON.parse(readFileSync(DOWNTOWN_TMJ_PATH, 'utf8')) as TiledMapContract;
}

function cloneTmj(): TiledMapContract {
  return JSON.parse(JSON.stringify(loadTmj())) as TiledMapContract;
}

function datasetWithMap(map: TiledMapContract): ContentDataset {
  const dataset = cloneDataset();
  dataset.maps.downtown = map;
  return dataset;
}

function mapIssues(map: TiledMapContract): string[] {
  return validateContent(datasetWithMap(map)).map(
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
      width: 20,
      height: 12,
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
    expect(layers[0]?.data).toHaveLength(20 * 12);
    expect(layers[1]?.data).toHaveLength(20 * 12);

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
    expect(map.width).toBe(20);
    expect(map.height).toBe(12);
    expect(gameContentDataset.districts[0]?.bounds).toEqual({
      widthPx: (map.width ?? 0) * TILE_SIZE,
      heightPx: (map.height ?? 0) * TILE_SIZE,
    });
    expect(gameContentDataset.districts[0]?.spawnPoint).toEqual({ x: 80, y: 96 });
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
