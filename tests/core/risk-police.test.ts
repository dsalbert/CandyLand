import { describe, expect, it } from 'vitest';
import {
  acceptArrestHandler,
  addHeat,
  applyHeatGainInPlace,
  canSave,
  clampHeat,
  channelId,
  getHeatLabel,
  interactionId,
  itemId,
  maybeTriggerPoliceEncounter,
  npcId,
  offerBribeHandler,
  reduceHeat,
  type Command,
  type GameState,
} from '@core/index';
import {
  advance,
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const street = channelId('street');
const mara = npcId('mara');

function makeEncounter(seed: string, content = createTestRegistry(), money = 30): GameState {
  const state = mutateState(createTestState(seed, content), (draft) => {
    draft.heat = 100;
    draft.money = money;
  });
  const event = maybeTriggerPoliceEncounter(state, content);
  expect(event).not.toBeNull();
  return state;
}

describe('heat clamping and labels', () => {
  it('clamps heat to 0..100 and reports threshold crossings', () => {
    expect(clampHeat(-10)).toBe(0);
    expect(clampHeat(0)).toBe(0);
    expect(clampHeat(100)).toBe(100);
    expect(clampHeat(115)).toBe(100);
    expect(addHeat(95, 20)).toEqual({ heat: 100, crossedThreshold: true });
    expect(addHeat(80, 10)).toEqual({ heat: 90, crossedThreshold: false });
    expect(addHeat(99, 1)).toEqual({ heat: 100, crossedThreshold: true });
    expect(reduceHeat(5, 20)).toBe(0);
    expect(reduceHeat(50, 10)).toBe(40);
  });

  it('classifies heat label bands exactly', () => {
    const cases: Array<[number, string]> = [
      [0, 'Low'],
      [24, 'Low'],
      [25, 'Watch'],
      [49, 'Watch'],
      [50, 'High'],
      [74, 'High'],
      [75, 'Critical'],
      [99, 'Critical'],
      [100, 'Bust'],
    ];
    for (const [heat, label] of cases) {
      expect(getHeatLabel(heat), String(heat)).toBe(label);
    }
  });
});

describe('police encounter threshold', () => {
  it('triggers from a generic non-sale risk source', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('risk-source', content), (draft) => {
      draft.heat = 80;
    });
    const result = applyHeatGainInPlace(state, 20, content);
    expect(result.previousHeat).toBe(80);
    expect(result.heat).toBe(100);
    expect(state.status).toBe('policeEncounter');
    expect(state.police.encounterId).toBe('encounter-1');
    expect(state.police.nextEncounterSeq).toBe(2);
    expect(result.encounterEvent).toEqual({
      type: 'PoliceEncounterStarted',
      encounterId: 'encounter-1',
      heat: 100,
    });
  });

  it('triggers from a rejected sale reaching the threshold', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('lucky', content), (draft) => {
      draft.heat = 99;
      draft.inventory[candy] = 1;
    });
    const result = advance(
      state,
      { type: 'SELL_CANDY', candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      content,
    );
    expect(result.error).toBeUndefined();
    expect(result.state.heat).toBe(100);
    expect(result.state.status).toBe('policeEncounter');
    expect(result.state.police.encounterId).toBe('encounter-1');
    expect(result.events.some((event) => event.type === 'PoliceEncounterStarted')).toBe(true);
  });

  it('blocks non-encounter commands during policeEncounter', () => {
    const content = createTestRegistry();
    const state = makeEncounter('candyland', content);
    const snapshot = JSON.parse(JSON.stringify(state));
    const blocked: Command[] = [
      { type: 'SELL_CANDY', candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      { type: 'BUY_CANDY_STOCK', supplierId: interactionId('candy-wholesaler'), quantity: 1 },
      { type: 'DONATE_CHARITY', charityId: interactionId('city-charity'), amount: 5 },
      { type: 'REST_OR_ADVANCE_TIME' },
      { type: 'SYNC_PLAYER_TRANSFORM', x: 50, y: 50, facing: 'down' },
      { type: 'SET_PLAYER_FACING', facing: 'up' },
    ];
    for (const command of blocked) {
      const result = advance(state, command, content);
      expect(result.error, command.type).toBeDefined();
      expect(result.state).toEqual(snapshot);
      expect(result.events).toEqual([]);
    }
  });
});

