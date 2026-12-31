import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  interactionId,
  npcId,
  validateContent,
  type TiledMapContract,
} from '@core/index';
import { createGameContentRegistry } from '@content/index';
import { extractWorldMarkers } from '@game/world/map-markers';
import { cloneDataset } from '../helpers/fixtures';

function loadShippedMap(): TiledMapContract {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), 'public/assets/maps/downtown.tmj'), 'utf8'),
  ) as TiledMapContract;
}

describe('world map markers', () => {
  it('extracts spawn, NPC, supplier, and charity markers from the validated map', () => {
    const content = createGameContentRegistry();
    const markers = extractWorldMarkers(loadShippedMap());
    expect(markers.spawn).toMatchObject({
      kind: 'spawn',
      contentId: 'downtown',
      x: 80,
      y: 96,
    });
    expect(
      markers.npcs.map((marker) => ({
        contentId: marker.contentId,
        x: marker.x,
        y: marker.y,
        name: content.getNpc(npcId(marker.contentId)).name,
      })),
    ).toEqual([{ contentId: 'mara', x: 112, y: 96, name: 'Mara' }]);
    expect(
      markers.suppliers.map((marker) => ({
        contentId: marker.contentId,
        x: marker.x,
        y: marker.y,
        name: content.getSupplier(interactionId(marker.contentId)).name,
      })),
    ).toEqual([
      {
        contentId: 'candy-wholesaler',
        x: 160,
        y: 96,
        name: 'Candy Wholesaler',
      },
    ]);
    expect(
      markers.charities.map((marker) => ({
        contentId: marker.contentId,
        x: marker.x,
        y: marker.y,
        name: content.getCharity(interactionId(marker.contentId)).name,
      })),
    ).toEqual([
      { contentId: 'city-charity', x: 208, y: 96, name: 'City Charity' },
    ]);
    expect(
      markers.cityObjects.map((marker) => ({
        contentId: marker.contentId,
        x: marker.x,
        y: marker.y,
        name: content.getCityObject(marker.contentId as never).name,
      })),
    ).toEqual([
      {
        contentId: 'downtown-plaza-bench',
        x: 296,
        y: 232,
        name: 'Plaza Bench',
      },
      {
        contentId: 'downtown-park-bench',
        x: 152,
        y: 376,
        name: 'Park Bench',
      },
      {
        contentId: 'downtown-plaza-fountain',
        x: 376,
        y: 200,
        name: 'Candy Plaza Fountain',
      },
      {
        contentId: 'downtown-plaza-clock',
        x: 376,
        y: 168,
        name: 'Plaza Clock',
      },
    ]);
  });

  it('normalizes Tiled class exports when type is absent', () => {
    const map = loadShippedMap();
    for (const object of map.layers![2]!.objects!) {
      object.class = object.type;
      delete object.type;
    }
    const markers = extractWorldMarkers(map);
    expect(markers.npcs.map((marker) => marker.contentId)).toEqual(['mara']);
    expect(markers.suppliers.map((marker) => marker.contentId)).toEqual([
      'candy-wholesaler',
    ]);
    expect(markers.charities.map((marker) => marker.contentId)).toEqual([
      'city-charity',
    ]);
    expect(markers.cityObjects.map((marker) => marker.contentId)).toEqual([
      'downtown-plaza-bench',
      'downtown-park-bench',
      'downtown-plaza-fountain',
      'downtown-plaza-clock',
    ]);
  });

  it('matches core validation type-priority when type and class conflict', () => {
    const map = loadShippedMap();
    const npcMarker = map.layers![2]!.objects![1]!;
    npcMarker.type = 'npc';
    npcMarker.class = 'supplier';

    const dataset = cloneDataset();
    dataset.maps.downtown = map;
    expect(validateContent(dataset)).toEqual([]);

    const markers = extractWorldMarkers(map);
    expect(markers.npcs.map((marker) => marker.contentId)).toContain('mara');
    expect(markers.suppliers.map((marker) => marker.contentId)).toEqual([
      'candy-wholesaler',
    ]);
  });
});
