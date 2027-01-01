import { describe, expect, it } from 'vitest';
import {
  COMMAND_TYPES,
  DOMAIN_COMMAND_TYPES,
  GAME_EVENT_TYPES,
  channelId,
  districtId,
  interactionId,
  itemId,
  nextRandom,
  npcId,
  shouldAutosave,
  transition,
  travelToDistrictHandler,
  type Command,
  type GameState,
} from '@core/index';
import {
  advance,
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

const downtown = districtId('downtown');
const uptown = districtId('uptown');

function rngNext(state: Pick<GameState, 'rng'>): number {
  const copy = { s: state.rng.s };
  return nextRandom(copy);
}

describe('TRAVEL_TO_DISTRICT', () => {
  it('is registered in command/event catalogs and time-cost mappings', () => {
    expect(COMMAND_TYPES).toContain('TRAVEL_TO_DISTRICT');
    expect(DOMAIN_COMMAND_TYPES).toContain('TRAVEL_TO_DISTRICT');
    expect(GAME_EVENT_TYPES).toContain('DistrictTraveled');
  });

  it('moves to the destination spawn facing down, marks it visited, and advances time without RNG', () => {
    const content = createTestRegistry();
    const base = mutateState(createTestState('travel-success', content), (draft) => {
      draft.player.facing = 'left';
      draft.player.x = 112;
      draft.player.y = 96;
    });
    const snapshot = JSON.parse(JSON.stringify(base));
    const nextRollBefore = rngNext(base);
    const result = advance(
      base,
      { type: 'TRAVEL_TO_DISTRICT', districtId: uptown },
      content,
    );
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.player).toMatchObject({
      districtId: 'uptown',
      x: 96,
      y: 112,
      facing: 'down',
    });
    expect(next.districts[uptown]).toEqual({ visited: true });
    expect(next.districts[downtown]).toEqual({ visited: true });
    expect(next.clock).toEqual({ day: 1, minutes: 510 });
    expect(next.rng).toEqual(base.rng);
    expect(rngNext(next)).toBe(nextRollBefore);
    expect(next.money).toBe(base.money);
    expect(next.heat).toBe(base.heat);
    expect(next.reputation).toBe(base.reputation);
    expect(next.inventory).toEqual(base.inventory);
    expect(next.npcs).toEqual(base.npcs);
    expect(next.stats).toEqual(base.stats);
    expect(result.events).toEqual([
      { type: 'DistrictTraveled', fromDistrictId: 'downtown', toDistrictId: 'uptown' },
      { type: 'ClockAdvanced', minutes: 30, clock: { day: 1, minutes: 510 } },
    ]);
    // Input state is never mutated by a pure transition.
    expect(base).toEqual(snapshot);
  });

  it('can travel back and preserves existing visited flags/progress', () => {
    const content = createTestRegistry();
    const base = mutateState(createTestState('travel-back', content), (draft) => {
      (draft.districts as Record<string, { visited: boolean }>).uptown = {
        visited: true,
      };
      draft.money = 88;
      draft.stats.salesCompleted = 4;
    });
    const there = advance(
      base,
      { type: 'TRAVEL_TO_DISTRICT', districtId: uptown },
      content,
    );
    expect(there.error).toBeUndefined();
    const back = advance(
      there.state,
      { type: 'TRAVEL_TO_DISTRICT', districtId: downtown },
      content,
    );
    expect(back.error).toBeUndefined();
    expect(back.state.player).toMatchObject({
      districtId: 'downtown',
      x: 80,
      y: 96,
      facing: 'down',
    });
    expect(back.state.districts).toEqual({
      downtown: { visited: true },
      uptown: { visited: true },
    });
    expect(back.state.money).toBe(88);
    expect(back.state.stats.salesCompleted).toBe(4);
    expect(back.events[0]).toEqual({
      type: 'DistrictTraveled',
      fromDistrictId: 'uptown',
      toDistrictId: 'downtown',
    });
  });

  it('rolls over the day and qualifies for day-rollover autosave', () => {
    const content = createTestRegistry();
    const base = mutateState(createTestState('travel-rollover', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
    });
    const result = advance(
      base,
      { type: 'TRAVEL_TO_DISTRICT', districtId: uptown },
      content,
    );
    expect(result.error).toBeUndefined();
    expect(result.state.clock).toEqual({ day: 2, minutes: 25 });
    expect(result.events).toEqual([
      { type: 'DistrictTraveled', fromDistrictId: 'downtown', toDistrictId: 'uptown' },
      { type: 'ClockAdvanced', minutes: 30, clock: { day: 2, minutes: 25 } },
    ]);
    expect(
      shouldAutosave(
        base,
        result,
        { type: 'TRAVEL_TO_DISTRICT', districtId: uptown },
      ),
    ).toBe(true);
  });

  it('rejects unknown destination, same district, and non-playing statuses without changes', () => {
    const content = createTestRegistry();
    const base = createTestState('travel-invalid', content);
    const encounter = mutateState(base, (draft) => {
      draft.status = 'policeEncounter';
      draft.heat = 100;
      draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    });
    const jailed = mutateState(base, (draft) => {
      draft.status = 'jailed';
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
    });
    const cases: Array<{ state: GameState; command: Command }> = [
      { state: base, command: { type: 'TRAVEL_TO_DISTRICT', districtId: downtown } },
      {
        state: base,
        command: { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('ghost-district') },
      },
      { state: base, command: { type: 'TRAVEL_TO_DISTRICT', districtId: '' as never } },
      { state: encounter, command: { type: 'TRAVEL_TO_DISTRICT', districtId: uptown } },
      { state: jailed, command: { type: 'TRAVEL_TO_DISTRICT', districtId: uptown } },
    ];
    for (const testCase of cases) {
      const snapshot = JSON.parse(JSON.stringify(testCase.state));
      const result = transition(testCase.state, testCase.command, { content });
      expect(result.error, JSON.stringify(testCase.command)).toBeDefined();
      expect(result.state).toEqual(snapshot);
      expect(result.state.rng).toEqual(snapshot.rng);
      expect(result.state.clock).toEqual(snapshot.clock);
      expect(result.state.districts).toEqual(snapshot.districts);
      expect(result.events).toEqual([]);
    }
  });

  it('rejects direct handler calls outside playing status without RNG/time changes', () => {
    const content = createTestRegistry();
    const base = createTestState('travel-direct', content);
    for (const status of ['policeEncounter', 'jailed'] as const) {
      const state = mutateState(base, (draft) => {
        draft.status = status;
        if (status === 'policeEncounter') {
          draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
        } else {
          draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
        }
      });
      const snapshot = JSON.parse(JSON.stringify(state));
      const result = travelToDistrictHandler(
        state,
        { type: 'TRAVEL_TO_DISTRICT', districtId: uptown },
        content,
      );
      expect(result.error).toBeDefined();
      expect(result.state).toEqual(snapshot);
      expect(result.events).toEqual([]);
    }
  });

  it('leaves existing encounter and jail gates effective for travel', () => {
    const content = createTestRegistry();
    const base = createTestState('travel-gates', content);
    const encounter = mutateState(base, (draft) => {
      draft.status = 'policeEncounter';
      draft.heat = 100;
      draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    });
    expect(
      advance(encounter, { type: 'TRAVEL_TO_DISTRICT', districtId: uptown }, content)
        .error,
    ).toBeDefined();
    const jailed = advance(encounter, { type: 'ACCEPT_ARREST' }, content).state;
    expect(
      advance(jailed, { type: 'TRAVEL_TO_DISTRICT', districtId: uptown }, content)
        .error,
    ).toBeDefined();
    // Unrelated runtime maps stay intact even when direct command references them.
    const snapshot = JSON.parse(JSON.stringify(jailed));
    const result = advance(
      jailed,
      {
        type: 'SELL_CANDY',
        candyId: itemId('salted-caramel'),
        channelId: channelId('street'),
        npcId: npcId('jules'),
        quantity: 1,
      },
      content,
    );
    expect(result.error).toBeDefined();
    expect(result.state).toEqual(snapshot);
    expect(interactionId('uptown-charity')).toBe('uptown-charity');
  });
});
