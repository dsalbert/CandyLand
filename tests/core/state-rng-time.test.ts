import { describe, expect, it } from 'vitest';
import {
  advanceClock,
  channelId,
  createInitialState,
  createRngState,
  districtId,
  formatGameClock,
  gameIdFromSeed,
  getActionTimeCostMinutes,
  hashSeed,
  interactionId,
  itemId,
  nextRandom,
  npcId,
  skillId,
  transition,
  validateGameState,
  type Command,
} from '@core/index';
import {
  advance,
  cloneDataset,
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

describe('initial state and invariants', () => {
  it('creates the documented default new game without eventLog or schemaVersion', () => {
    const content = createTestRegistry();
    const state = createInitialState('candyland', content);

    expect(state.gameId).toBe('game-4b7da67f');
    expect(state.seed).toBe('candyland');
    expect(state.status).toBe('playing');
    expect(state.clock).toEqual({ day: 1, minutes: 480 });
    expect(formatGameClock(state.clock)).toBe('Day 1 08:00');
    expect(state.money).toBe(30);
    expect(state.heat).toBe(0);
    expect(state.reputation).toBe(0);
    expect(state.inventory).toEqual({ [itemId('sour-strawberry')]: 10 });
    expect(Object.prototype.hasOwnProperty.call(state, 'eventLog')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(state, 'schemaVersion')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(state, 'jail')).toBe(false);
    expect(state.police).toEqual({ nextEncounterSeq: 1 });
    expect(state.flags).toEqual({ firstSaleCompleted: false, metSupplier: false });
    expect(state.stats).toEqual({
      salesCompleted: 0,
      salesRejected: 0,
      totalEarned: 0,
      totalDonated: 0,
      bribesAttempted: 0,
    });
    expect(state.districts[state.player.districtId]).toEqual({ visited: true });
    expect(state.districts[districtId('downtown')]).toEqual({ visited: true });
    expect(state.districts[districtId('uptown')]).toEqual({ visited: false });
    expect(state.npcs[npcId('mara')]).toEqual({ relationship: 0, interactions: 0 });
    expect(state.npcs[npcId('jules')]).toEqual({ relationship: 0, interactions: 0 });
    expect(state.channels[channelId('street')]).toEqual({
      unlocked: true,
      salesCompleted: 0,
    });
    expect(state.player).toMatchObject({
      districtId: 'downtown',
      x: 80,
      y: 96,
      facing: 'down',
      level: 1,
      xp: 0,
      skillPoints: 0,
    });
    expect(validateGameState(state, content)).toEqual([]);
  });

  it('derives deterministic game identifiers from the seed', () => {
    const content = createTestRegistry();
    const a = createInitialState('same-seed', content);
    const b = createInitialState('same-seed', content);
    const c = createInitialState('other-seed', content);
    expect(a).toEqual(b);
    expect(a.gameId).toBe(b.gameId);
    expect(a.gameId).not.toBe(c.gameId);
    expect(a.gameId).toBe(gameIdFromSeed('same-seed'));
    expect(hashSeed('candyland')).toBe(1266525823);
  });

  it('reports invalid state invariants', () => {
    const content = createTestRegistry();
    const base = createTestState('invariants', content);

    expect(validateGameState(mutateState(base, (draft) => {
      draft.money = -1;
      draft.heat = 101;
      draft.inventory = { [itemId('ghost-candy')]: 2 };
    }), content).join(' ')).toMatch(/money|heat|ghost-candy/);

    expect(validateGameState(mutateState(base, (draft) => {
      draft.inventory = { [itemId('sour-strawberry')]: 0 };
    }), content).join(' ')).toMatch(/positive integer/);

    expect(validateGameState(mutateState(base, (draft) => {
      draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    }), content).join(' ')).toMatch(/encounterId/);

    expect(validateGameState(mutateState(base, (draft) => {
      (draft as unknown as Record<string, unknown>).schemaVersion = 1;
      (draft as unknown as Record<string, unknown>).eventLog = [];
      (draft as unknown as Record<string, unknown>).activeDialogue = {
        treeId: 'mara-dialogue',
        nodeId: 'greeting',
      };
    }), content).join(' ')).toMatch(/schemaVersion|eventLog/);
    expect(validateGameState(mutateState(base, (draft) => {
      (draft as unknown as Record<string, unknown>).activeDialogue = {
        treeId: 'mara-dialogue',
        nodeId: 'greeting',
      };
    }), content).join(' ')).toMatch(/activeDialogue/);
  });
});

describe('seeded RNG', () => {
  it('matches the documented QA first-roll values', () => {
    const candyland = createRngState('candyland');
    const lucky = createRngState('lucky');
    expect(Number(nextRandom(candyland).toFixed(6))).toBe(0.155682);
    expect(Number(nextRandom(lucky).toFixed(6))).toBe(0.966211);
    expect(hashSeed('lucky')).toBe(4145780523);
  });

  it('is repeatable and resumes from serialized state', () => {
    const first = createRngState('repeat-seed');
    const second = createRngState('repeat-seed');
    const rollsA = [
      nextRandom(first),
      nextRandom(first),
      nextRandom(first),
      nextRandom(first),
      nextRandom(first),
    ];
    const rollsB = [
      nextRandom(second),
      nextRandom(second),
      nextRandom(second),
      nextRandom(second),
      nextRandom(second),
    ];
    expect(rollsA).toEqual(rollsB);

    const running = createRngState('repeat-seed');
    nextRandom(running);
    nextRandom(running);
    const resumed = JSON.parse(JSON.stringify(running)) as { s: number };
    const resumedRolls = [nextRandom(resumed), nextRandom(resumed), nextRandom(resumed)];
    expect(resumedRolls).toEqual(rollsA.slice(2));
  });

  it('keeps rng and state unchanged on invalid commands', () => {
    const content = createTestRegistry();
    const state = createTestState('isolation', content);
    const snapshot = JSON.parse(JSON.stringify(state));
    const nextBefore = nextRandom(createRngStateFromState(state));

    const invalidCommands: Command[] = [
      { type: 'SELL_CANDY', candyId: itemId('sour-strawberry'), channelId: channelId('street'), npcId: npcId('mara'), quantity: 0 },
      { type: 'SELL_CANDY', candyId: itemId('sour-strawberry'), channelId: channelId('street'), npcId: npcId('mara'), quantity: -1 },
      { type: 'SELL_CANDY', candyId: itemId('sour-strawberry'), channelId: channelId('street'), npcId: npcId('mara'), quantity: 1.5 },
      { type: 'SELL_CANDY', candyId: itemId('sour-strawberry'), channelId: channelId('street'), npcId: npcId('mara'), quantity: Number.NaN },
      { type: 'SELL_CANDY', candyId: itemId('sour-strawberry'), channelId: channelId('street'), npcId: npcId('mara'), quantity: Number.POSITIVE_INFINITY },
      { type: 'SELL_CANDY', candyId: itemId('sour-strawberry'), channelId: channelId('street'), npcId: npcId('mara'), quantity: 11 },
      { type: 'SELL_CANDY', candyId: itemId('unknown-candy'), channelId: channelId('street'), npcId: npcId('mara'), quantity: 1 },
      { type: 'BUY_CANDY_STOCK', supplierId: interactionId('candy-wholesaler'), quantity: 0 },
      { type: 'BUY_CANDY_STOCK', supplierId: interactionId('candy-wholesaler'), quantity: 2.5 },
      { type: 'DONATE_CHARITY', charityId: interactionId('city-charity'), amount: 1 },
      { type: 'OFFER_BRIBE' },
      { type: 'ACCEPT_ARREST' },
      { type: 'BRIBE_POLICE' },
      { type: 'PAY_BAIL' },
      { type: 'SERVE_JAIL_TIME' },
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('downtown') },
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('ghost-district') },
      { type: 'LEARN_SKILL', skillId: skillId('smooth-talker') },
      { type: 'LEARN_SKILL', skillId: skillId('ghost-skill') },
      { type: 'RESOLVE_POLICE_ENCOUNTER' } as unknown as Command,
    ];

    for (const command of invalidCommands) {
      const result = transition(state, command, { content });
      expect(result.error, command.type).toBeDefined();
      expect(result.state).toEqual(snapshot);
      expect(result.state.rng).toEqual(snapshot.rng);
      expect(result.events).toEqual([]);
      expect(nextRandom(createRngStateFromState(state))).toBe(nextBefore);
    }
  });

  it('generates deterministic encounter-1 and encounter-2 identifiers', () => {
    const content = createTestRegistry();
    const seed = 'candyland';
    let state = mutateState(createTestState(seed, content), (draft) => {
      draft.heat = 99;
      draft.inventory[itemId('sour-strawberry')] = 2;
    });
    const first = advance(state, {
      type: 'SELL_CANDY',
      candyId: itemId('sour-strawberry'),
      channelId: channelId('street'),
      npcId: npcId('mara'),
      quantity: 1,
    }, content);
    expect(first.error).toBeUndefined();
    expect(first.state.heat).toBe(100);
    expect(first.state.status).toBe('policeEncounter');
    expect(first.state.police.encounterId).toBe('encounter-1');
    expect(first.state.police.nextEncounterSeq).toBe(2);
    expect(first.events.some((event) => event.type === 'PoliceEncounterStarted')).toBe(true);

    state = mutateState(first.state, (draft) => {
      draft.status = 'playing';
      delete draft.police.encounterId;
      draft.heat = 99;
    });
    const second = advance(state, {
      type: 'SELL_CANDY',
      candyId: itemId('sour-strawberry'),
      channelId: channelId('street'),
      npcId: npcId('mara'),
      quantity: 1,
    }, content);
    expect(second.state.police.encounterId).toBe('encounter-2');
    expect(second.state.police.nextEncounterSeq).toBe(3);
  });
});

