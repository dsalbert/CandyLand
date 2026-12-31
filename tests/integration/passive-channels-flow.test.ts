import { describe, expect, it } from 'vitest';
import {
  GameSession,
  channelId,
  itemId,
  serializeEnvelope,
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
  makeEnvelope,
  mutateState,
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const internet = channelId('internet');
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

function preparedState(): GameState {
  const content = createTestRegistry();
  return mutateState(createTestState('candyland', content), (draft) => {
    draft.money = 300;
    draft.clock = { day: 1, minutes: 1430 };
  });
}

async function loadPrepared(
  state: GameState,
  storage = new InMemorySaveStorage(),
): Promise<{ session: GameSession; storage: InMemorySaveStorage; content: ReturnType<typeof createTestRegistry> }> {
  storage.setRaw(
    'slot-1',
    serializeEnvelope(makeEnvelope(state, { slotId: 'slot-1' })),
  );
  const harness = createSession(storage);
  await harness.session.load('slot-1');
  return harness;
}

describe('passive channel integration flows', () => {
  it('unlocks channels, runs an order across midnight, charges upkeep, and autosaves', async () => {
    const { session, storage, content } = await loadPrepared(preparedState());

    const unlockInternet = await session.dispatch({
      type: 'UNLOCK_CHANNEL',
      channelId: internet,
    });
    expect(unlockInternet.error).toBeUndefined();
    expect(unlockInternet.state.money).toBe(220);
    expect(unlockInternet.state.clock).toEqual({ day: 1, minutes: 1430 });
    expect(unlockInternet.events.map((event) => event.type)).toEqual([
      'ChannelUnlocked',
      'MoneyChanged',
    ]);

    const unlockHome = await session.dispatch({
      type: 'UNLOCK_CHANNEL',
      channelId: home,
    });
    expect(unlockHome.error).toBeUndefined();
    expect(unlockHome.state.money).toBe(100);
    expect(unlockHome.state.channels[internet]!.unlocked).toBe(true);
    expect(unlockHome.state.channels[home]!.unlocked).toBe(true);

    const ordered = await session.dispatch({
      type: 'RUN_PASSIVE_SALE',
      channelId: internet,
      candyId: candy,
      quantity: 1,
    });
    expect(ordered.error).toBeUndefined();
    expect(ordered.state.money).toBe(96);
    expect(ordered.state.inventory[candy]).toBe(9);
    expect(ordered.state.heat).toBe(1);
    expect(ordered.state.clock).toEqual({ day: 2, minutes: 10 });
    expect(ordered.state.player.xp).toBe(20);
    expect(ordered.state.channels[internet]).toEqual({
      unlocked: true,
      salesCompleted: 1,
    });
    expect(ordered.state.channels[home]).toEqual({
      unlocked: true,
      salesCompleted: 0,
    });
    expect(ordered.events.map((event) => event.type)).toEqual([
      'PassiveSaleCompleted',
      'InventoryChanged',
      'MoneyChanged',
      'HeatChanged',
      'XpGained',
      'ClockAdvanced',
      'UpkeepCharged',
      'MoneyChanged',
      'HeatDecayed',
      'HeatChanged',
    ]);
    expect(ordered.events).toContainEqual({
      type: 'UpkeepCharged',
      channelId: home,
      amount: 10,
      money: 96,
    });
    expect(ordered.events).toContainEqual({
      type: 'HeatDecayed',
      amount: 1,
      heat: 1,
    });
    const autosave = await storage.read('autosave');
    expect(autosave?.state).toEqual(ordered.state);
    expect(autosave?.schemaVersion).toBe(5);
    expect(autosave?.contentVersion).toBe(content.version);
    expect(autosave?.contentVersion).toBe('1.6.0');

    const saved = await session.save('slot-2');
    expect(saved.envelope.schemaVersion).toBe(5);
    const loader = createSession(storage);
    const loaded = await loader.session.load('slot-2');
    expect(loaded.state).toEqual(ordered.state);
    expect(loaded.state.channels[home]!.unlocked).toBe(true);
    expect(loaded.state.channels[internet]!.salesCompleted).toBe(1);
  });

  it('replays explicit unlock/order commands identically before and after save/load', async () => {
    const commands: Command[] = [
      { type: 'UNLOCK_CHANNEL', channelId: internet },
      { type: 'UNLOCK_CHANNEL', channelId: home },
      {
        type: 'RUN_PASSIVE_SALE',
        channelId: internet,
        candyId: candy,
        quantity: 2,
      },
      { type: 'REST_OR_ADVANCE_TIME' },
      {
        type: 'RUN_PASSIVE_SALE',
        channelId: internet,
        candyId: candy,
        quantity: 1,
      },
      { type: 'UNLOCK_CHANNEL', channelId: internet },
    ];

    const first = await loadPrepared(preparedState());
    const firstEvents: GameEvent[] = [];
    for (const command of commands) {
      const result = await first.session.dispatch(command);
      firstEvents.push(...result.events);
    }
    const firstState = first.session.getState();

    const second = await loadPrepared(preparedState());
    const secondEvents: GameEvent[] = [];
    for (const command of commands) {
      const result = await second.session.dispatch(command);
      secondEvents.push(...result.events);
    }
    expect(second.session.getState()).toEqual(firstState);
    expect(secondEvents).toEqual(firstEvents);

    const mid = await loadPrepared(preparedState());
    for (const command of commands.slice(0, 2)) {
      const result = await mid.session.dispatch(command);
      expect(result.error).toBeUndefined();
    }
    const saved = await mid.session.save('slot-2');
    const resume = createSession(mid.storage);
    const loaded = await resume.session.load('slot-2');
    expect(loaded.envelope.saveId).toBe(saved.envelope.saveId);
    const resumeEvents: GameEvent[] = [];
    for (const command of commands.slice(2)) {
      const result = await resume.session.dispatch(command);
      resumeEvents.push(...result.events);
    }
    expect(resume.session.getState()).toEqual(firstState);
    const expectedTail = firstEvents.slice(
      firstEvents.length - resumeEvents.length,
    );
    expect(resumeEvents).toEqual(expectedTail);
  });

  it('keeps invalid channel commands isolated from state, clock, RNG, and autosave', async () => {
    const { session, storage } = await loadPrepared(preparedState());
    const snapshot = JSON.parse(JSON.stringify(session.getState())) as GameState;
    const autoBefore = storage.getRaw('autosave');

    const invalid: Command[] = [
      { type: 'UNLOCK_CHANNEL', channelId: channelId('ghost') },
      { type: 'UNLOCK_CHANNEL', channelId: channelId('street') },
      {
        type: 'RUN_PASSIVE_SALE',
        channelId: internet,
        candyId: candy,
        quantity: 1,
      },
      {
        type: 'RUN_PASSIVE_SALE',
        channelId: channelId('street'),
        candyId: candy,
        quantity: 1,
      },
    ];
    for (const command of invalid) {
      const result = await session.dispatch(command);
      expect(result.error).toBeDefined();
      expect(result.events).toEqual([]);
      expect(session.getState()).toEqual(snapshot);
      expect(storage.getRaw('autosave')).toBe(autoBefore);
    }
  });
});
