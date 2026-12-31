import { afterEach, describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  GameSession,
  SaveStorageError,
  serializeEnvelope,
  type SaveEnvelope,
} from '@core/index';
import {
  INDEXED_DB_SAVE_DATABASE_NAME,
  INDEXED_DB_SAVE_DATABASE_VERSION,
  INDEXED_DB_SAVE_STORE_NAME,
  IndexedDbSaveStorage,
} from '@platform/index';
import {
  FakeClock,
  SequenceIdGenerator,
  createTestRegistry,
  createTestState,
  makeEnvelope,
} from '../helpers/fixtures';

type FakeEventHandler = ((event: unknown) => void) | null;
type OperationKind = 'get' | 'put' | 'delete';

const originalIndexedDbDescriptor = Object.getOwnPropertyDescriptor(
  globalThis,
  'indexedDB',
);

function restoreGlobalIndexedDb(): void {
  if (originalIndexedDbDescriptor) {
    Object.defineProperty(globalThis, 'indexedDB', originalIndexedDbDescriptor);
  } else {
    Reflect.deleteProperty(globalThis, 'indexedDB');
  }
}

function namedError(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

function cloneValue<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    throw namedError('DataCloneError', 'Value could not be cloned.');
  }
}

function extractKey(value: unknown, keyPath: string): string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw namedError('DataError', 'Stored value must be an object.');
  }
  const key = (value as Record<string, unknown>)[keyPath];
  if (typeof key !== 'string') {
    throw namedError('DataError', `Missing string key path '${keyPath}'.`);
  }
  return key;
}

interface FakeStore {
  readonly name: string;
  readonly keyPath: string;
  readonly values: Map<string, unknown>;
}

interface FakeDatabaseRecord {
  version: number;
  readonly stores: Map<string, FakeStore>;
}

type StagedOperation =
  | { kind: 'put'; value: unknown }
  | { kind: 'delete' };

class FakeRequest<T> {
  result: T | undefined;
  error: unknown = null;
  onsuccess: FakeEventHandler = null;
  onerror: FakeEventHandler = null;

  constructor(readonly transaction: FakeTransaction) {}
}

class FakeOpenRequest {
  result: FakeDatabaseConnection | undefined;
  error: unknown = null;
  onupgradeneeded: FakeEventHandler = null;
  onsuccess: FakeEventHandler = null;
  onerror: FakeEventHandler = null;
  onblocked: FakeEventHandler = null;
  transaction: { abort(): void } | undefined;
}

class FakeObjectStore {
  constructor(
    private readonly transaction: FakeTransaction,
    private readonly store: FakeStore,
  ) {}

  get(key: string): FakeRequest<unknown> {
    return this.transaction.enqueue(this.store, 'get', key, undefined);
  }

  put(value: unknown): FakeRequest<unknown> {
    return this.transaction.enqueue(this.store, 'put', undefined, value);
  }

  delete(key: string): FakeRequest<unknown> {
    return this.transaction.enqueue(this.store, 'delete', key, undefined);
  }
}

class FakeTransaction {
  oncomplete: FakeEventHandler = null;
  onerror: FakeEventHandler = null;
  onabort: FakeEventHandler = null;
  error: unknown = null;
  private aborted = false;
  private finished = false;
  private pendingRequests = 0;
  private readonly staged = new Map<string, Map<string, StagedOperation>>();

  constructor(
    private readonly factory: FakeIndexedDb,
    private readonly mode: IDBTransactionMode,
    private readonly stores: Map<string, FakeStore>,
  ) {}

  objectStore(name: string): FakeObjectStore {
    if (this.aborted || this.finished) {
      throw namedError('TransactionInactiveError', 'Transaction is not active.');
    }
    const store = this.stores.get(name);
    if (!store) {
      throw namedError('NotFoundError', `Object store '${name}' not found.`);
    }
    return new FakeObjectStore(this, store);
  }

  abort(): void {
    if (this.aborted || this.finished) return;
    const error = this.error ?? namedError('AbortError', 'Transaction aborted.');
    this.abortWithError(error, false);
  }

