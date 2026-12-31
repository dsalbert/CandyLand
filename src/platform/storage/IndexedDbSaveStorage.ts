import type { SaveStorage } from '@core/ports/SaveStorage';
import type { SaveEnvelope, SaveSlotId } from '@core/state/SaveEnvelope';
import { SAVE_SLOT_IDS } from '@core/state/SaveEnvelope';
import type { SaveSlotMetadata } from '@core/save/SaveSlotMetadata';
import { createEmptySlotMetadata } from '@core/save/SaveSlotMetadata';
import { SaveStorageError } from '@core/save/errors';
import { serializeEnvelope } from '@core/save/serialization';
import {
  buildCorruptSlotMetadata,
  buildSlotMetadata,
  parseStoredEnvelope,
} from './StoredSaveEnvelope';

export const INDEXED_DB_SAVE_DATABASE_NAME = 'candyland-saves';
export const INDEXED_DB_SAVE_STORE_NAME = 'saves';
export const INDEXED_DB_SAVE_DATABASE_VERSION = 1;

interface StoredSaveRecord {
  slotId: SaveSlotId;
  raw: string;
}

export interface IndexedDbSaveStorageOptions {
  /** Explicit factory (use null to force the unavailable state, e.g. in tests). */
  factory?: IDBFactory | null;
  /** Lazy resolver used when `factory` is omitted. */
  resolveFactory?: () => IDBFactory;
}

function errorName(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error) {
    return String((error as { name?: unknown }).name ?? '');
  }
  return '';
}

function errorCode(error: unknown): number | undefined {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'number' ? code : undefined;
  }
  return undefined;
}

function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.length > 0) return message;
  }
  return String(error);
}

function classifyIndexedDbError(
  error: unknown,
  operation: string,
): SaveStorageError {
  if (error instanceof SaveStorageError) return error;
  const name = errorName(error);
  const code = errorCode(error);
  if (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  ) {
    return new SaveStorageError(
      'quota',
      `IndexedDB storage quota exceeded while ${operation}. Existing saves were left unchanged.`,
    );
  }
  if (name === 'DataError') {
    return new SaveStorageError(
      'corrupt',
      `IndexedDB reported invalid save data while ${operation}: ${errorMessage(error)}`,
    );
  }
  if (
    name === 'SecurityError' ||
    name === 'InvalidStateError' ||
    name === 'NotAllowedError' ||
    name === 'BlockedError' ||
    name === 'VersionError'
  ) {
    return new SaveStorageError(
      'unavailable',
      `IndexedDB save storage is unavailable while ${operation}: ${errorMessage(error)}`,
    );
  }
  if (name === 'AbortError') {
    return new SaveStorageError(
      'io',
      `IndexedDB transaction aborted while ${operation}: ${errorMessage(error)}`,
    );
  }
  return new SaveStorageError(
    'io',
    `IndexedDB I/O error while ${operation}: ${errorMessage(error)}`,
  );
}

function defaultResolveFactory(): IDBFactory {
  let factory: IDBFactory | undefined;
  try {
    factory = (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  } catch (error) {
    throw classifyIndexedDbError(error, 'opening IndexedDB save storage');
  }
  if (!factory || typeof factory.open !== 'function') {
    throw new SaveStorageError(
      'unavailable',
      'IndexedDB save storage is unavailable in this environment.',
    );
  }
  return factory;
}

function extractEventError(event: Event): unknown {
  const target = event?.target;
  if (target && typeof target === 'object' && 'error' in target) {
    const error = (target as { error?: unknown }).error;
    if (error !== undefined && error !== null) return error;
  }
  return undefined;
}

function extractStoredRaw(slotId: SaveSlotId, value: unknown): string {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`Stored save record for slot '${slotId}' is not an object.`);
  }
  const record = value as { slotId?: unknown; raw?: unknown };
  if (typeof record.slotId !== 'string' || record.slotId !== slotId) {
    throw new Error(`Stored save record does not belong to slot '${slotId}'.`);
  }
  if (typeof record.raw !== 'string') {
    throw new Error(
      `Stored save record for slot '${slotId}' is missing raw save data.`,
    );
  }
  return record.raw;
}

function openDatabaseConnection(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    const fail = (error: unknown): void => {
      if (settled) return;
      settled = true;
      reject(error);
    };

    let request: IDBOpenDBRequest;
    try {
      request = factory.open(
        INDEXED_DB_SAVE_DATABASE_NAME,
        INDEXED_DB_SAVE_DATABASE_VERSION,
      );
    } catch (error) {
      fail(error);
      return;
    }

    request.onupgradeneeded = () => {
      try {
        const database = request.result;
        if (!database.objectStoreNames.contains(INDEXED_DB_SAVE_STORE_NAME)) {
          database.createObjectStore(INDEXED_DB_SAVE_STORE_NAME, {
            keyPath: 'slotId',
          });
        }
      } catch (error) {
        fail(error);
        try {
          request.transaction?.abort();
        } catch {
          // The original upgrade error is more useful than a secondary abort error.
        }
      }
    };
    request.onblocked = () => {
      fail(
        new SaveStorageError(
          'unavailable',
          'IndexedDB save database is blocked by another connection.',
        ),
      );
    };
    request.onerror = () => {
      fail(request.error ?? new Error('Failed to open IndexedDB save database.'));
    };
    request.onsuccess = () => {
      if (settled) {
        try {
          request.result.close();
        } catch {
          // Ignore cleanup failures on a connection that is not used.
        }
        return;
      }
      settled = true;
      resolve(request.result);
    };
  });
}

