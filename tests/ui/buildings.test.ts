import { describe, expect, it } from 'vitest';
import { buildingId } from '@core/index';
import { selectHudStatus } from '@ui/index';
import {
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

describe('building interior HUD status', () => {
  it('shows the building name while inside and returns to the district name outside', () => {
    const content = createTestRegistry();
    const outside = createTestState('hud-building', content);
    expect(selectHudStatus(outside, content).districtName).toBe('Downtown');

    const inside = mutateState(outside, (draft) => {
      draft.player.interiorId = buildingId('downtown-sweet-spot');
      draft.player.x = 88;
      draft.player.y = 56;
    });
    const interiorView = selectHudStatus(inside, content);
    expect(interiorView).toMatchObject({
      districtName: 'Sweet Spot Candy Shop',
      money: 30,
      clockText: 'Day 1 08:00',
    });
    // Movement/position changes still keep the same primitive view.
    const moved = mutateState(inside, (draft) => {
      draft.player.x = 104;
      draft.player.y = 88;
      draft.player.facing = 'down';
    });
    expect(selectHudStatus(moved, content)).toEqual(interiorView);

    const exited = mutateState(inside, (draft) => {
      delete draft.player.interiorId;
      draft.player.x = 104;
      draft.player.y = 88;
      draft.player.facing = 'down';
    });
    expect(selectHudStatus(exited, content).districtName).toBe('Downtown');
  });

  it('falls back to the exterior district for an unknown interior ID', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('hud-building-unknown', content), (draft) => {
      draft.player.interiorId = buildingId('ghost-building');
    });
    expect(selectHudStatus(state, content).districtName).toBe('Downtown');
  });
});
