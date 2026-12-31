import { describe, expect, it, vi } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  GameSession,
  SaveStorageError,
  parseEnvelope,
  serializeEnvelope,
  type SaveEnvelope,
} from '@core/index';
import {
  LocalStorageSaveStorage,
  localStorageSaveKey,
  type StorageLike,
} from '@platform/storage/LocalStorageSaveStorage';
import {
  FakeClock,
  SequenceIdGenerator,
  createTestRegistry,
  createTestState,
  makeEnvelope,
} from '../helpers/fixtures';

class MemoryStorage implements StorageLike {
  readonly data = new Map<string, string>();
  failGet: unknown;
  failSet: unknown;
  failRemove: unknown;

  getItem(key: string): string | null {
    if (this.failGet !== undefined) throw this.failGet;
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failSet !== undefined) throw this.failSet;
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    if (this.failRemove !== undefined) throw this.failRemove;
    this.data.delete(key);
  }
}

function namedError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

function createSession(storage: LocalStorageSaveStorage) {
  const content = createTestRegistry();
  const clock = new FakeClock();
  const ids = new SequenceIdGenerator();
  const session = new GameSession({
    content,
    storage,
    clock,
    idGenerator: ids,
  });
  return { session, content, clock, ids };
}

describe('LocalStorageSaveStorage', () => {
  it('uses four fixed namespaced keys and round-trips envelopes', async () => {
    const raw = new MemoryStorage();
    const storage = new LocalStorageSaveStorage({ storage: raw });
    const content = createTestRegistry();
    const state = createTestState('local-storage', content);
    const envelope = makeEnvelope(state, {
      slotId: 'slot-1',
      saveId: 'save-local',
      savedAt: '2026-05-01T12:00:00.000Z',
      playtimeMs: 4200,
    });

    expect(await storage.listSlots()).toHaveLength(4);
    expect(await storage.read('slot-1')).toBeNull();
    await storage.write('slot-1', envelope);
    expect(raw.data.has(localStorageSaveKey('slot-1'))).toBe(true);
    expect(localStorageSaveKey('slot-1')).toBe('candyland:save:slot-1');
    expect(localStorageSaveKey('autosave')).toBe('candyland:save:autosave');
    expect(raw.data.size).toBe(1);
    expect(await storage.read('slot-1')).toEqual(envelope);

    const slots = await storage.listSlots();
    expect(slots.map((slot) => slot.slotId)).toEqual([
      'slot-1',
      'slot-2',
      'slot-3',
      'autosave',
    ]);
    expect(slots[0]).toMatchObject({
      exists: true,
      corrupt: false,
      saveId: 'save-local',
      savedAt: '2026-05-01T12:00:00.000Z',
      playtimeMs: 4200,
      summary: { day: 1, money: 30, heat: 0, districtName: 'downtown' },
    });

    await storage.delete('slot-1');
    expect(raw.data.size).toBe(0);
    expect(await storage.read('slot-1')).toBeNull();
  });

  it('isolates corrupt slots while other slots list and load safely', async () => {
    const raw = new MemoryStorage();
    const storage = new LocalStorageSaveStorage({ storage: raw });
    const content = createTestRegistry();
    const goodState = createTestState('good-slot', content);
    const good = makeEnvelope(goodState, { slotId: 'slot-1' });
    raw.data.set(localStorageSaveKey('slot-1'), serializeEnvelope(good));
    raw.data.set(localStorageSaveKey('slot-2'), '{bad json');
    raw.data.set(
      localStorageSaveKey('slot-3'),
      JSON.stringify({
        format: 'candyland-save',
        schemaVersion: CURRENT_SCHEMA_VERSION,
      }),
    );

    const slots = await storage.listSlots();
    expect(slots).toHaveLength(4);
    expect(slots[0]).toMatchObject({ slotId: 'slot-1', exists: true, corrupt: false });
    expect(slots[1]).toMatchObject({ slotId: 'slot-2', exists: true, corrupt: true });
    expect(slots[1]!.error).toMatch(/JSON/i);
    expect(slots[2]).toMatchObject({ slotId: 'slot-3', exists: true, corrupt: true });
    expect(slots[3]).toMatchObject({ slotId: 'autosave', exists: false, corrupt: false });

    await expect(storage.read('slot-2')).rejects.toBeInstanceOf(SaveStorageError);
    await expect(storage.read('slot-2')).rejects.toMatchObject({ code: 'corrupt' });
    await expect(storage.read('slot-3')).rejects.toMatchObject({ code: 'corrupt' });
    expect(await storage.read('slot-1')).toEqual(good);

    await storage.delete('slot-2');
    expect((await storage.listSlots())[1]).toMatchObject({ exists: false, corrupt: false });
  });

  it('surfaces typed quota failures and preserves the existing save', async () => {
    const raw = new MemoryStorage();
    const storage = new LocalStorageSaveStorage({ storage: raw });
    const { session, content } = createSession(storage);
    session.newGame('quota-session');
    const first = await session.save('slot-1');
    const rawBefore = raw.data.get(localStorageSaveKey('slot-1'))!;

    session.recordPlaytime(1500);
    raw.failSet = namedError('QuotaExceededError', 'quota full');
    await expect(session.save('slot-1')).rejects.toBeInstanceOf(SaveStorageError);
    await expect(session.save('slot-1')).rejects.toMatchObject({ code: 'quota' });
    raw.failSet = undefined;

    expect(raw.data.get(localStorageSaveKey('slot-1'))).toBe(rawBefore);
    const loaded = await storage.read('slot-1');
    expect(loaded).toEqual(first.envelope);
    expect(loaded?.playtimeMs).toBe(0);
    expect(content.version).toBe(loaded?.contentVersion);
  });

  it('surfaces typed unavailable errors for slot operations but still exports active session', async () => {
    const storage = new LocalStorageSaveStorage({
      resolveStorage: () => {
        throw namedError('SecurityError', 'storage blocked');
      },
    });
    const { session } = createSession(storage);
    await expect(storage.listSlots()).rejects.toMatchObject({ code: 'unavailable' });
    await expect(storage.read('slot-1')).rejects.toMatchObject({ code: 'unavailable' });
    await expect(storage.write('slot-1', {} as SaveEnvelope)).rejects.toMatchObject({
      code: 'unavailable',
    });
    await expect(storage.delete('slot-1')).rejects.toMatchObject({ code: 'unavailable' });
    await expect(session.continue()).rejects.toMatchObject({ code: 'unavailable' });

    session.newGame('offline-export');
    await expect(session.save('slot-1')).rejects.toMatchObject({ code: 'unavailable' });
    const exported = session.exportActiveSession();
    const envelope = parseEnvelope(exported);
    expect(envelope.format).toBe('candyland-save');
    expect(envelope.state.seed).toBe('offline-export');
    expect(envelope.slotId).toBe('slot-1');

    const disabled = new LocalStorageSaveStorage({ storage: null });
    await expect(disabled.listSlots()).rejects.toMatchObject({ code: 'unavailable' });
  });

  it('classifies rejected storage operations as unavailable or io', async () => {
    const raw = new MemoryStorage();
    const storage = new LocalStorageSaveStorage({ storage: raw });
    const content = createTestRegistry();
    const envelope = makeEnvelope(createTestState('errors', content));

    raw.failGet = namedError('SecurityError', 'blocked');
    await expect(storage.listSlots()).rejects.toMatchObject({ code: 'unavailable' });
    raw.failGet = undefined;

    raw.failSet = namedError('SecurityError', 'blocked');
    await expect(storage.write('slot-1', envelope)).rejects.toMatchObject({
      code: 'unavailable',
    });
    raw.failSet = new Error('disk on fire');
    await expect(storage.write('slot-1', envelope)).rejects.toMatchObject({ code: 'io' });
    raw.failSet = undefined;

    raw.failRemove = new Error('cannot remove');
    await expect(storage.delete('slot-1')).rejects.toMatchObject({ code: 'io' });
    expect(raw.data.get(localStorageSaveKey('slot-1'))).toBeUndefined();
    expect(vi.isMockFunction(raw.getItem)).toBe(false);
  });
});