/**
 * Browser IndexedDB implementation of the SaveStorage port.
 *
 * Uses a single object store (`saves`) in the `candyland-saves` database
 * (version 1), keyed by `slotId`. Each of the four fixed slots stores one JSON
 * envelope string (`{ slotId, raw }`), parsed independently so a corrupt slot
 * never prevents other slots from listing or loading.
 */
export class IndexedDbSaveStorage implements SaveStorage {
  private readonly explicitFactory: IDBFactory | null | undefined;
  private readonly resolver: () => IDBFactory;
  private databasePromise: Promise<IDBDatabase> | null = null;

  constructor(options: IndexedDbSaveStorageOptions = {}) {
    this.explicitFactory = options.factory;
    this.resolver = options.resolveFactory ?? defaultResolveFactory;
  }

  async listSlots(): Promise<SaveSlotMetadata[]> {
    const result: SaveSlotMetadata[] = [];
    for (const slotId of SAVE_SLOT_IDS) {
      const record = await this.readRecord(slotId);
      if (record === undefined) {
        result.push(createEmptySlotMetadata(slotId));
        continue;
      }
      let raw: string;
      try {
        raw = extractStoredRaw(slotId, record);
      } catch (error) {
        result.push(buildCorruptSlotMetadata(slotId, error));
        continue;
      }
      result.push(buildSlotMetadata(slotId, raw));
    }
    return result;
  }

  async read(slotId: SaveSlotId): Promise<SaveEnvelope | null> {
    const record = await this.readRecord(slotId);
    if (record === undefined) return null;
    try {
      const raw = extractStoredRaw(slotId, record);
      return parseStoredEnvelope(raw) as unknown as SaveEnvelope;
    } catch (error) {
      throw new SaveStorageError(
        'corrupt',
        `Slot '${slotId}' contains corrupt save data: ${errorMessage(error)}`,
      );
    }
  }

  async write(slotId: SaveSlotId, save: SaveEnvelope): Promise<void> {
    this.getFactory();
    let serialized: string;
    try {
      serialized = serializeEnvelope(save);
    } catch (error) {
      throw new SaveStorageError(
        'io',
        `Failed to serialize save for slot '${slotId}': ${errorMessage(error)}`,
      );
    }
    const record: StoredSaveRecord = { slotId, raw: serialized };
    await this.execute(`writing slot '${slotId}'`, 'readwrite', (store) =>
      store.put(record),
    );
  }

  async delete(slotId: SaveSlotId): Promise<void> {
    await this.execute(`deleting slot '${slotId}'`, 'readwrite', (store) =>
      store.delete(slotId),
    );
  }

  private getFactory(): IDBFactory {
    if (this.explicitFactory === null) {
      throw new SaveStorageError(
        'unavailable',
        'IndexedDB save storage is unavailable.',
      );
    }
    if (this.explicitFactory !== undefined) return this.explicitFactory;
    try {
      return this.resolver();
    } catch (error) {
      throw classifyIndexedDbError(error, 'opening IndexedDB save storage');
    }
  }

  private openDatabase(): Promise<IDBDatabase> {
    if (this.databasePromise) return this.databasePromise;
    let factory: IDBFactory;
    try {
      factory = this.getFactory();
    } catch (error) {
      return Promise.reject(error);
    }
    const tracked = openDatabaseConnection(factory).then(
      (database) => {
        database.onversionchange = () => {
          database.close();
          if (this.databasePromise === tracked) this.databasePromise = null;
        };
        database.onclose = () => {
          if (this.databasePromise === tracked) this.databasePromise = null;
        };
        return database;
      },
      (error: unknown) => {
        if (this.databasePromise === tracked) this.databasePromise = null;
        throw classifyIndexedDbError(
          error,
          'opening IndexedDB save storage',
        );
      },
    );
    this.databasePromise = tracked;
    return tracked;
  }

  private async readRecord(slotId: SaveSlotId): Promise<unknown> {
    return this.execute(`reading slot '${slotId}'`, 'readonly', (store) =>
      store.get(slotId),
    );
  }

  private async execute<T>(
    operation: string,
    mode: IDBTransactionMode,
    createRequest: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const database = await this.openDatabase();
    let transaction: IDBTransaction;
    try {
      transaction = database.transaction(INDEXED_DB_SAVE_STORE_NAME, mode);
    } catch (error) {
      throw classifyIndexedDbError(error, operation);
    }

    return new Promise<T>((resolve, reject) => {
      let settled = false;
      let hasResult = false;
      let requestResult: T;
      let failure: unknown;

      const fail = (error: unknown): void => {
        if (settled) return;
        settled = true;
        reject(classifyIndexedDbError(error, operation));
      };

      transaction.oncomplete = () => {
        if (settled) return;
        if (!hasResult) {
          fail(new Error('IndexedDB transaction completed without a result.'));
          return;
        }
        settled = true;
        resolve(requestResult);
      };
      transaction.onerror = () => {
        if (failure === undefined) {
          failure =
            transaction.error ?? new Error('IndexedDB transaction failed.');
        }
      };
      transaction.onabort = () => {
        const error =
          failure ??
          transaction.error ??
          new Error('IndexedDB transaction aborted.');
        fail(error);
      };

      let request: IDBRequest<T>;
      try {
        const store = transaction.objectStore(INDEXED_DB_SAVE_STORE_NAME);
        request = createRequest(store);
      } catch (error) {
        failure = error;
        try {
          transaction.abort();
        } catch {
          // The original request setup error is reported below.
        }
        fail(error);
        return;
      }

      request.onsuccess = () => {
        requestResult = request.result;
        hasResult = true;
      };
      request.onerror = (event) => {
        const error =
          request.error ??
          extractEventError(event) ??
          new Error('IndexedDB request failed.');
        failure = error;
        fail(error);
      };
    });
  }
}
