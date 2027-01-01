import { describe, expect, it } from 'vitest';
import {
  COMMAND_TYPES,
  DOMAIN_COMMAND_TYPES,
  GAME_EVENT_TYPES,
  buildingId,
  defaultMigrationRegistry,
  districtId,
  migrateV4ToV5,
  sanitizeLoadedPosition,
  transition,
  validateGameState,
  type GameState,
  type RawSaveEnvelope,
} from '@core/index';
import {
  advance,
  createTestRegistry,
  createTestState,
  makeEnvelope,
  mutateState,
} from '../helpers/fixtures';

const sweetSpot = buildingId('downtown-sweet-spot');
const uptownConfectionery = buildingId('uptown-confectionery');

function interiorState(seed = 'inside-sweet-spot'): GameState {
  const content = createTestRegistry();
  const entered = advance(
    createTestState(seed, content),
    { type: 'ENTER_BUILDING', buildingId: sweetSpot },
    content,
  );
  if (entered.error) throw new Error(entered.error.message);
  return entered.state;
}

describe('ENTER_BUILDING and EXIT_BUILDING', () => {
  it('are registered as domain commands and events', () => {
    expect(COMMAND_TYPES).toContain('ENTER_BUILDING');
    expect(COMMAND_TYPES).toContain('EXIT_BUILDING');
    expect(DOMAIN_COMMAND_TYPES).toContain('ENTER_BUILDING');
    expect(DOMAIN_COMMAND_TYPES).toContain('EXIT_BUILDING');
    expect(GAME_EVENT_TYPES).toContain('BuildingEntered');
    expect(GAME_EVENT_TYPES).toContain('BuildingExited');
  });

  it('enters at the interior spawn facing up without time, RNG, or resource changes', () => {
    const content = createTestRegistry();
    const base = mutateState(createTestState('enter-building', content), (draft) => {
      draft.player.x = 104;
      draft.player.y = 88;
      draft.player.facing = 'up';
      draft.money = 77;
      draft.heat = 12;
      draft.inventory = { ['sour-strawberry' as never]: 3 };
      draft.stats.salesCompleted = 2;
    });
    const snapshot = JSON.parse(JSON.stringify(base));
    const result = advance(
      base,
      { type: 'ENTER_BUILDING', buildingId: sweetSpot },
      content,
    );
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.player).toMatchObject({
      districtId: 'downtown',
      interiorId: 'downtown-sweet-spot',
      x: 88,
      y: 56,
      facing: 'up',
    });
    expect(next.clock).toEqual(base.clock);
    expect(next.rng).toEqual(base.rng);
    expect(next.money).toBe(77);
    expect(next.heat).toBe(12);
    expect(next.inventory).toEqual(base.inventory);
    expect(next.stats).toEqual(base.stats);
    expect(next.districts).toEqual(base.districts);
    expect(result.events).toEqual([
      {
        type: 'BuildingEntered',
        buildingId: 'downtown-sweet-spot',
        districtId: 'downtown',
      },
    ]);
    expect(base).toEqual(snapshot);
    expect(validateGameState(next, content)).toEqual([]);
  });

  it('exits to the exterior position facing down without time, RNG, or resource changes', () => {
    const content = createTestRegistry();
    const base = interiorState('exit-building');
    const mutated = mutateState(base, (draft) => {
      draft.player.x = 88;
      draft.player.y = 80;
      draft.player.facing = 'down';
    });
    const snapshot = JSON.parse(JSON.stringify(mutated));
    const result = advance(mutated, { type: 'EXIT_BUILDING' }, content);
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.player).toMatchObject({
      districtId: 'downtown',
      x: 104,
      y: 88,
      facing: 'down',
    });
    expect('interiorId' in next.player).toBe(false);
    expect(next.clock).toEqual(mutated.clock);
    expect(next.rng).toEqual(mutated.rng);
    expect(next.money).toBe(mutated.money);
    expect(result.events).toEqual([
      {
        type: 'BuildingExited',
        buildingId: 'downtown-sweet-spot',
        districtId: 'downtown',
      },
    ]);
    expect(mutated).toEqual(snapshot);
    expect(validateGameState(next, content)).toEqual([]);
  });

  it('rejects invalid building commands unchanged', () => {
    const content = createTestRegistry();
    const outside = createTestState('invalid-building', content);
    const inside = interiorState('invalid-building-inside');
    const encounter = mutateState(outside, (draft) => {
      draft.status = 'policeEncounter';
      draft.heat = 100;
      draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    });
    const jailed = mutateState(outside, (draft) => {
      draft.status = 'jailed';
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
    });

    const cases: Array<{
      state: GameState;
      command: Parameters<typeof transition>[1];
      code: string;
    }> = [
      {
        state: outside,
        command: { type: 'ENTER_BUILDING', buildingId: buildingId('ghost-building') },
        code: 'UNKNOWN_BUILDING',
      },
      {
        state: outside,
        command: { type: 'ENTER_BUILDING', buildingId: uptownConfectionery },
        code: 'WRONG_DISTRICT',
      },
      {
        state: inside,
        command: { type: 'ENTER_BUILDING', buildingId: sweetSpot },
        code: 'ALREADY_INSIDE',
      },
      {
        state: outside,
        command: { type: 'EXIT_BUILDING' },
        code: 'NOT_INSIDE',
      },
      {
        state: encounter,
        command: { type: 'ENTER_BUILDING', buildingId: sweetSpot },
        code: 'INVALID_STATUS',
      },
      {
        state: encounter,
        command: { type: 'EXIT_BUILDING' },
        code: 'INVALID_STATUS',
      },
      {
        state: jailed,
        command: { type: 'ENTER_BUILDING', buildingId: sweetSpot },
        code: 'INVALID_STATUS',
      },
      {
        state: jailed,
        command: { type: 'EXIT_BUILDING' },
        code: 'INVALID_STATUS',
      },
    ];

    for (const entry of cases) {
      const result = advance(entry.state, entry.command, content);
      expect(result.error?.code, `${entry.code}:${JSON.stringify(entry.command)}`).toBe(
        entry.code,
      );
      expect(result.state).toEqual(entry.state);
    }
  });

  it('travel clears interior state while keeping district travel rules', () => {
    const content = createTestRegistry();
    const inside = interiorState('travel-from-building');
    const result = advance(
      inside,
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('uptown') },
      content,
    );
    expect(result.error).toBeUndefined();
    expect(result.state.player).toMatchObject({
      districtId: 'uptown',
      x: 96,
      y: 112,
      facing: 'down',
    });
    expect('interiorId' in result.state.player).toBe(false);
    expect(result.state.clock).toEqual({ day: 1, minutes: 510 });
    expect(result.state.rng).toEqual(inside.rng);
    expect(result.events).toEqual([
      { type: 'DistrictTraveled', fromDistrictId: 'downtown', toDistrictId: 'uptown' },
      { type: 'ClockAdvanced', minutes: 30, clock: { day: 1, minutes: 510 } },
    ]);
  });
});