describe('OFFER_BRIBE and ACCEPT_ARREST', () => {
  it('resolves a successful bribe with seed candyland', () => {
    const content = createTestRegistry();
    const state = makeEncounter('candyland', content);
    const result = advance(state, { type: 'OFFER_BRIBE' }, content);
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.money).toBe(5);
    expect(next.heat).toBe(40);
    expect(next.heat).toBeLessThan(100);
    expect(next.status).toBe('playing');
    expect(next.police.encounterId).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(next.police, 'encounterId')).toBe(false);
    expect(next.clock).toEqual({ day: 1, minutes: 485 });
    expect(next.stats.bribesAttempted).toBe(1);
    expect(result.events.map((event) => event.type)).toEqual(
      expect.arrayContaining(['BribeAccepted', 'MoneyChanged', 'HeatChanged', 'ClockAdvanced']),
    );
  });

  it('resolves a failed bribe with seed lucky by booking jail without deducting a fee', () => {
    const content = createTestRegistry();
    const state = makeEncounter('lucky', content);
    const result = advance(state, { type: 'OFFER_BRIBE' }, content);
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.money).toBe(23);
    expect(next.inventory[candy]).toBe(5);
    expect(next.heat).toBe(25);
    expect(next.status).toBe('jailed');
    expect(next.jail).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: false });
    expect(next.police.encounterId).toBeUndefined();
    expect(next.clock).toEqual({ day: 1, minutes: 485 });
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
        releaseDay: 2,
        moneyConfiscated: 7,
        candyConfiscated: 5,
        heat: 25,
        message: 'You were arrested.',
      },
      { type: 'MoneyChanged', money: 23, delta: -7 },
      { type: 'InventoryChanged', itemId: candy, quantity: 5, delta: -5 },
      { type: 'HeatChanged', heat: 25, delta: -75, label: 'Watch' },
      { type: 'ClockAdvanced', minutes: 5, clock: { day: 1, minutes: 485 } },
    ]);
  });

  it('rejects an unaffordable bribe without consuming rng and keeps arrest available', () => {
    const content = createTestRegistry();
    const state = makeEncounter('candyland', content, 10);
    const snapshot = JSON.parse(JSON.stringify(state));
    const result = advance(state, { type: 'OFFER_BRIBE' }, content);
    expect(result.error).toBeDefined();
    expect(result.error?.code).toBe('INSUFFICIENT_FUNDS');
    expect(result.state).toEqual(snapshot);
    expect(result.state.rng).toEqual(snapshot.rng);
    expect(result.state.clock).toEqual(snapshot.clock);
    expect(result.events).toEqual([]);

    const arrest = advance(state, { type: 'ACCEPT_ARREST' }, content);
    expect(arrest.error).toBeUndefined();
    expect(arrest.state.status).toBe('jailed');
    expect(arrest.state.money).toBe(8);
    expect(arrest.state.jail).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: false });
  });

  it('is invalid outside a police encounter', () => {
    const content = createTestRegistry();
    const state = createTestState('playing', content);
    const snapshot = JSON.parse(JSON.stringify(state));
    for (const command of [{ type: 'OFFER_BRIBE' as const }, { type: 'ACCEPT_ARREST' as const }]) {
      const result = advance(state, command, content);
      expect(result.error).toBeDefined();
      expect(result.state).toEqual(snapshot);
    }
  });

  it('accepts arrest explicitly into jail without rng or clock changes', () => {
    const content = createTestRegistry();
    const state = makeEncounter('candyland', content);
    const snapshot = JSON.parse(JSON.stringify(state));
    const result = advance(state, { type: 'ACCEPT_ARREST' }, content);
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('jailed');
    expect(result.state.money).toBe(23);
    expect(result.state.inventory[candy]).toBe(5);
    expect(result.state.heat).toBe(25);
    expect(result.state.jail).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: false });
    expect(result.state.rng).toEqual(snapshot.rng);
    expect(result.state.clock).toEqual(snapshot.clock);
    expect(result.state.police.encounterId).toBeUndefined();
    expect(result.state.stats.bribesAttempted).toBe(0);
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
        moneyConfiscated: 7,
        candyConfiscated: 5,
        heat: 25,
        message: 'You accepted arrest.',
      },
      { type: 'MoneyChanged', money: 23, delta: -7 },
      { type: 'InventoryChanged', itemId: candy, quantity: 5, delta: -5 },
      { type: 'HeatChanged', heat: 25, delta: -75, label: 'Watch' },
    ]);
  });

  it('does not support the retired RESOLVE_POLICE_ENCOUNTER command', () => {
    const content = createTestRegistry();
    const state = makeEncounter('candyland', content);
    const snapshot = JSON.parse(JSON.stringify(state));
    const result = advance(
      state,
      { type: 'RESOLVE_POLICE_ENCOUNTER' } as unknown as Command,
      content,
    );
    expect(result.error).toBeDefined();
    expect(result.state).toEqual(snapshot);
  });
});

