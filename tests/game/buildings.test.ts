import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type Phaser from 'phaser';
import { buildingId, districtId, validateContent } from '@core/index';
import { createGameContentRegistry, gameContentDataset } from '@content/index';
import {
  buildDistrictWorld,
} from '@game/world/district-world';
import { buildInteriorWorld } from '@game/world/interior-world';
import {
  InteractionController,
  type InteractionActivation,
} from '@game/world/InteractionController';
import {
  extractWorldMarkers,
} from '@game/world/map-markers';
import {
  getTilemapUrl,
  queueInteriorMaps,
} from '@game/world/MapLoader';
import type { TiledMapContract } from '@core/index';
import { readFileSync as readSource } from 'node:fs';

function loadMap(name: string): TiledMapContract {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), `public/assets/maps/${name}.tmj`), 'utf8'),
  ) as TiledMapContract;
}

function readSourceFile(path: string): string {
  return readSource(resolve(process.cwd(), path), 'utf8');
}

describe('building markers and interior worlds', () => {
  it('extracts building markers from both district maps', () => {
    const content = createGameContentRegistry();
    const downtown = extractWorldMarkers(loadMap('downtown'));
    expect(
      downtown.buildings.map((marker) => ({
        contentId: marker.contentId,
        x: marker.x,
        y: marker.y,
        name: content.getBuilding(buildingId(marker.contentId)).name,
      })),
    ).toEqual([
      {
        contentId: 'downtown-sweet-spot',
        x: 104,
        y: 88,
        name: 'Sweet Spot Candy Shop',
      },
      {
        contentId: 'downtown-civic-hall',
        x: 600,
        y: 360,
        name: 'Downtown Civic Hall',
      },
    ]);
    const uptown = extractWorldMarkers(loadMap('uptown'));
    expect(uptown.buildings.map((marker) => marker.contentId)).toEqual([
      'uptown-confectionery',
      'uptown-marble-gallery',
    ]);
  });

  it('appends building targets to district worlds with content prompts', () => {
    const content = createGameContentRegistry();
    const downtown = buildDistrictWorld(content, districtId('downtown'));
    expect(
      downtown.targets.filter((target) => target.type === 'building'),
    ).toEqual([
      {
        id: 'downtown-sweet-spot',
        type: 'building',
        x: 104,
        y: 88,
        prompt: 'E: Enter Sweet Spot Candy Shop',
      },
      {
        id: 'downtown-civic-hall',
        type: 'building',
        x: 600,
        y: 360,
        prompt: 'E: Enter Downtown Civic Hall',
      },
    ]);
    const uptown = buildDistrictWorld(content, districtId('uptown'));
    expect(
      uptown.targets
        .filter((target) => target.type === 'building')
        .map((target) => target.prompt),
    ).toEqual([
      'E: Enter Uptown Confectionery',
      'E: Enter Uptown Marble Gallery',
    ]);
  });

  it('builds walkable interior worlds with a single exit target', () => {
    const content = createGameContentRegistry();
    for (const building of content.listBuildings()) {
      const interior = buildInteriorWorld(content, building.id);
      expect(interior.building).toEqual(building);
      expect(interior.map).toEqual(
        gameContentDataset.maps[building.interiorTilemapKey],
      );
      expect(interior.collisions.isWalkable(
        building.interiorSpawn.x,
        building.interiorSpawn.y,
      )).toBe(true);
      expect(interior.collisions.isWalkable(
        building.interiorExit.x,
        building.interiorExit.y,
      )).toBe(true);
      expect(interior.collisions.isWalkable(8, 8)).toBe(false);
      expect(interior.collisions.isWalkable(9999, 8)).toBe(false);
      expect(interior.targets).toEqual([
        {
          id: building.id,
          type: 'exit',
          x: building.interiorExit.x,
          y: building.interiorExit.y,
          prompt: building.exitPrompt,
        },
      ]);
    }
  });

  it('activates building and exit targets through the interaction controller', () => {
    const content = createGameContentRegistry();
    const activations: InteractionActivation[] = [];
    const controller = new InteractionController({
      targets: [
        {
          id: 'downtown-sweet-spot',
          type: 'building',
          x: 104,
          y: 88,
          prompt: 'E: Enter Sweet Spot Candy Shop',
        },
        {
          id: 'downtown-sweet-spot',
          type: 'exit',
          x: 88,
          y: 88,
          prompt: 'E: Exit to Downtown',
        },
      ],
      defaultRadius: 24,
      onActivate: (activation) => activations.push(activation),
    });
    controller.update({ x: 104, y: 88 });
    expect(controller.getPrompt()).toMatchObject({
      text: 'E: Enter Sweet Spot Candy Shop',
    });
    expect(controller.activateNearest()).toEqual({
      targetId: 'downtown-sweet-spot',
      targetType: 'building',
    });
    controller.update({ x: 88, y: 104 });
    expect(controller.activateNearest()).toEqual({
      targetId: 'downtown-sweet-spot',
      targetType: 'exit',
    });
    expect(activations).toEqual([
      { targetId: 'downtown-sweet-spot', targetType: 'building' },
      { targetId: 'downtown-sweet-spot', targetType: 'exit' },
    ]);

    const world = buildInteriorWorld(content, buildingId('downtown-civic-hall'));
    controller.setBlocked(false);
    const exitOnly = new InteractionController({
      targets: world.targets,
      defaultRadius: 24,
    });
    expect(exitOnly.update(world.building.interiorExit)?.text).toBe(
      'E: Exit to Downtown',
    );
  });
});

