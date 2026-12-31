import { describe, expect, it } from 'vitest';
import {
  GameSession,
  channelId,
  createInitialState,
  districtId,
  interactionId,
  itemId,
  npcId,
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
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const street = channelId('street');
const mara = npcId('mara');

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

describe('deterministic replay', () => {
  it('produces strict deep-equal state and events for identical seeds and commands', () => {
    const content = createTestRegistry();
    const commands: Command[] = [
      {
        type: 'BUY_CANDY_STOCK',
        supplierId: interactionId('candy-wholesaler'),
        quantity: 2,
      },
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 1,
      },
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 0,
      },
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 3,
      },
      {
        type: 'DONATE_CHARITY',
        charityId: interactionId('city-charity'),
        amount: 5,
      },
      {
        type: 'SYNC_PLAYER_TRANSFORM',
        x: 120,
        y: 130,
        facing: 'left',
      },
      { type: 'SET_PLAYER_FACING', facing: 'right' },
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('uptown') },
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('downtown') },
      { type: 'REST_OR_ADVANCE_TIME' },
    ];

    const run = (): { state: GameState; events: GameEvent[]; errors: Array<string | undefined> } => {
      let state = createInitialState('candyland', content);
      const events: GameEvent[] = [];
      const errors: Array<string | undefined> = [];
      for (const command of commands) {
        const result = transition(state, command, { content });
        state = result.state;
        events.push(...result.events);
        errors.push(result.error?.code);
      }
      return { state, events, errors };
    };

    const first = run();
    const second = run();
    expect(first.state).toEqual(second.state);
    expect(first.events).toEqual(second.events);
    expect(first.errors).toEqual(second.errors);
    expect(first.state.gameId).toBe(second.state.gameId);
    expect(first.errors[2]).toBeDefined();
  });
});

describe('save continuation determinism', () => {
  it('continues the same RNG sequence and produces equal state/events after load', async () => {
    const storage = new InMemorySaveStorage();
    const originalContent = createTestRegistry();
    const original = new GameSession({
      content: originalContent,
      storage,
      clock: new FakeClock(),
      idGenerator: new SequenceIdGenerator(),
    });
    original.newGame('continuation-seed');

    const preCommands: Command[] = [
      {
        type: 'BUY_CANDY_STOCK',
        supplierId: interactionId('candy-wholesaler'),
        quantity: 2,
      },
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 1,
      },
    ];
    for (const command of preCommands) {
      const result = await original.dispatch(command);
      expect(result.error).toBeUndefined();
    }
    const saved = await original.save('slot-1');
    const preSaveState = JSON.parse(JSON.stringify(original.getState())) as GameState;

    const postCommands: Command[] = [
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 1,
      },
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 2,
      },
      {
        type: 'BUY_CANDY_STOCK',
        supplierId: interactionId('candy-wholesaler'),
        quantity: 1,
      },
      {
        type: 'DONATE_CHARITY',
        charityId: interactionId('city-charity'),
        amount: 5,
      },
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('uptown') },
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('downtown') },
      { type: 'REST_OR_ADVANCE_TIME' },
    ];

    const eventsOriginal: GameEvent[] = [];
    for (const command of postCommands) {
      const result = await original.dispatch(command);
      expect(result.error).toBeUndefined();
      eventsOriginal.push(...result.events);
    }
    const finalOriginal = original.getState();

    const loadedSession = new GameSession({
      content: createTestRegistry(),
      storage,
      clock: new FakeClock(),
      idGenerator: new SequenceIdGenerator(),
    });
    const loaded = await loadedSession.load('slot-1');
    expect(loaded.envelope.saveId).toBe(saved.envelope.saveId);
    expect(loaded.state).toEqual(preSaveState);
    expect(loaded.events[0]).toMatchObject({ type: 'GameLoaded', slotId: 'slot-1' });

    const eventsLoaded: GameEvent[] = [];
    for (const command of postCommands) {
      const result = await loadedSession.dispatch(command);
      expect(result.error).toBeUndefined();
      eventsLoaded.push(...result.events);
    }
    const finalLoaded = loadedSession.getState();

    expect(finalLoaded).toEqual(finalOriginal);
    expect(finalLoaded.rng).toEqual(finalOriginal.rng);
    expect(eventsLoaded).toEqual(eventsOriginal);
  });

  it('throws no error during stored envelope round-trip and preserves deterministic fields', async () => {
    const { session, storage } = createSession();
    session.newGame('round-trip-session');
    await session.dispatch({
      type: 'BUY_CANDY_STOCK',
      supplierId: interactionId('candy-wholesaler'),
      quantity: 1,
    });
    const saved = await session.save('slot-1');
    const exported = await session.exportSave('slot-1');
    const imported = await session.importSave(exported, 'slot-2');
    expect(imported.saveId).toBe(saved.envelope.saveId);
    expect(imported.slotId).toBe('slot-2');
    expect(imported.state).toEqual(saved.envelope.state);
    expect(storage.getRaw('slot-2')).toBeDefined();
  });
});