describe('jailed state and save eligibility', () => {
  it('rejects every non-jail command while jailed with no state or rng changes', () => {
    const content = createTestRegistry();
    const encounter = makeEncounter('candyland', content);
    const jailed = advance(encounter, { type: 'ACCEPT_ARREST' }, content).state;
    const snapshot = JSON.parse(JSON.stringify(jailed));
    const commands: Command[] = [
      { type: 'SELL_CANDY', candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      { type: 'BUY_CANDY_STOCK', supplierId: interactionId('candy-wholesaler'), quantity: 1 },
      { type: 'DONATE_CHARITY', charityId: interactionId('city-charity'), amount: 5 },
      { type: 'REST_OR_ADVANCE_TIME' },
      { type: 'OFFER_BRIBE' },
      { type: 'ACCEPT_ARREST' },
      { type: 'BRIBE_POLICE' },
      { type: 'UNLOCK_CHANNEL', channelId: channelId('internet') },
      {
        type: 'RUN_PASSIVE_SALE',
        channelId: channelId('internet'),
        candyId: candy,
        quantity: 1,
      },
      { type: 'SYNC_PLAYER_TRANSFORM', x: 10, y: 20, facing: 'up' },
      { type: 'SET_PLAYER_FACING', facing: 'left' },
    ];
    for (const command of commands) {
      const result = advance(jailed, command, content);
      expect(result.error, command.type).toBeDefined();
      expect(result.state).toEqual(snapshot);
      expect(result.state.rng).toEqual(snapshot.rng);
      expect(result.events).toEqual([]);
    }
  });

  it('allows manual saving only while playing', () => {
    const content = createTestRegistry();
    expect(canSave(createTestState('playing', content))).toBe(true);
    expect(canSave(makeEncounter('playing', content))).toBe(false);
    const jailed = advance(makeEncounter('playing', content), { type: 'ACCEPT_ARREST' }, content).state;
    expect(canSave(jailed)).toBe(false);
  });

  it('rejects direct bribe/arrest handlers outside their valid status', () => {
    const content = createTestRegistry();
    const playing = createTestState('direct', content);
    expect(offerBribeHandler(playing, { type: 'OFFER_BRIBE' }, content).error).toBeDefined();
    expect(acceptArrestHandler(playing, { type: 'ACCEPT_ARREST' }, content).error).toBeDefined();
  });
});