describe('interior map URLs, preload, and scene wiring', () => {
  it('maps building interior tilemap keys to existing relative assets', () => {
    const content = createGameContentRegistry();
    const dataset = JSON.parse(
      JSON.stringify(gameContentDataset),
    ) as typeof gameContentDataset;
    for (const building of content.listBuildings()) {
      const url = getTilemapUrl(building.interiorTilemapKey);
      expect(url).toBe(`assets/maps/${building.interiorTilemapKey}.tmj`);
      expect(url.startsWith('/')).toBe(false);
      expect(url).not.toMatch(/^[a-zA-Z][a-zA-Z0-9+.-]*:/);
      expect(existsSync(resolve(process.cwd(), 'public', url))).toBe(true);
      dataset.maps[building.interiorTilemapKey] = loadMap(building.interiorTilemapKey);
    }
    expect(validateContent(dataset)).toEqual([]);
  });

  it('queues every unique interior map with relative URLs', () => {
    const content = createGameContentRegistry();
    const queued: Array<{ key: string; url: string }> = [];
    const fakeScene = {
      load: {
        tilemapTiledJSON(key: string, url: string) {
          queued.push({ key, url });
        },
      },
    } as unknown as Phaser.Scene;
    queueInteriorMaps(fakeScene, [
      ...content.listBuildings(),
      ...content.listBuildings(),
    ]);
    expect(queued).toEqual([
      {
        key: 'sweet-spot-candy-shop-interior',
        url: 'assets/maps/sweet-spot-candy-shop-interior.tmj',
      },
      {
        key: 'downtown-civic-hall-interior',
        url: 'assets/maps/downtown-civic-hall-interior.tmj',
      },
      {
        key: 'uptown-confectionery-interior',
        url: 'assets/maps/uptown-confectionery-interior.tmj',
      },
      {
        key: 'uptown-marble-gallery-interior',
        url: 'assets/maps/uptown-marble-gallery-interior.tmj',
      },
    ]);
  });

  it('wires preload, interior world loading, and enter/exit interactions', () => {
    const preload = readSourceFile('src/game/scenes/PreloadScene.ts');
    expect(preload).toContain('queueInteriorMaps');
    expect(preload).toContain('content.listBuildings()');

    const world = readSourceFile('src/game/scenes/WorldScene.ts');
    expect(world).toContain('buildInteriorWorld');
    expect(world).toContain('activeInteriorId');
    expect(world).toContain('state.player.interiorId');
    expect(world).toContain('interior.building.interiorTilemapKey');
    expect(world).toContain('interior.building.interiorBounds');

    const ui = readSourceFile('src/game/scenes/UIScene.ts');
    expect(ui).toContain("case 'building':");
    expect(ui).toContain("case 'exit':");
    expect(ui).toContain("type: 'ENTER_BUILDING'");
    expect(ui).toContain("type: 'EXIT_BUILDING'");
    expect(ui).toContain('BuildingEntered');
    expect(ui).toContain('BuildingExited');
    expect(ui).toContain('Entered ${building}.');
    expect(ui).toContain('Left ${building}.');
  });
});
