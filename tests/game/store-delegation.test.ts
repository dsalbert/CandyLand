import { describe, expect, it } from 'vitest';
import {
  GameSession,
  SaveStorageError,
  channelId,
  createInitialState,
  itemId,
  npcId,
  parseEnvelope,
  serializeEnvelope,
  type GameEvent,
} from '@core/index';
import { InMemorySaveStorage } from '@platform/storage/InMemorySaveStorage';
import { GameStore } from '@game/GameStore';
import {
  FakeClock,
  SequenceIdGenerator,
  createTestRegistry,
  createTestState,
  makeEnvelope,
  mutateState,
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const street = channelId('street');
const mara = npcId('mara');

function createHarness(storage = new InMemorySaveStorage(), seed = 'candyland') {
  const content = createTestRegistry();
  const clock = new FakeClock();
  const ids = new SequenceIdGenerator();
  const session = new GameSession({
    content,
    storage,
    clock,
    idGenerator: ids,
  });
  const store = new GameStore({ session, content });
  store.newGame(seed);
  return { content, storage, clock, ids, session, store };
}

describe('GameStore session integration', () => {
  it('starts deterministic new games and delegates save/load/delete/import/export', async () => {
    const content = createTestRegistry();
    const first = createHarness(new InMemorySaveStorage(), 'lucky');
    const second = createHarness(new InMemorySaveStorage(), 'lucky');
    expect(first.store.getState()).toEqual(second.store.getState());
    expect(first.store.getState()).toEqual(createInitialState('lucky', content));
    expect(first.store.getState().seed).toBe('lucky');

    const events: GameEvent[] = [];
    first.store.onEvent((event) => events.push(event));
    const saved = await first.store.save('slot-1');
    expect(saved.envelope.slotId).toBe('slot-1');
    expect(events.map((event) => event.type)).toContain('GameSaved');

    const slots = await first.store.listSlots();
    expect(slots).toHaveLength(4);
    expect(slots[0]).toMatchObject({
      slotId: 'slot-1',
      exists: true,
      summary: { day: 1, money: 30, heat: 0, districtName: 'Downtown' },
    });

    const exported = await first.store.exportSave('slot-1');
    expect(parseEnvelope(exported).saveId).toBe(saved.envelope.saveId);

    const imported = await first.store.importSave(exported, 'slot-3');
    expect(imported.slotId).toBe('slot-3');
    expect(imported.saveId).toBe(saved.envelope.saveId);
    expect((await first.store.listSlots())[2]).toMatchObject({ exists: true });

    first.clock.set('2026-07-01T00:00:00.000Z');
    await first.store.save('slot-2');
    const continued = await first.store.continue();
    expect(continued?.slotId).toBe('slot-2');

    const activeExport = first.store.exportActiveSession();
    const activeEnvelope = parseEnvelope(activeExport);
    expect(activeEnvelope.format).toBe('candyland-save');
    expect(activeEnvelope.state.seed).toBe('lucky');

    await first.store.deleteSave('slot-2');
    expect((await first.store.listSlots())[1]).toMatchObject({ exists: false });
    const loaded = await first.store.load('slot-1');
    expect(loaded.slotId).toBe('slot-1');
    expect(first.store.getState()).toEqual(saved.envelope.state);
  });

  it('returns null from continue when no valid save exists', async () => {
    const { store, storage } = createHarness();
    storage.setRaw('slot-1', '{broken');
    expect(await store.continue()).toBeNull();
  });

  it('accumulates and persists playtime across saves and loads', async () => {
    const { store } = createHarness();
    store.recordPlaytime(1500);
    expect(store.getPlaytimeMs()).toBe(1500);
    const saved = await store.save('slot-1');
    expect(saved.envelope.playtimeMs).toBe(1500);
    expect(parseEnvelope(store.exportActiveSession()).playtimeMs).toBe(1500);
    store.recordPlaytime(500);
    expect(store.getPlaytimeMs()).toBe(2000);
    await store.save('slot-2');
    await store.load('slot-1');
    expect(store.getPlaytimeMs()).toBe(1500);
  });

  it('autosaves a non-rest sale crossing midnight and leaves manual slots intact', async () => {
    const content = createTestRegistry();
    const storage = new InMemorySaveStorage();
    const nearMidnight = mutateState(createTestState('candyland', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
    });
    const rawManual = serializeEnvelope(makeEnvelope(nearMidnight, { slotId: 'slot-1' }));
    storage.setRaw('slot-1', rawManual);
    const session = new GameSession({
      content,
      storage,
      clock: new FakeClock(),
      idGenerator: new SequenceIdGenerator(),
    });
    const store = new GameStore({ session, content });
    await store.load('slot-1');
    const events: GameEvent[] = [];
    store.onEvent((event) => events.push(event));

    const result = await store.dispatch({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(result.error).toBeUndefined();
    expect(result.state.clock).toEqual({ day: 2, minutes: 5 });
    expect(events.map((event) => event.type)).toContain('SaleCompleted');
    const auto = await storage.read('autosave');
    expect(auto?.slotId).toBe('autosave');
    expect(auto?.state.clock).toEqual({ day: 2, minutes: 5 });
    expect(storage.getRaw('slot-1')).toBe(rawManual);
  });

  it('surfaces autosave failures without blocking unsaved play', async () => {
    const content = createTestRegistry();
    const storage = new InMemorySaveStorage();
    const nearMidnight = mutateState(createTestState('candyland', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
    });
    storage.setRaw(
      'slot-1',
      serializeEnvelope(makeEnvelope(nearMidnight, { slotId: 'slot-1' })),
    );
    const session = new GameSession({
      content,
      storage,
      clock: new FakeClock(),
      idGenerator: new SequenceIdGenerator(),
    });
    const store = new GameStore({ session, content });
    await store.load('slot-1');
    storage.setWriteError('quota');
    const result = await store.dispatch({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(result.error).toBeUndefined();
    expect(result.state.clock.day).toBe(2);
    expect(store.getLastAutosaveError()).toBeInstanceOf(SaveStorageError);
    expect((store.getLastAutosaveError() as SaveStorageError).code).toBe('quota');
    expect(await storage.read('autosave')).toBeNull();
  });

  it('exports the active session without requiring available storage', async () => {
    const storage = new InMemorySaveStorage({ unavailable: true });
    const { store } = createHarness(storage, 'offline-seed');
    expect(store.hasActiveSession()).toBe(true);
    await expect(store.listSlots()).rejects.toMatchObject({ code: 'unavailable' });
    await expect(store.save('slot-1')).rejects.toMatchObject({ code: 'unavailable' });
    const envelope = parseEnvelope(store.exportActiveSession());
    expect(envelope.slotId).toBe('slot-1');
    expect(envelope.state.seed).toBe('offline-seed');
  });
});
