import { describe, expect, it } from 'vitest';
import { gameContentDataset } from '@content/index';
import { CollisionLayers } from '@game/world/CollisionLayers';
import {
  clampFrameDeltaMs,
  getFacingForInput,
  getMovementVector,
  MAX_FRAME_DELTA_MS,
  NO_MOVEMENT_INPUT,
  PlayerController,
  PLAYER_SPEED_PX_PER_SECOND,
} from '@game/world/PlayerController';

function createCollisionMap() {
  return CollisionLayers.fromMap(gameContentDataset.maps.downtown!);
}

describe('player movement and facing', () => {
  it('moves at normalized speed on cardinal and diagonal input', () => {
    const map = createCollisionMap();
    const cardinal = new PlayerController({
      x: 80,
      y: 96,
      facing: 'down',
      isWalkable: (x, y) => map.isWalkable(x, y),
    });
    const cardResult = cardinal.update(100, {
      ...NO_MOVEMENT_INPUT,
      right: true,
    });
    expect(cardResult.x).toBeCloseTo(80 + PLAYER_SPEED_PX_PER_SECOND * 0.1);
    expect(cardResult.y).toBe(96);
    expect(cardResult.facing).toBe('right');

    const diagonal = new PlayerController({
      x: 80,
      y: 96,
      facing: 'down',
      isWalkable: (x, y) => map.isWalkable(x, y),
    });
    const diagResult = diagonal.update(100, {
      ...NO_MOVEMENT_INPUT,
      right: true,
      down: true,
    });
    const dx = diagResult.x - 80;
    const dy = diagResult.y - 96;
    expect(dx).toBeCloseTo(dy);
    expect(Math.hypot(dx, dy)).toBeCloseTo(PLAYER_SPEED_PX_PER_SECOND * 0.1);
    expect(diagResult.facing).toBe('right');
  });

  it('uses four-direction facing with horizontal priority on diagonals', () => {
    expect(getFacingForInput({ ...NO_MOVEMENT_INPUT, right: true, up: true })).toBe('right');
    expect(getFacingForInput({ ...NO_MOVEMENT_INPUT, left: true, down: true })).toBe('left');
    expect(getFacingForInput({ ...NO_MOVEMENT_INPUT, up: true, left: true })).toBe('left');
    expect(getFacingForInput({ ...NO_MOVEMENT_INPUT, up: true })).toBe('up');
    expect(getFacingForInput({ ...NO_MOVEMENT_INPUT, down: true })).toBe('down');
    expect(getFacingForInput(NO_MOVEMENT_INPUT)).toBeUndefined();
    expect(getMovementVector({ ...NO_MOVEMENT_INPUT, right: true, down: true })).toEqual({
      x: Math.SQRT1_2,
      y: Math.SQRT1_2,
    });
  });

  it('clamps frame delta to avoid large jumps after stalls', () => {
    const map = createCollisionMap();
    const controller = new PlayerController({
      x: 80,
      y: 96,
      facing: 'down',
      isWalkable: (x, y) => map.isWalkable(x, y),
    });
    expect(clampFrameDeltaMs(10_000)).toBe(MAX_FRAME_DELTA_MS);
    expect(clampFrameDeltaMs(-5)).toBe(0);
    expect(clampFrameDeltaMs(Number.NaN)).toBe(0);
    const result = controller.update(10_000, {
      ...NO_MOVEMENT_INPUT,
      right: true,
    });
    expect(result.x).toBeCloseTo(80 + PLAYER_SPEED_PX_PER_SECOND * (MAX_FRAME_DELTA_MS / 1000));
  });

  it('blocks collision tiles and slides along an obstacle', () => {
    const map = createCollisionMap();
    // Tile (1,1) is solid (16..32 px on both axes); start just left of it.
    const controller = new PlayerController({
      x: 15,
      y: 24,
      facing: 'down',
      isWalkable: (x, y) => map.isWalkable(x, y),
    });
    const blockedRight = controller.update(100, {
      ...NO_MOVEMENT_INPUT,
      right: true,
    });
    expect(blockedRight.x).toBe(15);
    expect(blockedRight.facing).toBe('right');
    expect(blockedRight.movedX).toBe(false);
    expect(blockedRight.blocked).toBe(true);

    // A diagonal attempt into the solid tile can still slide vertically on open ground.
    const slide = controller.update(100, {
      ...NO_MOVEMENT_INPUT,
      right: true,
      down: true,
    });
    expect(slide.x).toBe(15);
    expect(slide.y).toBeGreaterThan(24);
  });

  it('supports solid object rectangles in addition to the collision tile layer', () => {
    const map = JSON.parse(
      JSON.stringify(gameContentDataset.maps.downtown),
    ) as typeof gameContentDataset.maps.downtown;
    const objects = map!.layers![2]!.objects!;
    objects.push({
      id: 99,
      name: 'stall',
      type: 'supplier',
      x: 100,
      y: 80,
      width: 16,
      height: 16,
      properties: [
        { name: 'contentId', type: 'string', value: 'candy-wholesaler' },
        { name: 'solid', type: 'bool', value: true },
      ],
    });
    const collisions = CollisionLayers.fromMap(map!);
    expect(collisions.isWalkable(99, 85)).toBe(true);
    expect(collisions.isWalkable(100, 80)).toBe(false);
    expect(collisions.isWalkable(108, 88)).toBe(false);
    expect(collisions.isWalkable(116, 88)).toBe(true);

    const player = new PlayerController({
      x: 96,
      y: 88,
      facing: 'right',
      isWalkable: (x, y) => collisions.isWalkable(x, y),
    });
    const result = player.update(100, { ...NO_MOVEMENT_INPUT, right: true });
    expect(result.x).toBe(96);
    expect(result.blocked).toBe(true);
  });

  it('stops movement while blocked and resumes after release', () => {
    const map = createCollisionMap();
    const controller = new PlayerController({
      x: 80,
      y: 96,
      facing: 'down',
      isWalkable: (x, y) => map.isWalkable(x, y),
    });
    const blocked = controller.update(
      100,
      { ...NO_MOVEMENT_INPUT, right: true },
      true,
    );
    expect(blocked.x).toBe(80);
    expect(blocked.facing).toBe('down');
    expect(blocked.blocked).toBe(true);

    const resumed = controller.update(
      100,
      { ...NO_MOVEMENT_INPUT, right: true },
      false,
    );
    expect(resumed.x).toBeGreaterThan(80);
    expect(resumed.facing).toBe('right');
    expect(resumed.blocked).toBe(false);
  });
});