  enqueue(
    store: FakeStore,
    kind: OperationKind,
    key: string | undefined,
    value: unknown,
  ): FakeRequest<unknown> {
    if (this.aborted || this.finished) {
      throw namedError('TransactionInactiveError', 'Transaction is not active.');
    }
    let recordKey: string;
    let storedValue: unknown;
    if (kind === 'put') {
      recordKey = extractKey(value, store.keyPath);
      storedValue = cloneValue(value);
    } else {
      if (typeof key !== 'string') {
        throw namedError('DataError', 'Key must be a string.');
      }
      recordKey = key;
      storedValue = undefined;
    }
    const request = new FakeRequest<unknown>(this);
    this.pendingRequests += 1;
    queueMicrotask(() => {
      this.processRequest(request, store, kind, recordKey, storedValue);
    });
    return request;
  }

  private processRequest(
    request: FakeRequest<unknown>,
    store: FakeStore,
    kind: OperationKind,
    key: string,
    value: unknown,
  ): void {
    if (this.aborted || this.finished) return;
    const failure = this.factory.failureFor(kind);
    if (failure !== undefined) {
      request.error = failure;
      request.onerror?.({ target: request });
      this.abortWithError(failure, true);
      return;
    }
    if (kind === 'get') {
      request.result = this.readVisibleValue(store, key);
    } else if (kind === 'put') {
      this.stage(store.name, key, { kind: 'put', value });
      request.result = key;
    } else {
      this.stage(store.name, key, { kind: 'delete' });
      request.result = undefined;
    }
    request.onsuccess?.({ target: request });
    this.pendingRequests -= 1;
    if (this.pendingRequests === 0) {
      queueMicrotask(() => this.completeIfIdle());
    }
  }

  private stage(
    storeName: string,
    key: string,
    operation: StagedOperation,
  ): void {
    let operations = this.staged.get(storeName);
    if (!operations) {
      operations = new Map<string, StagedOperation>();
      this.staged.set(storeName, operations);
    }
    operations.set(key, operation);
  }

  private readVisibleValue(store: FakeStore, key: string): unknown {
    const stagedOperation = this.staged.get(store.name)?.get(key);
    if (stagedOperation) {
      return stagedOperation.kind === 'put'
        ? cloneValue(stagedOperation.value)
        : undefined;
    }
    const value = store.values.get(key);
    return value === undefined ? undefined : cloneValue(value);
  }

  private completeIfIdle(): void {
    if (this.aborted || this.finished || this.pendingRequests > 0) return;
    if (
      this.mode !== 'readonly' &&
      this.factory.failTransactionCommit !== undefined
    ) {
      this.abortWithError(this.factory.failTransactionCommit, false);
      return;
    }
    for (const [storeName, operations] of this.staged) {
      const store = this.stores.get(storeName);
      if (!store) continue;
      for (const [key, operation] of operations) {
        if (operation.kind === 'put') {
          store.values.set(key, operation.value);
        } else {
          store.values.delete(key);
        }
      }
    }
    this.staged.clear();
    this.finished = true;
    this.oncomplete?.({ target: this });
  }

  private abortWithError(error: unknown, notifyError: boolean): void {
    if (this.aborted || this.finished) return;
    this.aborted = true;
    this.error = error;
    this.staged.clear();
    this.pendingRequests = 0;
    if (notifyError) {
      this.onerror?.({ target: this });
    }
    queueMicrotask(() => {
      this.onabort?.({ target: this });
    });
  }
}

class FakeDatabaseConnection {
  onversionchange: (() => void) | null = null;
  onclose: (() => void) | null = null;
  closed = false;

  constructor(
    private readonly factory: FakeIndexedDb,
    private readonly record: FakeDatabaseRecord,
  ) {}

  get objectStoreNames(): { contains(name: string): boolean } {
    return {
      contains: (name: string) => this.record.stores.has(name),
    };
  }

  createObjectStore(name: string, options?: { keyPath?: string }): void {
    if (this.record.stores.has(name)) {
      throw namedError('ConstraintError', `Object store '${name}' already exists.`);
    }
    const store: FakeStore = {
      name,
      keyPath: options?.keyPath ?? 'id',
      values: new Map<string, unknown>(),
    };
    this.record.stores.set(name, store);
  }

