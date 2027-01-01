import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ContentRegistry,
  buildingId,
  districtId,
  validateContent,
  type BuildingDefinition,
  type ContentDataset,
  type MapObjectContract,
  type TiledMapContract,
} from '@core/index';
import {
  CONTENT_VERSION,
  createGameContentRegistry,
  gameContentDataset,
} from '@content/index';
import { cloneDataset } from '../helpers/fixtures';

function issuesOf(dataset: ContentDataset): string[] {
  return validateContent(dataset).map((issue) => `${issue.path}: ${issue.message}`);
}

function loadMap(name: string): TiledMapContract {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), `public/assets/maps/${name}.tmj`), 'utf8'),
  ) as TiledMapContract;
}

function objectsOf(map: TiledMapContract): MapObjectContract[] {
  return map.layers?.find((layer) => layer.name === 'objects')?.objects ?? [];
}

function buildingMarker(
  map: TiledMapContract,
  contentId: string,
): MapObjectContract | undefined {
  return objectsOf(map).find(
    (object) =>
      (object.type ?? object.class) === 'building' &&
      object.properties?.some(
        (property) => property.name === 'contentId' && property.value === contentId,
      ),
  );
}

function collisionOf(map: TiledMapContract): number[] {
  return map.layers?.find((layer) => layer.name === 'collision')?.data ?? [];
}

function mutateBuilding(
  id: string,
  mutate: (building: BuildingDefinition) => void,
): ContentDataset {
  const dataset = cloneDataset();
  const building = dataset.buildings.find((entry) => entry.id === id);
  if (!building) throw new Error(`Missing building ${id}`);
  mutate(building);
  return dataset;
}

