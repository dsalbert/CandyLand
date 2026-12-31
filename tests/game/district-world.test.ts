import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import {
  districtId,
  interactionId,
  npcId,
  validateContent,
  type ContentDataset,
  type TiledMapContract,
} from '@core/index';
import { createGameContentRegistry, gameContentDataset } from '@content/index';
import { buildDistrictWorld } from '@game/world/district-world';
import { extractWorldMarkers } from '@game/world/map-markers';
import {
  districtMapUrl,
  getDistrictMapUrl,
  queueDistrictMaps,
  WORLD_MAP_KEY,
  WORLD_MAP_URL,
} from '@game/world/MapLoader';

function loadMap(name: string): TiledMapContract {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), `public/assets/maps/${name}.tmj`), 'utf8'),
  ) as TiledMapContract;
}

describe('district map URLs and asset shipping', () => {
  it('maps every district tilemap key to a relative Tiled map URL', () => {
    const content = createGameContentRegistry();
    expect(WORLD_MAP_KEY).toBe('downtown');
    expect(WORLD_MAP_URL).toBe('assets/maps/downtown.tmj');
    expect(getDistrictMapUrl('uptown')).toBe('assets/maps/uptown.tmj');
    expect(districtMapUrl).toBe(getDistrictMapUrl);
    for (const district of content.listDistricts()) {
      const url = getDistrictMapUrl(district.tilemapKey);
      expect(url).toBe(`assets/maps/${district.tilemapKey}.tmj`);
      expect(url.startsWith('/')).toBe(false);
      expect(url).not.toMatch(/^[a-zA-Z][a-zA-Z0-9+.-]*:/);
      expect(existsSync(resolve(process.cwd(), 'public', url))).toBe(true);
      const dataset = JSON.parse(JSON.stringify(gameContentDataset)) as ContentDataset;
      dataset.maps[district.tilemapKey] = loadMap(district.tilemapKey);
      expect(validateContent(dataset)).toEqual([]);
    }
  });

  it('queues every unique configured district map with relative URLs', () => {
    const content = createGameContentRegistry();
    const queued: Array<{ key: string; url: string }> = [];
    const fakeScene = {
      load: {
        tilemapTiledJSON(key: string, url: string) {
          queued.push({ key, url });
        },
      },
    } as unknown as Phaser.Scene;
    queueDistrictMaps(fakeScene, [
      ...content.listDistricts(),
      ...content.listDistricts(),
    ]);
    expect(queued).toEqual([
      { key: 'downtown', url: 'assets/maps/downtown.tmj' },
      { key: 'uptown', url: 'assets/maps/uptown.tmj' },
    ]);
  });
});

describe('district world construction and markers', () => {
  it('extracts Uptown spawn, NPC, supplier, and charity markers', () => {
    const map = loadMap('uptown');
    const markers = extractWorldMarkers(map);
    expect(markers.spawn).toMatchObject({
      kind: 'spawn',
      contentId: 'uptown',
      x: 96,
      y: 112,
    });
    expect(markers.npcs.map((marker) => marker.contentId)).toEqual(['jules']);
    expect(markers.suppliers.map((marker) => marker.contentId)).toEqual([
      'uptown-supplier',
    ]);
    expect(markers.charities.map((marker) => marker.contentId)).toEqual([
      'uptown-charity',
    ]);
    expect(markers.cityObjects.map((marker) => marker.contentId)).toEqual([
      'uptown-garden-bench',
      'uptown-pond-bench',
      'uptown-garden-fountain',
      'uptown-civic-clock',
    ]);
    expect(markers.buildings.map((marker) => marker.contentId)).toEqual([
      'uptown-confectionery',
      'uptown-marble-gallery',
    ]);
  });

  it('builds both districts with content-derived targets, prompts, and collisions', () => {
    const content = createGameContentRegistry();
    const downtown = buildDistrictWorld(content, districtId('downtown'));
    expect(downtown.entities.map((entity) => entity.id)).toEqual([
      'mara',
      'candy-wholesaler',
      'city-charity',
    ]);
    expect(downtown.targets.map((target) => target.prompt)).toEqual([
      'E: Talk to Mara',
      'E: Restock from Candy Wholesaler',
      'E: Donate to City Charity',
      'E: Sit on Plaza Bench',
      'E: Sit on Park Bench',
      'E: Inspect Candy Plaza Fountain',
      'E: Inspect Plaza Clock',
      'E: Enter Sweet Spot Candy Shop',
      'E: Enter Downtown Civic Hall',
    ]);
    expect(downtown.collisions.isWalkable(80, 96)).toBe(true);
    expect(downtown.collisions.isWalkable(24, 24)).toBe(false);

    const uptown = buildDistrictWorld(content, districtId('uptown'));
    expect(uptown.district.name).toBe('Uptown');
    expect(uptown.map.width).toBe(52);
    expect(uptown.map.height).toBe(30);
    expect(uptown.entities).toMatchObject([
      {
        kind: 'npc',
        id: 'jules',
        name: 'Jules',
        x: 128,
        y: 112,
        spriteKey: 'npc-jules',
      },
      {
        kind: 'supplier',
        id: 'uptown-supplier',
        name: 'Uptown Supplier',
        x: 176,
        y: 112,
      },
      {
        kind: 'charity',
        id: 'uptown-charity',
        name: 'Uptown Charity',
        x: 224,
        y: 112,
      },
    ]);
    expect(
      uptown.targets.map((target) => ({ id: target.id, type: target.type })),
    ).toEqual([
      { id: npcId('jules'), type: 'npc' },
      { id: interactionId('uptown-supplier'), type: 'supplier' },
      { id: interactionId('uptown-charity'), type: 'charity' },
      { id: 'uptown-garden-bench', type: 'object' },
      { id: 'uptown-pond-bench', type: 'object' },
      { id: 'uptown-garden-fountain', type: 'object' },
      { id: 'uptown-civic-clock', type: 'object' },
      { id: 'uptown-confectionery', type: 'building' },
      { id: 'uptown-marble-gallery', type: 'building' },
    ]);
    expect(uptown.collisions.isWalkable(96, 112)).toBe(true);
    expect(uptown.collisions.isWalkable(24, 24)).toBe(false);
    expect(uptown.collisions.isWalkable(22 * 16 + 8, 12 * 16 + 8)).toBe(false);
    expect(uptown.collisions.isWalkable(832, 10)).toBe(false);
    expect(uptown.collisions.isWalkable(10, 480)).toBe(false);
  });
});