  transaction(
    storeNames: string | string[],
    mode: IDBTransactionMode = 'readonly',
  ): FakeTransaction {
    if (this.closed) {
      throw namedError('InvalidStateError', 'Database connection is closed.');
    }
    if (this.factory.failTransactionCreate !== undefined) {
      throw this.factory.failTransactionCreate;
    }
    const names = Array.isArray(storeNames) ? storeNames : [storeNames];
    const stores = new Map<string, FakeStore>();
    for (const name of names) {
      const store = this.record.stores.get(name);
      if (!store) {
        throw namedError('NotFoundError', `Object store '${name}' not found.`);
      }
      stores.set(name, store);
    }
    return new FakeTransaction(this.factory, mode, stores);
  }

  close(): void {
    this.closed = true;
  }
}

class FakeIndexedDb {
  readonly databases = new Map<string, FakeDatabaseRecord>();
  readonly requestedDatabases: Array<{
    name: string;
    version: number | undefined;
  }> = [];
  failOpen: unknown;
  blockOpen = false;
  failGet: unknown;
  failPut: unknown;
  failDelete: unknown;
  failTransactionCreate: unknown;
  failTransactionCommit: unknown;
  readonly factory: IDBFactory;

  constructor() {
    this.factory = {
      open: (name: string, version?: number) => this.open(name, version),
    } as unknown as IDBFactory;
  }

  failureFor(kind: OperationKind): unknown {
    if (kind === 'get') return this.failGet;
    if (kind === 'put') return this.failPut;
    return this.failDelete;
  }

  open(name: string, version?: number): FakeOpenRequest {
    this.requestedDatabases.push({ name, version });
    const request = new FakeOpenRequest();
    queueMicrotask(() => this.processOpen(request, name, version));
    return request;
  }

  seedRaw(slotId: string, raw: unknown): void {
    const store = this.ensureDefaultStore();
    store.values.set(slotId, { slotId, raw });
  }

  seedValue(key: string, value: unknown): void {
    const store = this.ensureDefaultStore();
    store.values.set(key, value);
  }

  getStoredValue(slotId: string): unknown {
    return this.databases
      .get(INDEXED_DB_SAVE_DATABASE_NAME)
      ?.stores.get(INDEXED_DB_SAVE_STORE_NAME)
      ?.values.get(slotId);
  }

  storedSlotIds(): string[] {
    const store = this.databases
      .get(INDEXED_DB_SAVE_DATABASE_NAME)
      ?.stores.get(INDEXED_DB_SAVE_STORE_NAME);
    return store ? [...store.values.keys()] : [];
  }

  private ensureDefaultStore(): FakeStore {
    let database = this.databases.get(INDEXED_DB_SAVE_DATABASE_NAME);
    if (!database) {
      database = {
        version: INDEXED_DB_SAVE_DATABASE_VERSION,
        stores: new Map(),
      };
      this.databases.set(INDEXED_DB_SAVE_DATABASE_NAME, database);
    }
    let store = database.stores.get(INDEXED_DB_SAVE_STORE_NAME);
    if (!store) {
      store = {
        name: INDEXED_DB_SAVE_STORE_NAME,
        keyPath: 'slotId',
        values: new Map(),
      };
      database.stores.set(INDEXED_DB_SAVE_STORE_NAME, store);
    }
    return store;
  }

  private processOpen(
    request: FakeOpenRequest,
    name: string,
    version: number | undefined,
  ): void {
    if (this.blockOpen) {
      request.onblocked?.({ target: request });
      return;
    }
    if (this.failOpen !== undefined) {
      request.error = this.failOpen;
      request.onerror?.({ target: request });
      return;
    }
    const requestedVersion = version ?? 1;
    const existing = this.databases.get(name);
    if (existing && requestedVersion < existing.version) {
      request.error = namedError(
        'VersionError',
        `Database '${name}' has a higher version than requested.`,
      );
      request.onerror?.({ target: request });
      return;
    }
    let database: FakeDatabaseRecord;
    let needsUpgrade = false;
    if (existing) {
      database = existing;
      if (requestedVersion > existing.version) {
        existing.version = requestedVersion;
        needsUpgrade = true;
      }
    } else {
      database = { version: requestedVersion, stores: new Map() };
      this.databases.set(name, database);
      needsUpgrade = true;
    }
    const connection = new FakeDatabaseConnection(this, database);
    request.result = connection;
    if (needsUpgrade) {
      request.onupgradeneeded?.({ target: request });
    }
    queueMicrotask(() => {
      request.onsuccess?.({ target: request });
    });
  }
}