describe('shipped enterable buildings and interiors', () => {
  it('defines four buildings with district membership and registry accessors', () => {
    expect(CONTENT_VERSION).toBe('1.7.0');
    expect(validateContent(gameContentDataset)).toEqual([]);
    const content = createGameContentRegistry();
    expect(content.listBuildings().map((building) => building.id)).toEqual([
      'downtown-sweet-spot',
      'downtown-civic-hall',
      'uptown-confectionery',
      'uptown-marble-gallery',
    ]);
    expect(content.hasBuilding('downtown-sweet-spot')).toBe(true);
    expect(content.hasBuilding('ghost-building')).toBe(false);
    expect(content.getBuilding(buildingId('downtown-sweet-spot'))).toMatchObject({
      name: 'Sweet Spot Candy Shop',
      districtId: 'downtown',
      exteriorPosition: { x: 104, y: 88 },
      interiorTilemapKey: 'sweet-spot-candy-shop-interior',
      interiorSpawn: { x: 88, y: 56 },
      interiorExit: { x: 88, y: 88 },
      prompt: 'E: Enter Sweet Spot Candy Shop',
    });
    expect(content.getBuilding(buildingId('uptown-marble-gallery'))).toMatchObject({
      name: 'Uptown Marble Gallery',
      districtId: 'uptown',
      interiorBounds: { widthPx: 192, heightPx: 112 },
    });
    expect(content.getDistrict(districtId('downtown')).buildingIds).toEqual([
      'downtown-sweet-spot',
      'downtown-civic-hall',
    ]);
    expect(content.getDistrict(districtId('uptown')).buildingIds).toEqual([
      'uptown-confectionery',
      'uptown-marble-gallery',
    ]);
    for (const building of content.listBuildings()) {
      expect(building.prompt.startsWith('E: Enter ')).toBe(true);
      expect(building.exitPrompt.startsWith('E: Exit to ')).toBe(true);
      expect(building.description.length).toBeGreaterThan(20);
      expect(content.isWalkableInBuilding(building.id, building.interiorSpawn.x, building.interiorSpawn.y)).toBe(true);
      expect(content.isWalkableInBuilding(building.id, building.interiorExit.x, building.interiorExit.y)).toBe(true);
      expect(content.isWalkableInBuilding(building.id, 8, 8)).toBe(false);
      expect(content.isWalkableInBuilding(building.id, 9999, 8)).toBe(false);
    }
  });

  it('generates interior .tmj maps that match dataset contracts with walkable rooms', () => {
    const content = createGameContentRegistry();
    const visitedCount = new Map<string, number>();
    for (const building of content.listBuildings()) {
      const tmj = loadMap(building.interiorTilemapKey);
      const contract = gameContentDataset.maps[building.interiorTilemapKey]!;
      expect(contract).toBeDefined();
      for (const layerName of ['ground', 'collision']) {
        expect(
          tmj.layers?.find((layer) => layer.name === layerName)?.data,
        ).toEqual(contract.layers?.find((layer) => layer.name === layerName)?.data);
      }
      expect(objectsOf(tmj)).toEqual([]);
      expect(tmj.width).toBe(building.interiorBounds.widthPx / 16);
      expect(tmj.height).toBe(building.interiorBounds.heightPx / 16);
      const collisions = collisionOf(tmj);
      const walkable = (x: number, y: number): boolean => {
        const tileX = Math.floor(x / 16);
        const tileY = Math.floor(y / 16);
        return (collisions[tileY * (tmj.width ?? 0) + tileX] ?? 1) === 0;
      };
      expect(walkable(building.interiorSpawn.x, building.interiorSpawn.y)).toBe(true);
      expect(walkable(building.interiorExit.x, building.interiorExit.y)).toBe(true);
      expect(walkable(8, 8)).toBe(false);
      const floorTiles = (tmj.layers?.find((layer) => layer.name === 'ground')?.data ?? [])
        .slice(0, 1);
      expect(floorTiles.length).toBe(1);
      expect(collisions.some((value) => value !== 0)).toBe(true);
      visitedCount.set(building.id, 1);
    }
    expect(visitedCount.size).toBe(4);
  });

  it('places building markers at exterior positions on walkable tiles', () => {
    const content = createGameContentRegistry();
    const downtown = loadMap('downtown');
    const uptown = loadMap('uptown');
    expect(
      objectsOf(downtown)
        .filter((object) => (object.type ?? object.class) === 'building')
        .map((object) => ({
          contentId: object.properties?.find((prop) => prop.name === 'contentId')?.value,
          x: object.x,
          y: object.y,
        })),
    ).toEqual([
      { contentId: 'downtown-sweet-spot', x: 104, y: 88 },
      { contentId: 'downtown-civic-hall', x: 600, y: 360 },
    ]);
    expect(
      objectsOf(uptown)
        .filter((object) => (object.type ?? object.class) === 'building')
        .map((object) => ({
          contentId: object.properties?.find((prop) => prop.name === 'contentId')?.value,
          x: object.x,
          y: object.y,
        })),
    ).toEqual([
      { contentId: 'uptown-confectionery', x: 488, y: 264 },
      { contentId: 'uptown-marble-gallery', x: 72, y: 424 },
    ]);
    for (const building of content.listBuildings()) {
      const map = loadMap(building.districtId);
      const marker = buildingMarker(map, building.id);
      expect(marker).toBeDefined();
      expect(marker).toMatchObject({
        x: building.exteriorPosition.x,
        y: building.exteriorPosition.y,
      });
      expect(
        content.isWalkable(
          building.districtId,
          building.exteriorPosition.x,
          building.exteriorPosition.y,
        ),
      ).toBe(true);
    }
  });

  it('rejects invalid building definitions, district membership, markers, and interior maps', () => {
    const duplicate = cloneDataset();
    duplicate.buildings.push({ ...duplicate.buildings[0]! });
    expect(issuesOf(duplicate).join('\n')).toMatch(/Duplicate building id/);

    for (const field of [
      'name',
      'prompt',
      'description',
      'exitPrompt',
      'interiorTilemapKey',
    ] as const) {
      const dataset = mutateBuilding('downtown-sweet-spot', (building) => {
        building[field] = '';
      });
      expect(issuesOf(dataset).join('\n'), field).toMatch(
        new RegExp(`buildings\\.downtown-sweet-spot\\.${field}`),
      );
    }

    const unknownDistrict = mutateBuilding('downtown-sweet-spot', (building) => {
      building.districtId = districtId('ghost-district');
    });
    expect(issuesOf(unknownDistrict).join('\n')).toMatch(
      /references unknown district 'ghost-district'/,
    );

    const badBounds = mutateBuilding('downtown-sweet-spot', (building) => {
      building.interiorBounds = { widthPx: 0, heightPx: 112 };
    });
    expect(issuesOf(badBounds).join('\n')).toMatch(
      /buildings\.downtown-sweet-spot\.interiorBounds\.widthPx/,
    );

    const nonFinite = mutateBuilding('downtown-sweet-spot', (building) => {
      building.exteriorPosition = { x: Number.NaN, y: 88 };
    });
    expect(issuesOf(nonFinite).join('\n')).toMatch(
      /Building exteriorPosition must have finite x\/y coordinates/,
    );

    const missingMap = cloneDataset();
    delete missingMap.maps['sweet-spot-candy-shop-interior'];
    expect(issuesOf(missingMap).join('\n')).toMatch(
      /references missing interior map 'sweet-spot-candy-shop-interior'/,
    );

    const unknownReference = cloneDataset();
    unknownReference.districts[0]!.buildingIds.push(buildingId('ghost-building'));
    expect(issuesOf(unknownReference).join('\n')).toMatch(
      /references unknown building 'ghost-building'/,
    );

    const duplicateReference = cloneDataset();
    duplicateReference.districts[0]!.buildingIds.push(
      buildingId('downtown-sweet-spot'),
    );
    expect(issuesOf(duplicateReference).join('\n')).toMatch(
      /lists duplicate building 'downtown-sweet-spot'/,
    );

    const wrongDistrictReference = cloneDataset();
    wrongDistrictReference.districts[0]!.buildingIds.push(
      buildingId('uptown-confectionery'),
    );
    expect(issuesOf(wrongDistrictReference).join('\n')).toMatch(
      /belongs to district 'uptown'/,
    );

    const missingListing = cloneDataset();
    missingListing.districts[0]!.buildingIds = missingListing.districts[0]!.buildingIds.filter(
      (id) => id !== buildingId('downtown-sweet-spot'),
    );
    expect(issuesOf(missingListing).join('\n')).toMatch(
      /must be listed in district 'downtown'\.buildingIds/,
    );

    const missingDistrictList = cloneDataset();
    delete (missingDistrictList.districts[0] as unknown as { buildingIds?: unknown })
      .buildingIds;
    expect(issuesOf(missingDistrictList).join('\n')).toMatch(
      /District buildingIds must be an array/,
    );

    const missingBuildingsArray = cloneDataset();
    delete (missingBuildingsArray as unknown as { buildings?: unknown }).buildings;
    expect(issuesOf(missingBuildingsArray).join('\n')).toMatch(
      /buildings must be an array/,
    );

    const downtown = loadMap('downtown');

    const makeMarkerDataset = (
      mutate: (map: TiledMapContract) => void,
    ): ContentDataset => {
      const dataset = cloneDataset();
      const map = JSON.parse(JSON.stringify(downtown)) as TiledMapContract;
      mutate(map);
      dataset.maps.downtown = map;
      return dataset;
    };

    expect(
      issuesOf(
        makeMarkerDataset((map) => {
          const marker = buildingMarker(map, 'downtown-sweet-spot')!;
          marker.properties = [
            { name: 'contentId', type: 'string', value: 'ghost-building' },
          ];
        }),
      ).join('\n'),
    ).toMatch(/building marker references unknown building 'ghost-building'/);

    expect(
      issuesOf(
        makeMarkerDataset((map) => {
          const marker = buildingMarker(map, 'downtown-sweet-spot')!;
          marker.properties = [
            { name: 'contentId', type: 'string', value: 'uptown-confectionery' },
          ];
        }),
      ).join('\n'),
    ).toMatch(/building marker 'uptown-confectionery' is not listed/);

    expect(
      issuesOf(
        makeMarkerDataset((map) => {
          delete buildingMarker(map, 'downtown-sweet-spot')!.properties;
        }),
      ).join('\n'),
    ).toMatch(/building marker is missing a nonempty contentId property/);

    expect(
      issuesOf(
        makeMarkerDataset((map) => {
          const marker = buildingMarker(map, 'downtown-sweet-spot')!;
          objectsOf(map).push({ ...marker, id: 999 });
        }),
      ).join('\n'),
    ).toMatch(/Duplicate building marker for contentId 'downtown-sweet-spot'/);

    expect(
      issuesOf(
        makeMarkerDataset((map) => {
          buildingMarker(map, 'downtown-sweet-spot')!.x = 99999;
        }),
      ).join('\n'),
    ).toMatch(/building marker at \(99999, 88\) is outside the map bounds/);

    expect(
      issuesOf(
        makeMarkerDataset((map) => {
          buildingMarker(map, 'downtown-sweet-spot')!.x = 108;
        }),
      ).join('\n'),
    ).toMatch(/building marker 'downtown-sweet-spot' must match building exteriorPosition/);

    expect(
      issuesOf(
        makeMarkerDataset((map) => {
          const collisions = collisionOf(map);
          collisions[5 * (map.width ?? 0) + 6] = 1;
        }),
      ).join('\n'),
    ).toMatch(/exteriorPosition must be inside map 'downtown' on a walkable tile/);

    expect(
      issuesOf(
        makeMarkerDataset((map) => {
          const markers = objectsOf(map);
          const index = markers.findIndex(
            (object) =>
              (object.type ?? object.class) === 'building' &&
              object.properties?.some(
                (property) =>
                  property.name === 'contentId' &&
                  property.value === 'downtown-sweet-spot',
              ),
          );
          markers.splice(index, 1);
        }),
      ).join('\n'),
    ).toMatch(/missing building marker for building 'downtown-sweet-spot'/);

    const badInterior = (
      mutate: (building: BuildingDefinition, map: TiledMapContract) => void,
    ): ContentDataset => {
      const dataset = cloneDataset();
      const building = dataset.buildings.find(
        (entry) => entry.id === 'downtown-sweet-spot',
      )!;
      const map = JSON.parse(
        JSON.stringify(loadMap('sweet-spot-candy-shop-interior')),
      ) as TiledMapContract;
      mutate(building, map);
      dataset.maps['sweet-spot-candy-shop-interior'] = map;
      return dataset;
    };

    expect(
      issuesOf(
        badInterior((building) => {
          building.interiorBounds = { widthPx: 176, heightPx: 112 };
        }),
      ).join('\n'),
    ).toMatch(/interiorBounds must match interior map/);

    expect(
      issuesOf(
        badInterior((building) => {
          building.interiorSpawn = { x: 8, y: 8 };
        }),
      ).join('\n'),
    ).toMatch(/interiorSpawn must be inside interior map .* on a walkable tile/);

    expect(
      issuesOf(
        badInterior((building) => {
          building.interiorExit = { x: 88, y: 104 };
        }),
      ).join('\n'),
    ).toMatch(/interiorExit must be inside interior map .* on a walkable tile/);

    expect(
      issuesOf(
        badInterior((_building, map) => {
          objectsOf(map).push({
            id: 1,
            name: 'stray',
            type: 'object',
            x: 16,
            y: 16,
          });
        }),
      ).join('\n'),
    ).toMatch(/must not contain object markers/);

    expect(
      issuesOf(
        badInterior((_building, map) => {
          map.layers = map.layers?.filter((layer) => layer.name !== 'ground');
        }),
      ).join('\n'),
    ).toMatch(/layers must be exactly ground, collision, objects/);

    expect(
      issuesOf(
        badInterior((_building, map) => {
          map.tilesets = [];
        }),
      ).join('\n'),
    ).toMatch(/must contain exactly one embedded tileset/);
  });

  it('keeps building registry lookups deterministic', () => {
    const dataset = cloneDataset();
    dataset.buildings = [...dataset.buildings].reverse();
    const content = new ContentRegistry(dataset);
    expect(content.listBuildings().map((building) => building.id)).toEqual([
      'uptown-marble-gallery',
      'uptown-confectionery',
      'downtown-civic-hall',
      'downtown-sweet-spot',
    ]);
  });
});