describe('interior state validation and position sanitization', () => {
  it('rejects unknown or wrong-district building interiors', () => {
    const content = createTestRegistry();
    const inside = interiorState('validate-building');
    expect(validateGameState(inside, content)).toEqual([]);

    const unknown = mutateState(inside, (draft) => {
      draft.player.interiorId = buildingId('ghost-building');
    });
    expect(validateGameState(unknown, content).join('\n')).toMatch(
      /player references unknown building 'ghost-building'/,
    );

    const wrongDistrict = mutateState(inside, (draft) => {
      draft.player.interiorId = uptownConfectionery;
    });
    expect(validateGameState(wrongDistrict, content).join('\n')).toMatch(
      /interiorId 'uptown-confectionery' belongs to district 'uptown', not 'downtown'/,
    );
  });

  it('sanitizes invalid interior positions to the building spawn and keeps valid ones', () => {
    const content = createTestRegistry();
    const inside = interiorState('sanitize-building');
    const valid = sanitizeLoadedPosition(inside, content);
    expect(valid.state).toEqual(inside);
    expect(valid.notifications).toEqual([]);

    for (const [x, y] of [
      [8, 8],
      [88, 104],
      [-50, 50],
      [9999, 56],
    ] as const) {
      const invalid = mutateState(inside, (draft) => {
        draft.player.x = x;
        draft.player.y = y;
      });
      const sanitized = sanitizeLoadedPosition(invalid, content);
      expect(sanitized.state.player).toMatchObject({
        interiorId: 'downtown-sweet-spot',
        x: 88,
        y: 56,
      });
      expect(sanitized.notifications).toEqual([
        {
          type: 'NotificationRaised',
          code: 'POSITION_RESET',
          message:
            'Saved position was out of bounds or blocked by a solid tile; moved to the building spawn point.',
        },
      ]);
    }
  });
});

describe('schema v4 -> v5 interior migration', () => {
  it('migrates schema v4 to v5 preserving state and metadata without adding interiorId', () => {
    const content = createTestRegistry();
    const state = createTestState('v4-to-v5', content);
    state.money = 88;
    state.heat = 17;
    state.player.level = 2;
    state.player.xp = 12;
    const legacy = {
      ...makeEnvelope(state, {
        schemaVersion: 4,
        contentVersion: '1.5.0',
        saveId: 'save-v4',
        slotId: 'slot-2',
        savedAt: '2026-08-01T12:00:00.000Z',
        playtimeMs: 1234,
      }),
    } as unknown as RawSaveEnvelope;
    const original = JSON.parse(JSON.stringify(legacy));

    const migrated = migrateV4ToV5(legacy);
    expect(migrated.schemaVersion).toBe(5);
    expect(migrated.contentVersion).toBe('1.5.0');
    expect(migrated.saveId).toBe('save-v4');
    expect(migrated.slotId).toBe('slot-2');
    expect(migrated.savedAt).toBe('2026-08-01T12:00:00.000Z');
    expect(migrated.playtimeMs).toBe(1234);
    expect(migrated.state).toEqual(state);
    expect(
      Object.prototype.hasOwnProperty.call(
        (migrated.state as GameState).player,
        'interiorId',
      ),
    ).toBe(false);
    expect(validateGameState(migrated.state as GameState, content)).toEqual([]);
    expect(legacy).toEqual(original);

    const viaRegistry = defaultMigrationRegistry.migrate(legacy, { content });
    expect(viaRegistry.schemaVersion).toBe(6);
    expect(viaRegistry.state).toEqual(state);
  });

  it('preserves a valid schema v5 interior state through migration registry', () => {
    const content = createTestRegistry();
    const inside = interiorState('v5-inside');
    const envelope = {
      ...makeEnvelope(inside, {
        schemaVersion: 5,
        saveId: 'save-v5-inside',
      }),
    } as unknown as RawSaveEnvelope;
    const migrated = defaultMigrationRegistry.migrate(envelope, { content });
    expect(migrated.schemaVersion).toBe(6);
    expect((migrated.state as GameState).player).toMatchObject({
      interiorId: 'downtown-sweet-spot',
      x: 88,
      y: 56,
      facing: 'up',
    });
    expect(validateGameState(migrated.state as GameState, content)).toEqual([]);
  });
});