function createSession(storage: IndexedDbSaveStorage) {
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

afterEach(() => {
  restoreGlobalIndexedDb();
});

describe('IndexedDbSaveStorage', () => {
  it('uses one keyed object store and round-trips envelopes across four fixed slots', async () => {
    expect(INDEXED_DB_SAVE_DATABASE_NAME).toBe('candyland-saves');
    expect(INDEXED_DB_SAVE_STORE_NAME).toBe('saves');
    expect(INDEXED_DB_SAVE_DATABASE_VERSION).toBe(1);

    const fake = new FakeIndexedDb();
    const storage = new IndexedDbSaveStorage({ factory: fake.factory });
    const content = createTestRegistry();
    const envelope = makeEnvelope(createTestState('idb-roundtrip', content), {
      slotId: 'slot-1',
      saveId: 'save-idb',
      savedAt: '2026-06-01T10:00:00.000Z',
      playtimeMs: 4300,
    });

    const emptySlots = await storage.listSlots();
    expect(emptySlots.map((slot) => slot.slotId)).toEqual([
      'slot-1',
      'slot-2',
      'slot-3',
      'autosave',
    ]);
    expect(emptySlots.every((slot) => !slot.exists && !slot.corrupt)).toBe(true);
    expect(await storage.read('slot-1')).toBeNull();
    expect(fake.requestedDatabases).toEqual([
      {
        name: INDEXED_DB_SAVE_DATABASE_NAME,
        version: INDEXED_DB_SAVE_DATABASE_VERSION,
      },
    ]);

    const database = fake.databases.get(INDEXED_DB_SAVE_DATABASE_NAME);
    expect(database?.stores.has(INDEXED_DB_SAVE_STORE_NAME)).toBe(true);
    expect(database?.stores.get(INDEXED_DB_SAVE_STORE_NAME)?.keyPath).toBe(
      'slotId',
    );

    await storage.write('slot-1', envelope);
    expect(fake.storedSlotIds()).toEqual(['slot-1']);
    expect(fake.getStoredValue('slot-1')).toEqual({
      slotId: 'slot-1',
      raw: serializeEnvelope(envelope),
    });
    expect(await storage.read('slot-1')).toEqual(envelope);

    const slots = await storage.listSlots();
    expect(slots[0]).toMatchObject({
      slotId: 'slot-1',
      kind: 'manual',
      exists: true,
      corrupt: false,
      saveId: 'save-idb',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      contentVersion: content.version,
      savedAt: '2026-06-01T10:00:00.000Z',
      playtimeMs: 4300,
      summary: { day: 1, money: 30, heat: 0, districtName: 'downtown' },
    });
    expect(slots[3]).toMatchObject({
      slotId: 'autosave',
      kind: 'autosave',
      exists: false,
      corrupt: false,
    });

    const autosave = makeEnvelope(createTestState('autosave-idb', content), {
      slotId: 'autosave',
      saveId: 'save-auto',
    });
    const slot2 = makeEnvelope(createTestState('slot2-idb', content), {
      slotId: 'slot-2',
      saveId: 'save-slot2',
    });
    await storage.write('autosave', autosave);
    await storage.write('slot-2', slot2);
    expect(await storage.read('autosave')).toEqual(autosave);
    expect(await storage.read('slot-2')).toEqual(slot2);

    await storage.delete('slot-1');
    expect(await storage.read('slot-1')).toBeNull();
    expect(await storage.read('slot-2')).toEqual(slot2);
    expect(await storage.read('autosave')).toEqual(autosave);
    expect(fake.storedSlotIds().sort()).toEqual(['autosave', 'slot-2']);
  });

  it('isolates corrupt slot data and malformed records from healthy slots', async () => {
    const fake = new FakeIndexedDb();
    const storage = new IndexedDbSaveStorage({ factory: fake.factory });
    const content = createTestRegistry();
    const good = makeEnvelope(createTestState('good-idb', content), {
      slotId: 'slot-1',
      saveId: 'good-save',
    });
    fake.seedRaw('slot-1', serializeEnvelope(good));
    fake.seedRaw('slot-2', '{not json');
    fake.seedRaw(
      'slot-3',
      JSON.stringify({
        format: 'candyland-save',
        schemaVersion: CURRENT_SCHEMA_VERSION,
      }),
    );
    fake.seedValue('autosave', { slotId: 'autosave', raw: 42 });

    const slots = await storage.listSlots();
    expect(slots).toHaveLength(4);
    expect(slots[0]).toMatchObject({
      slotId: 'slot-1',
      exists: true,
      corrupt: false,
    });
    expect(slots[1]).toMatchObject({
      slotId: 'slot-2',
      exists: true,
      corrupt: true,
    });
    expect(slots[1]?.error).toMatch(/JSON/i);
    expect(slots[2]).toMatchObject({
      slotId: 'slot-3',
      exists: true,
      corrupt: true,
    });
    expect(slots[3]).toMatchObject({
      slotId: 'autosave',
      exists: true,
      corrupt: true,
    });
    expect(slots[3]?.error).toMatch(/raw save data/i);

    for (const slotId of ['slot-2', 'slot-3', 'autosave'] as const) {
      await expect(storage.read(slotId)).rejects.toBeInstanceOf(
        SaveStorageError,
      );
      await expect(storage.read(slotId)).rejects.toMatchObject({
        code: 'corrupt',
      });
    }
    expect(await storage.read('slot-1')).toEqual(good);

    await storage.delete('slot-2');
    const afterDelete = await storage.listSlots();
    expect(afterDelete[1]).toMatchObject({
      slotId: 'slot-2',
      exists: false,
      corrupt: false,
    });
    expect(afterDelete[2]).toMatchObject({
      slotId: 'slot-3',
      exists: true,
      corrupt: true,
    });
    expect(await storage.read('slot-1')).toEqual(good);
  });

  it('reports equivalent metadata and summary for legacy and summary-less saves', async () => {
    const fake = new FakeIndexedDb();
    const storage = new IndexedDbSaveStorage({ factory: fake.factory });
    const content = createTestRegistry();
    const legacyVersion = CURRENT_SCHEMA_VERSION - 1;
    const legacy = makeEnvelope(createTestState('legacy-idb', content), {
      slotId: 'slot-1',
      saveId: 'legacy-save',
      schemaVersion: legacyVersion,
      contentVersion: '1.2.0',
      savedAt: '2025-01-02T03:04:05.000Z',
      playtimeMs: 1234,
    });
    fake.seedRaw('slot-1', JSON.stringify(legacy));
    fake.seedRaw(
      'slot-2',
      JSON.stringify({
        format: 'candyland-save',
        schemaVersion: CURRENT_SCHEMA_VERSION,
        contentVersion: content.version,
        saveId: 'no-summary',
        slotId: 'slot-2',
        savedAt: '2026-02-03T04:05:06.000Z',
        playtimeMs: 777,
        state: {},
      }),
    );

    const slots = await storage.listSlots();
    expect(slots[0]).toMatchObject({
      slotId: 'slot-1',
      exists: true,
      corrupt: false,
      saveId: 'legacy-save',
      schemaVersion: legacyVersion,
      contentVersion: '1.2.0',
      savedAt: '2025-01-02T03:04:05.000Z',
      playtimeMs: 1234,
    });
    expect(slots[0]?.summary).toEqual({
      day: 1,
      money: 30,
      heat: 0,
      districtName: 'downtown',
    });
    expect(slots[1]).toMatchObject({
      slotId: 'slot-2',
      exists: true,
      corrupt: false,
      saveId: 'no-summary',
      schemaVersion: CURRENT_SCHEMA_VERSION,
      contentVersion: content.version,
      savedAt: '2026-02-03T04:05:06.000Z',
      playtimeMs: 777,
    });
    expect(slots[1]?.summary).toBeUndefined();
  });

  it('does not touch global indexedDB until an operation and resolves it lazily', async () => {
    const fake = new FakeIndexedDb();
    let accesses = 0;
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      get() {
        accesses += 1;
        return fake.factory;
      },
    });

    const storage = new IndexedDbSaveStorage();
    expect(accesses).toBe(0);

    const content = createTestRegistry();
    const envelope = makeEnvelope(createTestState('lazy-idb', content));
    await storage.write('slot-1', envelope);
    expect(accesses).toBeGreaterThan(0);
    expect(await storage.read('slot-1')).toEqual(envelope);
  });

  it('reports typed unavailable errors for missing, blocked, or security-blocked factories', async () => {
    Reflect.deleteProperty(globalThis, 'indexedDB');
    const missing = new IndexedDbSaveStorage();
    await expect(missing.listSlots()).rejects.toBeInstanceOf(SaveStorageError);
    await expect(missing.listSlots()).rejects.toMatchObject({
      code: 'unavailable',
    });
    await expect(
      missing.write('slot-1', {} as SaveEnvelope),
    ).rejects.toMatchObject({ code: 'unavailable' });
    await expect(missing.read('slot-1')).rejects.toMatchObject({
      code: 'unavailable',
    });
    await expect(missing.delete('slot-1')).rejects.toMatchObject({
      code: 'unavailable',
    });

    const disabled = new IndexedDbSaveStorage({ factory: null });
    await expect(disabled.listSlots()).rejects.toMatchObject({
      code: 'unavailable',
    });

    const securityResolver = new IndexedDbSaveStorage({
      resolveFactory: () => {
        throw namedError('SecurityError', 'IndexedDB blocked');
      },
    });
    await expect(securityResolver.listSlots()).rejects.toMatchObject({
      code: 'unavailable',
    });

    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      get() {
        throw namedError('SecurityError', 'global access blocked');
      },
    });
    const blockedGlobal = new IndexedDbSaveStorage();
    await expect(blockedGlobal.listSlots()).rejects.toMatchObject({
      code: 'unavailable',
    });
    await expect(blockedGlobal.listSlots()).rejects.toThrow(
      /global access blocked/,
    );

    const blockedFactory = new FakeIndexedDb();
    blockedFactory.blockOpen = true;
    const blocked = new IndexedDbSaveStorage({
      factory: blockedFactory.factory,
    });
    await expect(blocked.listSlots()).rejects.toMatchObject({
      code: 'unavailable',
    });
    await expect(blocked.listSlots()).rejects.toThrow(/blocked/i);

    const securityFactory = new FakeIndexedDb();
    securityFactory.failOpen = namedError(
      'SecurityError',
      'opening IndexedDB rejected',
    );
    const secure = new IndexedDbSaveStorage({ factory: securityFactory.factory });
    await expect(secure.listSlots()).rejects.toMatchObject({
      code: 'unavailable',
    });
    await expect(secure.listSlots()).rejects.toThrow(
      /opening IndexedDB rejected/,
    );
  });

  it('maps request, transaction, open, and abort failures without altering existing saves', async () => {
    const fake = new FakeIndexedDb();
    const storage = new IndexedDbSaveStorage({ factory: fake.factory });
    const content = createTestRegistry();
    const original = makeEnvelope(createTestState('original-idb', content), {
      slotId: 'slot-1',
      saveId: 'original-save',
    });
    await storage.write('slot-1', original);
    const storedBefore = fake.getStoredValue('slot-1');

    const updated = makeEnvelope(createTestState('updated-idb', content), {
      slotId: 'slot-1',
      saveId: 'updated-save',
    });

    fake.failPut = namedError('QuotaExceededError', 'quota full');
    await expect(storage.write('slot-1', updated)).rejects.toBeInstanceOf(
      SaveStorageError,
    );
    await expect(storage.write('slot-1', updated)).rejects.toMatchObject({
      code: 'quota',
    });
    await expect(storage.write('slot-1', updated)).rejects.toThrow(/quota/i);
    fake.failPut = undefined;
    expect(fake.getStoredValue('slot-1')).toEqual(storedBefore);
    expect(await storage.read('slot-1')).toEqual(original);

    fake.failTransactionCommit = namedError(
      'QuotaExceededError',
      'commit quota full',
    );
    await expect(storage.write('slot-1', updated)).rejects.toMatchObject({
      code: 'quota',
    });
    fake.failTransactionCommit = undefined;
    expect(fake.getStoredValue('slot-1')).toEqual(storedBefore);
    expect(await storage.read('slot-1')).toEqual(original);

    fake.failTransactionCommit = namedError(
      'AbortError',
      'transaction aborted by browser',
    );
    await expect(storage.write('slot-1', updated)).rejects.toMatchObject({
      code: 'io',
    });
    await expect(storage.write('slot-1', updated)).rejects.toThrow(/aborted/i);
    fake.failTransactionCommit = undefined;
    expect(await storage.read('slot-1')).toEqual(original);

    fake.failGet = new Error('read exploded');
    await expect(storage.read('slot-1')).rejects.toMatchObject({ code: 'io' });
    await expect(storage.read('slot-1')).rejects.toThrow(/read exploded/);
    fake.failGet = namedError('SecurityError', 'blocked read');
    await expect(storage.read('slot-1')).rejects.toMatchObject({
      code: 'unavailable',
    });
    fake.failGet = namedError('DataError', 'bad stored data');
    await expect(storage.read('slot-1')).rejects.toMatchObject({
      code: 'corrupt',
    });
    await expect(storage.read('slot-1')).rejects.toThrow(/bad stored data/);
    fake.failGet = undefined;

    fake.failDelete = new Error('delete exploded');
    await expect(storage.delete('slot-1')).rejects.toMatchObject({
      code: 'io',
    });
    fake.failDelete = undefined;
    expect(await storage.read('slot-1')).toEqual(original);

    fake.failTransactionCreate = namedError(
      'InvalidStateError',
      'database closed',
    );
    await expect(storage.read('slot-1')).rejects.toMatchObject({
      code: 'unavailable',
    });
    fake.failTransactionCreate = new Error('cannot start transaction');
    await expect(storage.delete('slot-1')).rejects.toMatchObject({
      code: 'io',
    });
    fake.failTransactionCreate = undefined;

    const ioOpenFactory = new FakeIndexedDb();
    ioOpenFactory.failOpen = new Error('open exploded');
    const ioOpen = new IndexedDbSaveStorage({ factory: ioOpenFactory.factory });
    await expect(ioOpen.read('slot-1')).rejects.toMatchObject({ code: 'io' });
    await expect(ioOpen.read('slot-1')).rejects.toThrow(/open exploded/);

    await expect(
      storage.write('slot-2', { saveId: 'broken' } as unknown as SaveEnvelope),
    ).rejects.toMatchObject({ code: 'io' });
    expect(fake.storedSlotIds()).toEqual(['slot-1']);
    expect(await storage.read('slot-1')).toEqual(original);
  });

  it('integrates with GameSession save, metadata, continue, and load flows', async () => {
    const fake = new FakeIndexedDb();
    const storage = new IndexedDbSaveStorage({ factory: fake.factory });
    const { session, content } = createSession(storage);
    session.newGame('idb-session');
    const saved = await session.save('slot-1');
    expect(saved.envelope.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(saved.envelope.contentVersion).toBe(content.version);

    session.recordPlaytime(2500);
    const secondSave = await session.save('slot-1');
    expect(secondSave.envelope.playtimeMs).toBe(2500);

    const listed = await session.listSlots();
    expect(listed.find((slot) => slot.slotId === 'slot-1')).toMatchObject({
      exists: true,
      corrupt: false,
      saveId: secondSave.envelope.saveId,
      playtimeMs: 2500,
      summary: { day: 1, money: 30, heat: 0, districtName: 'Downtown' },
    });

    const fresh = createSession(storage);
    const continued = await fresh.session.continue();
    expect(continued?.envelope.slotId).toBe('slot-1');
    expect(continued?.state.seed).toBe('idb-session');
    expect(continued?.envelope.playtimeMs).toBe(2500);
    expect(fresh.session.getState().seed).toBe('idb-session');

    await fresh.session.deleteSave('slot-1');
    expect(await fresh.session.listSlots()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          slotId: 'slot-1',
          exists: false,
          corrupt: false,
        }),
      ]),
    );
    expect(await fresh.session.continue()).toBeNull();
  });
});