describe('action-based time', () => {
  it('rolls over at 1440 minutes and formats 24-hour clocks', () => {
    expect(advanceClock({ day: 1, minutes: 1430 }, 60)).toEqual({ day: 2, minutes: 50 });
    expect(formatGameClock({ day: 2, minutes: 50 })).toBe('Day 2 00:50');
    expect(formatGameClock({ day: 1, minutes: 0 })).toBe('Day 1 00:00');
    expect(formatGameClock({ day: 1, minutes: 1439 })).toBe('Day 1 23:59');
    expect(formatGameClock({ day: 12, minutes: 5 })).toBe('Day 12 00:05');
    expect(() => advanceClock({ day: 1, minutes: 0 }, -1)).toThrow();
    expect(() => advanceClock({ day: 1, minutes: 0 }, 1.5)).toThrow();
  });

  it('exposes the documented configured time costs', () => {
    const balance = createTestRegistry().balance;
    expect(getActionTimeCostMinutes('SELL_CANDY', balance)).toBe(10);
    expect(getActionTimeCostMinutes('BUY_CANDY_STOCK', balance)).toBe(5);
    expect(getActionTimeCostMinutes('DONATE_CHARITY', balance)).toBe(5);
    expect(getActionTimeCostMinutes('OFFER_BRIBE', balance)).toBe(5);
    expect(getActionTimeCostMinutes('BRIBE_POLICE', balance)).toBe(5);
    expect(getActionTimeCostMinutes('PAY_BAIL', balance)).toBe(10);
    expect(getActionTimeCostMinutes('REST_OR_ADVANCE_TIME', balance)).toBe(60);
    expect(getActionTimeCostMinutes('TRAVEL_TO_DISTRICT', balance)).toBe(30);
    expect(getActionTimeCostMinutes('LEARN_SKILL', balance)).toBe(15);
  });

  it('applies rest rollover and leaves time unchanged for frame sync', () => {
    const content = createTestRegistry();
    const base = mutateState(createTestState('time', content), (draft) => {
      draft.clock = { day: 1, minutes: 1430 };
    });
    const rested = advance(base, { type: 'REST_OR_ADVANCE_TIME' }, content);
    expect(rested.error).toBeUndefined();
    expect(rested.state.clock).toEqual({ day: 2, minutes: 50 });
    expect(rested.events).toContainEqual({
      type: 'ClockAdvanced',
      minutes: 60,
      clock: { day: 2, minutes: 50 },
    });

    const before = createTestState('sync', content);
    const moved = advance(before, {
      type: 'SYNC_PLAYER_TRANSFORM',
      x: 120,
      y: 130,
      facing: 'left',
    }, content);
    expect(moved.error).toBeUndefined();
    expect(moved.events).toEqual([]);
    expect(moved.state.clock).toEqual(before.clock);
    expect(moved.state.rng).toEqual(before.rng);
    expect(moved.state.player).toMatchObject({ x: 120, y: 130, facing: 'left' });

    const faced = advance(moved.state, { type: 'SET_PLAYER_FACING', facing: 'right' }, content);
    expect(faced.error).toBeUndefined();
    expect(faced.events).toEqual([]);
    expect(faced.state.clock).toEqual(before.clock);
    expect(faced.state.rng).toEqual(before.rng);
    expect(faced.state.player.facing).toBe('right');
  });

  it('does not advance time on rejected commands', () => {
    const content = createTestRegistry();
    const base = createTestState('reject-time', content);
    const rejected = advance(base, {
      type: 'SELL_CANDY',
      candyId: itemId('sour-strawberry'),
      channelId: channelId('street'),
      npcId: npcId('mara'),
      quantity: 0,
    }, content);
    expect(rejected.error).toBeDefined();
    expect(rejected.state.clock).toEqual(base.clock);
    expect(() => cloneDataset()).not.toThrow();
  });
});

function createRngStateFromState(state: { rng: { s: number } }): { s: number } {
  return { s: state.rng.s };
}
