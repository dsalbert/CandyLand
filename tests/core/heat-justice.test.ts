import { describe, expect, it } from 'vitest';
import {
  COMMAND_TYPES,
  ContentRegistry,
  DOMAIN_COMMAND_TYPES,
  GAME_EVENT_TYPES,
  applyPassiveHeatDecay,
  bribePoliceHandler,
  channelId,
  cloneGameState,
  createRngState,
  getActionTimeCostMinutes,
  itemId,
  nextRandom,
  npcId,
  payBailHandler,
  serveJailTimeHandler,
  shouldAutosave,
  validateGameState,
  type Command,
  type GameState,
} from '@core/index';
import {
  advance,
  cloneDataset,
  createTestRegistry,
  createTestState,
  findSeed,
  mutateState,
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const saltedCaramel = itemId('salted-caramel');
const street = channelId('street');
const mara = npcId('mara');

function makeEncounter(
  seed: string,
  content = createTestRegistry(),
  mutate?: (draft: GameState) => void,
): GameState {
  return mutateState(createTestState(seed, content), (draft) => {
    draft.status = 'policeEncounter';
    draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    draft.heat = 100;
    mutate?.(draft);
  });
}

function makeJailed(
  content = createTestRegistry(),
  options: {
    seed?: string;
    clock?: { day: number; minutes: number };
    money?: number;
    heat?: number;
    releaseDay?: number;
    bailAmount?: number;
  } = {},
): GameState {
  const {
    seed = 'jailed-state',
    clock = { day: 1, minutes: 480 },
    money = 150,
    heat = 25,
    releaseDay = 2,
    bailAmount = 100,
  } = options;
  return mutateState(createTestState(seed, content), (draft) => {
    draft.status = 'jailed';
    draft.clock = clock;
    draft.money = money;
    draft.heat = heat;
    draft.jail = { releaseDay, bailAmount, trialUsed: false };
    delete draft.police.encounterId;
  });
}

function rngAfterOneDraw(seed: string): { s: number } {
  const rng = createRngState(seed);
  nextRandom(rng);
  return rng;
}

describe('justice command and event catalogs', () => {
  it('registers new domain commands, events, and time costs', () => {
    for (const type of ['BRIBE_POLICE', 'PAY_BAIL', 'SERVE_JAIL_TIME'] as const) {
      expect(COMMAND_TYPES).toContain(type);
      expect(DOMAIN_COMMAND_TYPES).toContain(type);
    }
    for (const type of [
      'HeatDecayed',
      'ProactiveBribeAccepted',
      'ProactiveBribeRejected',
      'JailBooked',
      'BailPaid',
      'JailTimeServed',
    ] as const) {
      expect(GAME_EVENT_TYPES).toContain(type);
    }
    const content = createTestRegistry();
    expect(getActionTimeCostMinutes('BRIBE_POLICE', content.balance)).toBe(5);
    expect(getActionTimeCostMinutes('PAY_BAIL', content.balance)).toBe(10);
  });
});

describe('deterministic passive heat decay', () => {
  it('decays heat at an hour boundary after ClockAdvanced without RNG', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('decay-hour', content), (draft) => {
      draft.clock = { day: 1, minutes: 480 };
      draft.heat = 10;
    });
    const result = advance(state, { type: 'REST_OR_ADVANCE_TIME' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.clock).toEqual({ day: 1, minutes: 540 });
    expect(result.state.heat).toBe(9);
    expect(result.state.rng).toEqual(state.rng);
    expect(result.events).toEqual([
      { type: 'ClockAdvanced', minutes: 60, clock: { day: 1, minutes: 540 } },
      { type: 'HeatDecayed', amount: 1, heat: 9 },
      { type: 'HeatChanged', heat: 9, delta: -1, label: 'Low' },
    ]);
  });

  it('clamps decay at zero using configured minutes per point', () => {
    const dataset = cloneDataset();
    dataset.balance.heatDecayMinutesPerPoint = 10;
    const content = new ContentRegistry(dataset);
    const state = mutateState(createTestState('decay-clamp', content), (draft) => {
      draft.clock = { day: 1, minutes: 480 };
      draft.heat = 2;
    });
    const result = advance(state, { type: 'REST_OR_ADVANCE_TIME' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.heat).toBe(0);
    expect(result.state.rng).toEqual(state.rng);
    expect(result.events).toContainEqual({ type: 'HeatDecayed', amount: 2, heat: 0 });
    expect(result.events).toContainEqual({
      type: 'HeatChanged',
      heat: 0,
      delta: -2,
      label: 'Low',
    });
  });

  it('emits decay events after day-rollover upkeep events', () => {
    const content = createTestRegistry();
    const home = channelId('home');
    const state = mutateState(createTestState('decay-upkeep', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
      draft.heat = 10;
      draft.money = 50;
      draft.channels[home]!.unlocked = true;
    });
    const result = advance(state, { type: 'REST_OR_ADVANCE_TIME' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.clock).toEqual({ day: 2, minutes: 55 });
    expect(result.state.money).toBe(40);
    expect(result.state.heat).toBe(9);
    expect(result.events).toEqual([
      { type: 'ClockAdvanced', minutes: 60, clock: { day: 2, minutes: 55 } },
      { type: 'UpkeepCharged', channelId: home, amount: 10, money: 40 },
      { type: 'MoneyChanged', money: 40, delta: -10 },
      { type: 'HeatDecayed', amount: 1, heat: 9 },
      { type: 'HeatChanged', heat: 9, delta: -1, label: 'Low' },
    ]);
  });

  it('does not decay on invalid, frame-sync, encounter, or jail paths', () => {
    const content = createTestRegistry();

    const invalidBase = mutateState(createTestState('decay-invalid', content), (draft) => {
      draft.clock = { day: 1, minutes: 480 };
      draft.heat = 10;
    });
    const invalid = advance(
      invalidBase,
      { type: 'SELL_CANDY', candyId: candy, channelId: street, npcId: mara, quantity: 0 },
      content,
    );
    expect(invalid.error).toBeDefined();
    expect(invalid.state.heat).toBe(10);
    expect(invalid.events).toEqual([]);

    const sync = advance(
      invalidBase,
      { type: 'SYNC_PLAYER_TRANSFORM', x: 81, y: 96, facing: 'down' },
      content,
    );
    expect(sync.error).toBeUndefined();
    expect(sync.state.heat).toBe(10);
    expect(sync.events).toEqual([]);

    const encounterBound = mutateState(createTestState('lucky', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
      draft.heat = 99;
      draft.inventory[candy] = 1;
    });
    const encounter = advance(
      encounterBound,
      { type: 'SELL_CANDY', candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      content,
    );
    expect(encounter.error).toBeUndefined();
    expect(encounter.state.status).toBe('policeEncounter');
    expect(encounter.events.some((event) => event.type === 'HeatDecayed')).toBe(false);

    const jailedBase = makeJailed(content, {
      clock: { day: 1, minutes: 1435 },
      heat: 30,
      money: 200,
    });
    const bail = advance(jailedBase, { type: 'PAY_BAIL' }, content);
    expect(bail.error).toBeUndefined();
    expect(bail.state.status).toBe('playing');
    expect(bail.state.heat).toBe(30);
    expect(bail.events.some((event) => event.type === 'HeatDecayed')).toBe(false);

    const serve = advance(
      makeJailed(content, { clock: { day: 1, minutes: 480 }, heat: 30 }),
      { type: 'SERVE_JAIL_TIME' },
      content,
    );
    expect(serve.error).toBeUndefined();
    expect(serve.state.status).toBe('playing');
    expect(serve.state.heat).toBe(30);
    expect(serve.events.some((event) => event.type === 'HeatDecayed')).toBe(false);

    // Direct helper only decays on forward clock movement while not clamping errors.
    const direct = mutateState(invalidBase, (draft) => {
      draft.clock = { day: 1, minutes: 540 };
    });
    const helperEvents = applyPassiveHeatDecay(direct, { day: 1, minutes: 480 }, content);
    expect(helperEvents.map((event) => event.type)).toEqual(['HeatDecayed', 'HeatChanged']);
    expect(direct.heat).toBe(9);
    expect(applyPassiveHeatDecay(direct, { day: 1, minutes: 540 }, content)).toEqual([]);
  });
});

describe('proactive bribery outside encounters', () => {
  it('succeeds with one RNG draw, deducts cost, reduces heat, and advances time', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! < 0.6, 1, 'proactive-success');
    const state = mutateState(createTestState(seed, content), (draft) => {
      draft.clock = { day: 1, minutes: 480 };
      draft.heat = 40;
      draft.money = 100;
    });
    const result = advance(state, { type: 'BRIBE_POLICE' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state).toMatchObject({
      status: 'playing',
      money: 70,
      heat: 15,
      clock: { day: 1, minutes: 485 },
      stats: { ...state.stats, bribesAttempted: 1 },
    });
    expect(result.state.rng).toEqual(rngAfterOneDraw(seed));
    expect(result.events).toEqual([
      { type: 'ProactiveBribeAccepted', cost: 30, heatReduction: 25, heat: 15, money: 70 },
      { type: 'MoneyChanged', money: 70, delta: -30 },
      { type: 'HeatChanged', heat: 15, delta: -25, label: 'Low' },
      { type: 'ClockAdvanced', minutes: 5, clock: { day: 1, minutes: 485 } },
    ]);
  });

  it('fails without deducting money, raises heat, and advances time', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! >= 0.6, 1, 'proactive-failure');
    const state = mutateState(createTestState(seed, content), (draft) => {
      draft.clock = { day: 1, minutes: 480 };
      draft.heat = 40;
      draft.money = 100;
    });
    const result = advance(state, { type: 'BRIBE_POLICE' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state).toMatchObject({
      status: 'playing',
      money: 100,
      heat: 60,
      clock: { day: 1, minutes: 485 },
    });
    expect(result.state.stats.bribesAttempted).toBe(1);
    expect(result.state.rng).toEqual(rngAfterOneDraw(seed));
    expect(result.events).toEqual([
      {
        type: 'ProactiveBribeRejected',
        message: 'The officer rejected your bribe.',
        heatIncrease: 20,
        heat: 60,
      },
      { type: 'HeatChanged', heat: 60, delta: 20, label: 'High' },
      { type: 'ClockAdvanced', minutes: 5, clock: { day: 1, minutes: 485 } },
    ]);
  });

  it('triggers a deterministic encounter when failed heat reaches the threshold', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! >= 0.6, 1, 'proactive-threshold');
    const state = mutateState(createTestState(seed, content), (draft) => {
      draft.clock = { day: 1, minutes: 1438 };
      draft.heat = 85;
      draft.money = 100;
    });
    const result = advance(state, { type: 'BRIBE_POLICE' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('policeEncounter');
    expect(result.state.police).toEqual({
      encounterId: 'encounter-1',
      nextEncounterSeq: 2,
    });
    expect(result.state.heat).toBe(100);
    expect(result.state.money).toBe(100);
    expect(result.state.clock).toEqual({ day: 2, minutes: 3 });
    expect(result.state.stats.bribesAttempted).toBe(1);
    expect(result.events).toEqual([
      {
        type: 'ProactiveBribeRejected',
        message: 'The officer rejected your bribe.',
        heatIncrease: 20,
        heat: 100,
      },
      { type: 'HeatChanged', heat: 100, delta: 15, label: 'Bust' },
      { type: 'ClockAdvanced', minutes: 5, clock: { day: 2, minutes: 3 } },
      { type: 'PoliceEncounterStarted', encounterId: 'encounter-1', heat: 100 },
    ]);
    expect(result.events.some((event) => event.type === 'HeatDecayed')).toBe(false);
  });

  it('rejects invalid proactive bribes without state, clock, RNG, or event changes', () => {
    const content = createTestRegistry();
    const base = mutateState(createTestState('proactive-invalid', content), (draft) => {
      draft.clock = { day: 1, minutes: 480 };
      draft.heat = 40;
      draft.money = 100;
    });
    const cases: Array<{ state: GameState; command: Command; code: string }> = [
      {
        state: mutateState(base, (draft) => {
          draft.heat = 0;
        }),
        command: { type: 'BRIBE_POLICE' },
        code: 'HEAT_TOO_LOW',
      },
      {
        state: mutateState(base, (draft) => {
          draft.money = 29;
        }),
        command: { type: 'BRIBE_POLICE' },
        code: 'INSUFFICIENT_FUNDS',
      },
      {
        state: mutateState(base, (draft) => {
          draft.status = 'policeEncounter';
          draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
        }),
        command: { type: 'BRIBE_POLICE' },
        code: 'INVALID_STATUS',
      },
      {
        state: makeJailed(content),
        command: { type: 'BRIBE_POLICE' },
        code: 'INVALID_STATUS',
      },
    ];
    for (const testCase of cases) {
      const snapshot = JSON.parse(JSON.stringify(testCase.state));
      const result = advance(testCase.state, testCase.command, content);
      expect(result.error?.code, testCase.code).toBe(testCase.code);
      expect(result.state).toEqual(snapshot);
      expect(result.state.rng).toEqual(snapshot.rng);
      expect(result.state.clock).toEqual(snapshot.clock);
      expect(result.events).toEqual([]);
    }

    const direct = bribePoliceHandler(
      cases[2]!.state,
      { type: 'BRIBE_POLICE' },
      content,
    );
    expect(direct.error?.code).toBe('INVALID_STATUS');
    expect(direct.state).toEqual(cases[2]!.state);
  });
});

describe('jail booking, confiscation, bail, and serving time', () => {
  it('books jail on ACCEPT_ARREST with deterministic terms, confiscation, heat reset, and events', () => {
    const content = createTestRegistry();
    const state = makeEncounter('accept-arrest', content, (draft) => {
      draft.clock = { day: 1, minutes: 480 };
      draft.money = 100;
      draft.heat = 100;
      draft.inventory = { [candy]: 10 };
    });
    const snapshot = JSON.parse(JSON.stringify(state));
    const result = advance(state, { type: 'ACCEPT_ARREST' }, content);
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.status).toBe('jailed');
    expect(next.jail).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: false });
    expect(next.money).toBe(75);
    expect(next.inventory[candy]).toBe(5);
    expect(next.heat).toBe(25);
    expect(next.clock).toEqual({ day: 1, minutes: 480 });
    expect(next.rng).toEqual(state.rng);
    expect(Object.prototype.hasOwnProperty.call(next.police, 'encounterId')).toBe(false);
    expect(next.stats.bribesAttempted).toBe(0);
    expect(result.events).toEqual([
      {
        type: 'PlayerArrested',
        encounterId: 'encounter-1',
        message: 'You accepted arrest.',
      },
      {
        type: 'JailBooked',
        bailAmount: 100,
        releaseDay: 2,
        moneyConfiscated: 25,
        candyConfiscated: 5,
        heat: 25,
        message: 'You accepted arrest.',
      },
      { type: 'MoneyChanged', money: 75, delta: -25 },
      { type: 'InventoryChanged', itemId: candy, quantity: 5, delta: -5 },
      { type: 'HeatChanged', heat: 25, delta: -75, label: 'Watch' },
    ]);
    expect(state).toEqual(snapshot);
  });

  it('supports zero-percent confiscation and clamps heat to configured booking heat', () => {
    const dataset = cloneDataset();
    dataset.balance.jail.confiscateMoneyPercent = 0;
    dataset.balance.jail.confiscateCandyPercent = 0;
    dataset.balance.jail.heatAfterBooking = 0;
    const content = new ContentRegistry(dataset);
    const state = makeEncounter('accept-arrest-zero', content, (draft) => {
      draft.money = 100;
      draft.heat = 100;
      draft.inventory = { [candy]: 10 };
    });
    const result = advance(state, { type: 'ACCEPT_ARREST' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.money).toBe(100);
    expect(result.state.inventory[candy]).toBe(10);
    expect(result.state.heat).toBe(0);
    expect(result.events.map((event) => event.type)).toEqual([
      'PlayerArrested',
      'JailBooked',
      'HeatChanged',
    ]);
    expect(result.events[1]).toMatchObject({
      type: 'JailBooked',
      moneyConfiscated: 0,
      candyConfiscated: 0,
      heat: 0,
    });
  });

  it('confiscates floor percentages in content item order and removes emptied stacks', () => {
    const content = createTestRegistry();
    const state = makeEncounter('accept-arrest-order', content, (draft) => {
      draft.money = 30;
      draft.heat = 100;
      draft.inventory = { [saltedCaramel]: 3, [candy]: 3 };
    });
    const result = advance(state, { type: 'ACCEPT_ARREST' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.money).toBe(23);
    expect(result.state.inventory).toEqual({
      [candy]: 2,
      [saltedCaramel]: 2,
    });
    expect(result.events.map((event) => event.type)).toEqual([
      'PlayerArrested',
      'JailBooked',
      'MoneyChanged',
      'InventoryChanged',
      'InventoryChanged',
      'HeatChanged',
    ]);
    expect(result.events[2]).toEqual({ type: 'MoneyChanged', money: 23, delta: -7 });
    expect(result.events[3]).toEqual({
      type: 'InventoryChanged',
      itemId: candy,
      quantity: 2,
      delta: -1,
    });
    expect(result.events[4]).toEqual({
      type: 'InventoryChanged',
      itemId: saltedCaramel,
      quantity: 2,
      delta: -1,
    });
    expect(result.events[1]).toMatchObject({
      type: 'JailBooked',
      moneyConfiscated: 7,
      candyConfiscated: 2,
    });

    const fullDataset = cloneDataset();
    fullDataset.balance.jail.confiscateCandyPercent = 100;
    const fullContent = new ContentRegistry(fullDataset);
    const emptied = advance(
      makeEncounter('accept-arrest-empty', fullContent, (draft) => {
        draft.money = 0;
        draft.inventory = { [saltedCaramel]: 2, [candy]: 5 };
      }),
      { type: 'ACCEPT_ARREST' },
      fullContent,
    );
    expect(emptied.state.inventory).toEqual({});
    expect(emptied.events).toContainEqual({
      type: 'InventoryChanged',
      itemId: candy,
      quantity: 0,
      delta: -5,
    });
    expect(emptied.events).toContainEqual({
      type: 'InventoryChanged',
      itemId: saltedCaramel,
      quantity: 0,
      delta: -2,
    });
  });

  it('books jail after advancing time on a failed encounter bribe across midnight', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! >= 0.5, 1, 'encounter-midnight-fail');
    const state = makeEncounter(seed, content, (draft) => {
      draft.clock = { day: 1, minutes: 1438 };
      draft.money = 30;
      draft.heat = 100;
      draft.inventory = { [candy]: 10 };
    });
    const result = advance(state, { type: 'OFFER_BRIBE' }, content);
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.clock).toEqual({ day: 2, minutes: 3 });
    expect(next.money).toBe(23);
    expect(next.inventory[candy]).toBe(5);
    expect(next.heat).toBe(25);
    expect(next.status).toBe('jailed');
    expect(next.jail).toEqual({ releaseDay: 3, bailAmount: 100, trialUsed: false });
    expect(next.rng).toEqual(rngAfterOneDraw(seed));
    expect(next.stats.bribesAttempted).toBe(1);
    expect(result.events).toEqual([
      { type: 'BribeRejected', message: 'The officer rejected the bribe.' },
      {
        type: 'PlayerArrested',
        encounterId: 'encounter-1',
        message: 'You were arrested.',
      },
      {
        type: 'JailBooked',
        bailAmount: 100,
        releaseDay: 3,
        moneyConfiscated: 7,
        candyConfiscated: 5,
        heat: 25,
        message: 'You were arrested.',
      },
      { type: 'MoneyChanged', money: 23, delta: -7 },
      { type: 'InventoryChanged', itemId: candy, quantity: 5, delta: -5 },
      { type: 'HeatChanged', heat: 25, delta: -75, label: 'Watch' },
      { type: 'ClockAdvanced', minutes: 5, clock: { day: 2, minutes: 3 } },
    ]);
    expect(result.events.some((event) => event.type === 'HeatDecayed')).toBe(false);
  });

  it('does not deduct a failed encounter bribe fee when confiscation is zero', () => {
    const dataset = cloneDataset();
    dataset.balance.jail.confiscateMoneyPercent = 0;
    dataset.balance.jail.confiscateCandyPercent = 0;
    const content = new ContentRegistry(dataset);
    const seed = findSeed((rolls) => rolls[0]! >= 0.5, 1, 'encounter-zero-fail');
    const state = makeEncounter(seed, content, (draft) => {
      draft.money = 30;
      draft.heat = 100;
    });
    const result = advance(state, { type: 'OFFER_BRIBE' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.money).toBe(30);
    expect(result.state.inventory[candy]).toBe(10);
    expect(result.state.status).toBe('jailed');
    expect(result.events.map((event) => event.type)).toEqual([
      'BribeRejected',
      'PlayerArrested',
      'JailBooked',
      'HeatChanged',
      'ClockAdvanced',
    ]);
    expect(result.events.some((event) => event.type === 'MoneyChanged')).toBe(false);
    expect(result.events.some((event) => event.type === 'InventoryChanged')).toBe(false);
  });

  it('pays bail to release from jail without RNG or passive decay', () => {
    const content = createTestRegistry();
    const state = makeJailed(content, {
      seed: 'bail-success',
      clock: { day: 1, minutes: 480 },
      money: 150,
      bailAmount: 100,
      heat: 25,
    });
    const result = advance(state, { type: 'PAY_BAIL' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('playing');
    expect(result.state.money).toBe(50);
    expect(result.state.clock).toEqual({ day: 1, minutes: 490 });
    expect(result.state.rng).toEqual(state.rng);
    expect(result.state.heat).toBe(25);
    expect(Object.prototype.hasOwnProperty.call(result.state, 'jail')).toBe(false);
    expect(result.events).toEqual([
      { type: 'BailPaid', amount: 100, money: 50 },
      { type: 'MoneyChanged', money: 50, delta: -100 },
      { type: 'ClockAdvanced', minutes: 10, clock: { day: 1, minutes: 490 } },
    ]);
  });

  it('uses configured bail time cost and rejects unaffordable or invalid bail commands', () => {
    const dataset = cloneDataset();
    dataset.balance.jail.bailTimeCostMinutes = 0;
    const content = new ContentRegistry(dataset);
    const zeroTime = makeJailed(content, { money: 150, bailAmount: 100 });
    const paid = advance(zeroTime, { type: 'PAY_BAIL' }, content);
    expect(paid.error).toBeUndefined();
    expect(paid.state.clock).toEqual({ day: 1, minutes: 480 });
    expect(paid.events).toContainEqual({
      type: 'ClockAdvanced',
      minutes: 0,
      clock: { day: 1, minutes: 480 },
    });

    const defaultContent = createTestRegistry();
    const unaffordable = makeJailed(defaultContent, { money: 99, bailAmount: 100 });
    const snapshot = JSON.parse(JSON.stringify(unaffordable));
    const rejected = advance(unaffordable, { type: 'PAY_BAIL' }, defaultContent);
    expect(rejected.error?.code).toBe('INSUFFICIENT_FUNDS');
    expect(rejected.state).toEqual(snapshot);
    expect(rejected.state.rng).toEqual(snapshot.rng);
    expect(rejected.events).toEqual([]);

    const missingJail = mutateState(unaffordable, (draft) => {
      delete draft.jail;
    });
    const invalidState = advance(missingJail, { type: 'PAY_BAIL' }, defaultContent);
    expect(invalidState.error?.code).toBe('INVALID_STATE');
    expect(invalidState.state).toEqual(missingJail);
    expect(invalidState.events).toEqual([]);

    const playing = createTestState('bail-playing', defaultContent);
    const snapshotPlaying = JSON.parse(JSON.stringify(playing));
    const invalidStatus = advance(playing, { type: 'PAY_BAIL' }, defaultContent);
    expect(invalidStatus.error?.code).toBe('INVALID_STATUS');
    expect(invalidStatus.state).toEqual(snapshotPlaying);
    expect(payBailHandler(playing, { type: 'PAY_BAIL' }, defaultContent).error?.code).toBe(
      'INVALID_STATUS',
    );
  });

  it('serves jail time through the release day with rollover upkeep and no decay', () => {
    const content = createTestRegistry();
    const home = channelId('home');
    const state = mutateState(makeJailed(content, {
      seed: 'serve-jail',
      clock: { day: 1, minutes: 480 },
      money: 75,
      heat: 40,
      releaseDay: 2,
      bailAmount: 100,
    }), (draft) => {
      draft.channels[home]!.unlocked = true;
    });
    const previous = JSON.parse(JSON.stringify(state));
    const result = advance(state, { type: 'SERVE_JAIL_TIME' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('playing');
    expect(result.state.clock).toEqual({ day: 2, minutes: 480 });
    expect(result.state.money).toBe(65);
    expect(result.state.heat).toBe(40);
    expect(result.state.rng).toEqual(state.rng);
    expect(Object.prototype.hasOwnProperty.call(result.state, 'jail')).toBe(false);
    expect(result.events).toEqual([
      { type: 'JailTimeServed', daysServed: 1, releaseDay: 2 },
      { type: 'ClockAdvanced', minutes: 1440, clock: { day: 2, minutes: 480 } },
      { type: 'UpkeepCharged', channelId: home, amount: 10, money: 65 },
      { type: 'MoneyChanged', money: 65, delta: -10 },
    ]);
    expect(shouldAutosave(previous as GameState, result, { type: 'SERVE_JAIL_TIME' })).toBe(true);
  });

  it('serves zero remaining days and releases while still emitting events', () => {
    const content = createTestRegistry();
    const state = makeJailed(content, {
      clock: { day: 2, minutes: 600 },
      releaseDay: 2,
      money: 50,
      heat: 30,
    });
    const result = advance(state, { type: 'SERVE_JAIL_TIME' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('playing');
    expect(result.state.clock).toEqual({ day: 2, minutes: 600 });
    expect(result.state.money).toBe(50);
    expect(result.state.heat).toBe(30);
    expect(result.state.rng).toEqual(state.rng);
    expect(result.events).toEqual([
      { type: 'JailTimeServed', daysServed: 0, releaseDay: 2 },
      { type: 'ClockAdvanced', minutes: 0, clock: { day: 2, minutes: 600 } },
    ]);
    expect(serveJailTimeHandler(state, { type: 'SERVE_JAIL_TIME' }, content).error).toBeUndefined();
  });

  it('applies multiple elapsed days of upkeep and locks unaffordable channels on serve', () => {
    const content = createTestRegistry();
    const home = channelId('home');
    const multi = mutateState(makeJailed(content, {
      clock: { day: 1, minutes: 480 },
      releaseDay: 4,
      money: 30,
    }), (draft) => {
      draft.channels[home]!.unlocked = true;
    });
    const served = advance(multi, { type: 'SERVE_JAIL_TIME' }, content);
    expect(served.error).toBeUndefined();
    expect(served.state.clock).toEqual({ day: 4, minutes: 480 });
    expect(served.state.money).toBe(0);
    expect(served.events.map((event) => event.type)).toEqual([
      'JailTimeServed',
      'ClockAdvanced',
      'UpkeepCharged',
      'UpkeepCharged',
      'UpkeepCharged',
      'MoneyChanged',
    ]);

    const poor = mutateState(makeJailed(content, {
      clock: { day: 1, minutes: 480 },
      releaseDay: 2,
      money: 5,
    }), (draft) => {
      draft.channels[home]!.unlocked = true;
    });
    const locked = advance(poor, { type: 'SERVE_JAIL_TIME' }, content);
    expect(locked.error).toBeUndefined();
    expect(locked.state.money).toBe(5);
    expect(locked.state.channels[home]!.unlocked).toBe(false);
    expect(locked.events).toContainEqual({
      type: 'ChannelLocked',
      channelId: home,
      reason: 'Unpaid upkeep.',
    });
  });

  it('rejects jail-only commands while playing and rejects legacy arrested status', () => {
    const content = createTestRegistry();
    const playing = createTestState('gates-playing', content);
    const snapshot = JSON.parse(JSON.stringify(playing));
    for (const command of [
      { type: 'OFFER_BRIBE' },
      { type: 'ACCEPT_ARREST' },
      { type: 'PAY_BAIL' },
      { type: 'SERVE_JAIL_TIME' },
    ] as Command[]) {
      const result = advance(playing, command, content);
      expect(result.error?.code, command.type).toBe('INVALID_STATUS');
      expect(result.state).toEqual(snapshot);
      expect(result.events).toEqual([]);
    }

    const encounter = makeEncounter('gates-encounter', content);
    const encounterSnapshot = JSON.parse(JSON.stringify(encounter));
    for (const command of [
      { type: 'BRIBE_POLICE' },
      { type: 'PAY_BAIL' },
      { type: 'SERVE_JAIL_TIME' },
      { type: 'REST_OR_ADVANCE_TIME' },
    ] as Command[]) {
      const result = advance(encounter, command, content);
      expect(result.error?.code, command.type).toBe('INVALID_STATUS');
      expect(result.state).toEqual(encounterSnapshot);
      expect(result.events).toEqual([]);
    }

    const legacy = mutateState(playing, (draft) => {
      (draft as unknown as Record<string, unknown>).status = 'arrested';
    });
    const legacyResult = advance(legacy, { type: 'PAY_BAIL' }, content);
    expect(legacyResult.error?.code).toBe('INVALID_STATUS');
    expect(legacyResult.error?.message).toMatch(/Unsupported game status 'arrested'/);
    expect(legacyResult.state).toEqual(legacy);
    expect(legacyResult.events).toEqual([]);
  });

  it('clones jail state deeply and leaves jail absent on initial states', () => {
    const content = createTestRegistry();
    const initial = createTestState('clone-jail', content);
    expect(Object.prototype.hasOwnProperty.call(initial, 'jail')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(cloneGameState(initial), 'jail')).toBe(false);

    const jailed = makeJailed(content);
    const clone = cloneGameState(jailed);
    expect(clone.jail).toEqual(jailed.jail);
    expect(clone.jail).not.toBe(jailed.jail);
    clone.jail!.bailAmount = 1;
    expect(jailed.jail!.bailAmount).toBe(100);
  });
});

describe('loaded jail state invariants', () => {
  it('accepts valid jailed and non-jailed states', () => {
    const content = createTestRegistry();
    expect(validateGameState(makeJailed(content), content)).toEqual([]);
    expect(
      validateGameState(
        makeJailed(content, { clock: { day: 2, minutes: 0 }, releaseDay: 2, bailAmount: 0 }),
        content,
      ),
    ).toEqual([]);
    expect(validateGameState(createTestState('valid-playing', content), content)).toEqual([]);
    expect(validateGameState(makeEncounter('valid-encounter', content), content)).toEqual([]);
  });

  it('rejects missing, stray, and malformed jail fields plus legacy arrested status', () => {
    const content = createTestRegistry();
    const jailed = makeJailed(content);

    const missingJail = mutateState(jailed, (draft) => {
      delete draft.jail;
    });
    expect(validateGameState(missingJail, content).join('\n')).toMatch(
      /jail must be set while status is jailed/,
    );

    const nonObjectJail = mutateState(jailed, (draft) => {
      (draft as unknown as Record<string, unknown>).jail = 'bad';
    });
    expect(validateGameState(nonObjectJail, content).join('\n')).toMatch(
      /jail must be an object/,
    );

    const strayJail = mutateState(createTestState('stray-jail', content), (draft) => {
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
    });
    expect(validateGameState(strayJail, content).join('\n')).toMatch(
      /jail must be absent unless status is jailed/,
    );

    const fractionalRelease = mutateState(jailed, (draft) => {
      draft.jail = { releaseDay: 1.5, bailAmount: 100, trialUsed: false };
    });
    expect(validateGameState(fractionalRelease, content).join('\n')).toMatch(
      /jail\.releaseDay/,
    );

    const staleRelease = mutateState(jailed, (draft) => {
      draft.clock = { day: 3, minutes: 480 };
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
    });
    expect(validateGameState(staleRelease, content).join('\n')).toMatch(
      /jail\.releaseDay/,
    );

    const zeroRelease = mutateState(jailed, (draft) => {
      draft.jail = { releaseDay: 0, bailAmount: 100, trialUsed: false };
    });
    expect(validateGameState(zeroRelease, content).join('\n')).toMatch(
      /jail\.releaseDay/,
    );

    const negativeBail = mutateState(jailed, (draft) => {
      draft.jail = { releaseDay: 2, bailAmount: -1, trialUsed: false };
    });
    expect(validateGameState(negativeBail, content).join('\n')).toMatch(
      /jail\.bailAmount/,
    );

    const fractionalBail = mutateState(jailed, (draft) => {
      draft.jail = { releaseDay: 2, bailAmount: 1.5, trialUsed: false };
    });
    expect(validateGameState(fractionalBail, content).join('\n')).toMatch(
      /jail\.bailAmount/,
    );

    const legacy = mutateState(createTestState('legacy-status', content), (draft) => {
      (draft as unknown as Record<string, unknown>).status = 'arrested';
    });
    expect(validateGameState(legacy, content).join('\n')).toMatch(
      /status 'arrested' is not valid/,
    );
  });
});

describe('jail release overnight ordering and autosave eligibility', () => {
  it('orders bail rollover upkeep after bail/clock events without passive decay', () => {
    const content = createTestRegistry();
    const home = channelId('home');
    const state = mutateState(makeJailed(content, {
      clock: { day: 1, minutes: 1435 },
      money: 200,
      heat: 40,
      bailAmount: 100,
    }), (draft) => {
      draft.channels[home]!.unlocked = true;
    });
    const result = advance(state, { type: 'PAY_BAIL' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.clock).toEqual({ day: 2, minutes: 5 });
    expect(result.state.money).toBe(90);
    expect(result.state.status).toBe('playing');
    expect(result.state.heat).toBe(40);
    expect(result.events).toEqual([
      { type: 'BailPaid', amount: 100, money: 100 },
      { type: 'MoneyChanged', money: 100, delta: -100 },
      { type: 'ClockAdvanced', minutes: 10, clock: { day: 2, minutes: 5 } },
      { type: 'UpkeepCharged', channelId: home, amount: 10, money: 90 },
      { type: 'MoneyChanged', money: 90, delta: -10 },
    ]);
    expect(shouldAutosave(state, result, { type: 'PAY_BAIL' })).toBe(true);
    expect(result.events.some((event) => event.type === 'HeatDecayed')).toBe(false);
  });

});
