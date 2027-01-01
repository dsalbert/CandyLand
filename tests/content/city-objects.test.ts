import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ContentRegistry,
  cityObjectId,
  validateContent,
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

function loadMap(name: 'downtown' | 'uptown'): TiledMapContract {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), `public/assets/maps/${name}.tmj`), 'utf8'),
  ) as TiledMapContract;
}

function objectsOf(map: TiledMapContract): MapObjectContract[] {
  return map.layers?.find((layer) => layer.name === 'objects')?.objects ?? [];
}

function objectMarker(map: TiledMapContract, contentId: string): MapObjectContract | undefined {
  return objectsOf(map).find(
    (object) =>
      (object.type ?? object.class) === 'object' &&
      object.properties?.some(
        (property) => property.name === 'contentId' && property.value === contentId,
      ),
  );
}

describe('shipped interactive city objects', () => {
  it('defines eight objects with district membership and registry accessors', () => {
    expect(CONTENT_VERSION).toBe('1.7.0');
    expect(validateContent(gameContentDataset)).toEqual([]);
    const content = createGameContentRegistry();
    expect(content.listCityObjects().map((object) => object.id)).toEqual([
      'downtown-plaza-bench',
      'downtown-park-bench',
      'downtown-plaza-fountain',
      'downtown-plaza-clock',
      'uptown-garden-bench',
      'uptown-pond-bench',
      'uptown-garden-fountain',
      'uptown-civic-clock',
    ]);
    expect(content.hasCityObject('downtown-plaza-bench')).toBe(true);
    expect(content.hasCityObject('ghost-object')).toBe(false);
    expect(content.getCityObject(cityObjectId('downtown-plaza-bench'))).toMatchObject({
      name: 'Plaza Bench',
      prompt: 'E: Sit on Plaza Bench',
      action: 'rest',
    });
    expect(content.getCityObject(cityObjectId('uptown-civic-clock'))).toMatchObject({
      name: 'Civic Hall Clock',
      action: 'inspect',
    });
    expect(
      content.getDistrict('downtown' as never).cityObjectIds,
    ).toEqual([
      'downtown-plaza-bench',
      'downtown-park-bench',
      'downtown-plaza-fountain',
      'downtown-plaza-clock',
    ]);
    expect(content.getDistrict('uptown' as never).cityObjectIds).toEqual([
      'uptown-garden-bench',
      'uptown-pond-bench',
      'uptown-garden-fountain',
      'uptown-civic-clock',
    ]);
    for (const object of content.listCityObjects()) {
      expect(object.name.length).toBeGreaterThan(0);
      expect(object.prompt.startsWith('E: ')).toBe(true);
      expect(object.description.length).toBeGreaterThan(20);
      expect(['inspect', 'rest']).toContain(object.action);
    }
  });

  it('rejects invalid city object definitions and district memberships', () => {
    const duplicate = cloneDataset();
    duplicate.cityObjects.push({ ...duplicate.cityObjects[0]! });
    expect(issuesOf(duplicate).join('\n')).toMatch(/Duplicate city object id/);

    for (const field of ['name', 'prompt', 'description'] as const) {
      const empty = cloneDataset();
      empty.cityObjects[0]![field] = '';
      expect(issuesOf(empty).join('\n'), field).toMatch(
        new RegExp(`cityObjects\\.downtown-plaza-bench\\.${field}`),
      );
    }

    const badAction = cloneDataset();
    (badAction.cityObjects[0] as unknown as { action: string }).action = 'trade';
    expect(issuesOf(badAction).join('\n')).toMatch(/action must be 'inspect' or 'rest'/);

    const unknownReference = cloneDataset();
    unknownReference.districts[0]!.cityObjectIds = [
      cityObjectId('ghost-object'),
    ];
    expect(issuesOf(unknownReference).join('\n')).toMatch(
      /references unknown city object 'ghost-object'/,
    );

    const duplicateReference = cloneDataset();
    duplicateReference.districts[0]!.cityObjectIds.push(
      cityObjectId('downtown-plaza-bench'),
    );
    expect(issuesOf(duplicateReference).join('\n')).toMatch(
      /lists duplicate city object 'downtown-plaza-bench'/,
    );

    const crossDistrict = cloneDataset();
    crossDistrict.districts[1]!.cityObjectIds.push(
      cityObjectId('downtown-plaza-bench'),
    );
    expect(issuesOf(crossDistrict).join('\n')).toMatch(
      /listed in multiple districts/,
    );
  });

  it('validates object markers against content and district membership', () => {
    const map = loadMap('downtown');
    expect(objectMarker(map, 'downtown-plaza-bench')).toBeDefined();
    const dataset = cloneDataset();
    dataset.maps.downtown = map;
    expect(validateContent(dataset)).toEqual([]);

    const unknown = JSON.parse(JSON.stringify(map)) as TiledMapContract;
    const unknownMarker = objectMarker(unknown, 'downtown-plaza-bench')!;
    unknownMarker.properties = [
      { name: 'contentId', type: 'string', value: 'ghost-object' },
    ];
    const unknownDataset = cloneDataset();
    unknownDataset.maps.downtown = unknown;
    expect(issuesOf(unknownDataset).join('\n')).toMatch(
      /object marker references unknown city object 'ghost-object'/,
    );

    const foreign = JSON.parse(JSON.stringify(map)) as TiledMapContract;
    const foreignMarker = objectMarker(foreign, 'downtown-plaza-bench')!;
    foreignMarker.properties = [
      { name: 'contentId', type: 'string', value: 'uptown-garden-bench' },
    ];
    const foreignDataset = cloneDataset();
    foreignDataset.maps.downtown = foreign;
    expect(issuesOf(foreignDataset).join('\n')).toMatch(
      /object marker 'uptown-garden-bench' is not listed in district 'downtown'\.cityObjectIds/,
    );

    const missingContentId = JSON.parse(JSON.stringify(map)) as TiledMapContract;
    delete objectMarker(missingContentId, 'downtown-plaza-bench')!.properties;
    const missingDataset = cloneDataset();
    missingDataset.maps.downtown = missingContentId;
    expect(issuesOf(missingDataset).join('\n')).toMatch(
      /object marker is missing a nonempty contentId property/,
    );

    const duplicate = JSON.parse(JSON.stringify(map)) as TiledMapContract;
    const duplicateMarker = objectMarker(duplicate, 'downtown-plaza-bench')!;
    objectsOf(duplicate).push({ ...duplicateMarker, id: 99 });
    const duplicateDataset = cloneDataset();
    duplicateDataset.maps.downtown = duplicate;
    expect(issuesOf(duplicateDataset).join('\n')).toMatch(
      /Duplicate object marker for contentId 'downtown-plaza-bench'/,
    );

    const outOfBounds = JSON.parse(JSON.stringify(map)) as TiledMapContract;
    const outOfBoundsMarker = objectMarker(outOfBounds, 'downtown-plaza-bench')!;
    outOfBoundsMarker.x = 99999;
    const outOfBoundsDataset = cloneDataset();
    outOfBoundsDataset.maps.downtown = outOfBounds;
    expect(issuesOf(outOfBoundsDataset).join('\n')).toMatch(
      /object marker at \(99999, 232\) is outside the map bounds/,
    );

    const missingDistrictList = cloneDataset();
    delete (missingDistrictList.districts[0] as unknown as { cityObjectIds?: unknown })
      .cityObjectIds;
    expect(issuesOf(missingDistrictList).join('\n')).toMatch(
      /District cityObjectIds must be an array/,
    );

    const missingObjectsArray = cloneDataset();
    delete (missingObjectsArray as unknown as { cityObjects?: unknown }).cityObjects;
    expect(issuesOf(missingObjectsArray).join('\n')).toMatch(
      /cityObjects must be an array/,
    );
  });

  it('places object markers in both maps with adjacent walkable approaches', () => {
    for (const mapName of ['downtown', 'uptown'] as const) {
      const map = loadMap(mapName);
      const content = createGameContentRegistry();
      const districtId = mapName === 'downtown' ? 'downtown' : 'uptown';
      const district = content.getDistrict(districtId as never);
      const objectMarkers = objectsOf(map).filter(
        (object) => (object.type ?? object.class) === 'object',
      );
      expect(objectMarkers).toHaveLength(4);
      for (const marker of objectMarkers) {
        const contentId = String(
          marker.properties?.find((prop) => prop.name === 'contentId')?.value,
        );
        expect(district.cityObjectIds).toContain(contentId);
        expect(content.hasCityObject(contentId)).toBe(true);
        const tileX = Math.floor((marker.x ?? 0) / 16);
        const tileY = Math.floor((marker.y ?? 0) / 16);
        const approaches: Array<[number, number]> = [
          [tileX + 1, tileY],
          [tileX - 1, tileY],
          [tileX, tileY + 1],
          [tileX, tileY - 1],
        ];
        const hasWalkableApproach = approaches.some(([x, y]) =>
          content.isWalkable(
            district.id,
            x * 16 + 8,
            y * 16 + 8,
          ),
        );
        expect(hasWalkableApproach, `${mapName}:${contentId} approach`).toBe(true);
      }
    }
  });

  it('keeps city object content registry lookups deterministic', () => {
    const dataset = cloneDataset();
    dataset.cityObjects = [...dataset.cityObjects].reverse();
    const content = new ContentRegistry(dataset);
    expect(content.listCityObjects()).toHaveLength(8);
  });
});
