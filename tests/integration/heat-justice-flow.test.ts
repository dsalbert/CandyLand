import { describe, expect, it } from 'vitest';
import {
  GameSession,
  channelId,
  createRngState,
  itemId,
  nextRandom,
  serializeEnvelope,
  transition,
  type Command,
  type GameEvent,
  type GameState,
} from '@core/index';
import { InMemorySaveStorage } from '@platform/index';
import {
  FakeClock,
  SequenceIdGenerator,
  createTestRegistry,
  createTestState,
  findSeed,
  makeEnvelope,
  mutateState,
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const home = channelId('home');

function createSession(storage = new InMemorySaveStorage()) {
  const content = createTestRegistry();
  const session = new GameSession({
    content,
    storage,
    clock: new FakeClock(),
    idGenerator: new SequenceIdGenerator(),
  });
  return { session, storage, content };
}

async function seedSessionAtState(
  session: GameSession,
  storage: InMemorySaveStorage,
  state: GameState,
  slotId: 'slot-1' = 'slot-1',
): Promise<string> {
  const raw = serializeEnvelope(makeEnvelope(state, { slotId }));
  storage.setRaw(slotId, raw);
  await session.load(slotId);
  return raw;
}

function rngAfterDraws(seed: string, count: number): { s: number } {
  const rng = createRngState(seed);
  for (let i = 0; i < count; i += 1) nextRandom(rng);
  return rng;
}

describe('heat and justice integration flows', () => {
  it('replays passive decay and proactive bribery across fresh sessions and save/load', async () => {
    const content = createTestRegistry();
    const seed = findSeed(
      (rolls) => rolls[0]! < 0.6 && rolls[1]! < 0.6,
      2,
      'justice-replay',
    );
    const prepared = mutateState(createTestState(seed, content), (draft) => {
      draft.clock = { day: 1, minutes: 480 };
      draft.heat = 40;
      draft.money = 200;
    });
    const commands: Command[] = [
      { type: 'BRIBE_POLICE' },
      { type: 'REST_OR_ADVANCE_TIME' },
      { type: 'BRIBE_POLICE' },
      { type: 'REST_OR_ADVANCE_TIME' },
    ];

    const runFresh = (): { state: GameState; events: GameEvent[]; eventsByCommand: GameEvent[][] } => {
      let state = JSON.parse(JSON.stringify(prepared)) as GameState;
      const events: GameEvent[] = [];
      const eventsByCommand: GameEvent[][] = [];
      for (const command of commands) {
        const result = transition(state, command, { content });
        expect(result.error).toBeUndefined();
        state = result.state;
        events.push(...result.events);
        eventsByCommand.push(result.events);
      }
      return { state, events, eventsByCommand };
    };
    const freshA = runFresh();
    const freshB = runFresh();
    expect(freshA.state).toEqual(freshB.state);
    expect(freshA.events).toEqual(freshB.events);
    expect(freshA.state.clock).toEqual({ day: 1, minutes: 610 });
    expect(freshA.state.money).toBe(140);
    expect(freshA.state.heat).toBe(0);
    expect(freshA.state.stats.bribesAttempted).toBe(2);
    expect(freshA.state.rng).toEqual(rngAfterDraws(seed, 2));
    expect(freshA.eventsByCommand[0]).toContainEqual({
      type: 'ProactiveBribeAccepted',
      cost: 30,
      heatReduction: 25,
      heat: 15,
      money: 170,
    });
    expect(freshA.eventsByCommand[1]).toContainEqual({
      type: 'HeatDecayed',
      amount: 1,
      heat: 14,
    });
    expect(freshA.events.some((event) => event.type === 'HeatDecayed')).toBe(true);

    const first = createSession();
    await seedSessionAtState(first.session, first.storage, prepared);
    for (const command of commands.slice(0, 2)) {
      const result = await first.session.dispatch(command);
      expect(result.error).toBeUndefined();
    }
    const saved = await first.session.save('slot-2');
    expect(saved.envelope.schemaVersion).toBe(6);
    expect(saved.envelope.contentVersion).toBe('1.7.0');

    const resumed = createSession(first.storage);
    const loaded = await resumed.session.load('slot-2');
    expect(loaded.state).toEqual(first.session.getState());
    const resumedEvents: GameEvent[] = [];
    for (const command of commands.slice(2)) {
      const result = await resumed.session.dispatch(command);
      expect(result.error).toBeUndefined();
      resumedEvents.push(...result.events);
    }
    expect(resumed.session.getState()).toEqual(freshA.state);
    expect(resumedEvents).toEqual([
      ...freshA.eventsByCommand[2]!,
      ...freshA.eventsByCommand[3]!,
    ]);
  });

  it('turns a failed proactive bribe at the threshold into an encounter without upkeep, decay, or autosave', async () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! >= 0.6, 1, 'proactive-midnight-fail');
    const prepared = mutateState(createTestState(seed, content), (draft) => {
      draft.clock = { day: 1, minutes: 1438 };
      draft.heat = 85;
      draft.money = 100;
      draft.channels[home]!.unlocked = true;
    });
    const { session, storage } = createSession();
    const rawManual = await seedSessionAtState(session, storage, prepared);

    const result = await session.dispatch({ type: 'BRIBE_POLICE' });
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('policeEncounter');
    expect(result.state.heat).toBe(100);
    expect(result.state.money).toBe(100);
    expect(result.state.clock).toEqual({ day: 2, minutes: 3 });
    expect(result.state.police).toEqual({
      encounterId: 'encounter-1',
      nextEncounterSeq: 2,
    });
    expect(result.state.rng).toEqual(rngAfterDraws(seed, 1));
    expect(result.events.map((event) => event.type)).toEqual([
      'ProactiveBribeRejected',
      'HeatChanged',
      'ClockAdvanced',
      'PoliceEncounterStarted',
    ]);
    expect(result.events.some((event) => event.type === 'UpkeepCharged')).toBe(false);
    expect(result.events.some((event) => event.type === 'HeatDecayed')).toBe(false);
    expect(await storage.read('autosave')).toBeNull();
    expect(storage.getRaw('slot-1')).toBe(rawManual);
    await expect(session.save('slot-2')).rejects.toMatchObject({ code: 'not-saveable' });

    const replay = createSession();
    await seedSessionAtState(replay.session, replay.storage, prepared);
    const repeated = await replay.session.dispatch({ type: 'BRIBE_POLICE' });
    expect(repeated.state).toEqual(result.state);
    expect(repeated.events).toEqual(result.events);
  });

  it('replays failed encounter bribe booking and bail release across fresh and save/load sessions', async () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! >= 0.5, 1, 'encounter-jail-replay');
    const prepared = mutateState(createTestState(seed, content), (draft) => {
      draft.clock = { day: 1, minutes: 480 };
      draft.status = 'policeEncounter';
      draft.heat = 100;
      draft.money = 300;
      draft.inventory[candy] = 10;
      draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    });
    const commands: Command[] = [
      { type: 'OFFER_BRIBE' },
      { type: 'PAY_BAIL' },
      { type: 'REST_OR_ADVANCE_TIME' },
    ];

    const runFresh = async () => {
      const harness = createSession();
      await seedSessionAtState(harness.session, harness.storage, prepared);
      const events: GameEvent[] = [];
      const perCommand: GameEvent[][] = [];
      for (const command of commands) {
        const result = await harness.session.dispatch(command);
        expect(result.error, command.type).toBeUndefined();
        events.push(...result.events);
        perCommand.push(result.events);
      }
      return { state: harness.session.getState(), events, perCommand };
    };
    const freshA = await runFresh();
    const freshB = await runFresh();
    expect(freshA.state).toEqual(freshB.state);
    expect(freshA.events).toEqual(freshB.events);
    expect(freshA.state.status).toBe('playing');
    expect(freshA.state.money).toBe(125);
    expect(freshA.state.heat).toBe(24);
    expect(freshA.state.clock).toEqual({ day: 1, minutes: 555 });
    expect(freshA.state.inventory[candy]).toBe(5);
    expect(freshA.state.rng).toEqual(rngAfterDraws(seed, 1));
    expect(freshA.perCommand[0]!.map((event) => event.type)).toEqual([
      'BribeRejected',
      'PlayerArrested',
      'JailBooked',
      'MoneyChanged',
      'InventoryChanged',
      'HeatChanged',
      'ClockAdvanced',
    ]);
    expect(freshA.perCommand[1]!.map((event) => event.type)).toEqual([
      'BailPaid',
      'MoneyChanged',
      'ClockAdvanced',
    ]);
    expect(freshA.perCommand[2]!.map((event) => event.type)).toEqual([
      'ClockAdvanced',
      'HeatDecayed',
      'HeatChanged',
    ]);

    const split = createSession();
    const rawManual = await seedSessionAtState(split.session, split.storage, prepared);
    const failed = await split.session.dispatch({ type: 'OFFER_BRIBE' });
    expect(failed.error).toBeUndefined();
    expect(failed.state.status).toBe('jailed');
    await expect(split.session.save('slot-2')).rejects.toMatchObject({
      code: 'not-saveable',
    });
    const bail = await split.session.dispatch({ type: 'PAY_BAIL' });
    expect(bail.error).toBeUndefined();
    expect(bail.state.status).toBe('playing');
    const saved = await split.session.save('slot-2');
    expect(saved.envelope.schemaVersion).toBe(6);
    expect(split.storage.getRaw('slot-1')).toBe(rawManual);

    const loader = createSession(split.storage);
    const loaded = await loader.session.load('slot-2');
    expect(loaded.state).toEqual(bail.state);
    const rest = await loader.session.dispatch({ type: 'REST_OR_ADVANCE_TIME' });
    expect(rest.error).toBeUndefined();
    expect(loader.session.getState()).toEqual(freshA.state);
    expect(rest.events).toEqual(freshA.perCommand[2]);
  });

  it('autosaves SERVE_JAIL_TIME day rollover with upkeep and leaves manual slots untouched', async () => {
    const content = createTestRegistry();
    const jailed = mutateState(createTestState('serve-autosave', content), (draft) => {
      draft.status = 'jailed';
      draft.clock = { day: 1, minutes: 1435 };
      draft.money = 150;
      draft.heat = 40;
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
      draft.channels[home]!.unlocked = true;
    });
    const { session, storage } = createSession();
    const rawManual = await seedSessionAtState(session, storage, jailed);
    expect(session.canSave()).toBe(false);

    const result = await session.dispatch({ type: 'SERVE_JAIL_TIME' });
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('playing');
    expect(result.state.clock).toEqual({ day: 2, minutes: 1435 });
    expect(result.state.money).toBe(140);
    expect(result.state.heat).toBe(40);
    expect(result.state.rng).toEqual(jailed.rng);
    expect(Object.prototype.hasOwnProperty.call(result.state, 'jail')).toBe(false);
    expect(result.events).toEqual([
      { type: 'JailTimeServed', daysServed: 1, releaseDay: 2 },
      { type: 'ClockAdvanced', minutes: 1440, clock: { day: 2, minutes: 1435 } },
      { type: 'UpkeepCharged', channelId: home, amount: 10, money: 140 },
      { type: 'MoneyChanged', money: 140, delta: -10 },
    ]);
    const autosave = await storage.read('autosave');
    expect(autosave).not.toBeNull();
    expect(autosave?.schemaVersion).toBe(6);
    expect(autosave?.contentVersion).toBe('1.7.0');
    expect(autosave?.state).toEqual(result.state);
    expect(storage.getRaw('slot-1')).toBe(rawManual);
    expect(await storage.read('slot-2')).toBeNull();
    expect(await storage.read('slot-3')).toBeNull();
  });

  it('autosaves PAY_BAIL day rollover with upkeep and preserves RNG', async () => {
    const content = createTestRegistry();
    const jailed = mutateState(createTestState('bail-autosave', content), (draft) => {
      draft.status = 'jailed';
      draft.clock = { day: 1, minutes: 1435 };
      draft.money = 200;
      draft.heat = 40;
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
      draft.channels[home]!.unlocked = true;
    });
    const { session, storage } = createSession();
    const rawManual = await seedSessionAtState(session, storage, jailed);

    const result = await session.dispatch({ type: 'PAY_BAIL' });
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('playing');
    expect(result.state.clock).toEqual({ day: 2, minutes: 5 });
    expect(result.state.money).toBe(90);
    expect(result.state.rng).toEqual(jailed.rng);
    expect(Object.prototype.hasOwnProperty.call(result.state, 'jail')).toBe(false);
    expect(result.events).toEqual([
      { type: 'BailPaid', amount: 100, money: 100 },
      { type: 'MoneyChanged', money: 100, delta: -100 },
      { type: 'ClockAdvanced', minutes: 10, clock: { day: 2, minutes: 5 } },
      { type: 'UpkeepCharged', channelId: home, amount: 10, money: 90 },
      { type: 'MoneyChanged', money: 90, delta: -10 },
    ]);
    expect(result.events.some((event) => event.type === 'HeatDecayed')).toBe(false);
    const autosave = await storage.read('autosave');
    expect(autosave).not.toBeNull();
    expect(autosave?.schemaVersion).toBe(6);
    expect(autosave?.contentVersion).toBe('1.7.0');
    expect(autosave?.state).toEqual(result.state);
    expect(storage.getRaw('slot-1')).toBe(rawManual);
    expect(await storage.read('slot-2')).toBeNull();
    expect(await storage.read('slot-3')).toBeNull();
  });
});
