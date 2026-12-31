import type { SaveStorage } from '@core/ports/SaveStorage';
import type { SaveEnvelope, SaveSlotId } from '@core/state/SaveEnvelope';
import {
  CURRENT_SCHEMA_VERSION,
  SAVE_SLOT_IDS,
  getSaveSlotKind,
} from '@core/state/SaveEnvelope';
import type { SaveSlotMetadata } from '@core/save/SaveSlotMetadata';
import { createEmptySlotMetadata } from '@core/save/SaveSlotMetadata';
import { SaveError, SaveStorageError } from '@core/save/errors';
import {
  parseEnvelopeBeforeMigration,
  serializeEnvelope,
  validateEnvelopeShape,
  type RawSaveEnvelope,
} from '@core/save/serialization';

export const LOCAL_STORAGE_SAVE_PREFIX = 'candyland:save:';

export function localStorageSaveKey(slotId: SaveSlotId): string {
  return `${LOCAL_STORAGE_SAVE_PREFIX}${slotId}`;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LocalStorageSaveStorageOptions {
  /** Explicit storage (use null to force the unavailable state, e.g. in tests). */
  storage?: StorageLike | null;
  /** Lazy resolver used when `storage` is omitted. */
  resolveStorage?: () => StorageLike;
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
  return error instanceof Error ? error.message : String(error);
}

export function classifyStorageError(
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
      `Storage quota exceeded while ${operation}. Existing saves were left unchanged.`,
    );
  }
  if (
    name === 'SecurityError' ||
    name === 'InvalidStateError' ||
    name === 'NotAllowedError'
  ) {
    return new SaveStorageError(
      'unavailable',
      `Save storage is unavailable while ${operation}: ${errorMessage(error)}`,
    );
  }
  return new SaveStorageError(
    'io',
    `Storage I/O error while ${operation}: ${errorMessage(error)}`,
  );
}

function defaultResolveStorage(): StorageLike {
  if (typeof window === 'undefined') {
    throw new SaveStorageError('unavailable', 'Save storage is unavailable in this environment.');
  }
  try {
    const storage = window.localStorage;
    if (!storage) {
      throw new Error('localStorage is missing.');
    }
    return storage as unknown as StorageLike;
  } catch (error) {
    throw classifyStorageError(error, 'opening local storage');
  }
}

/**
 * Browser localStorage implementation of the SaveStorage port.
 *
 * Uses four fixed namespaced keys (`candyland:save:<slotId>`) with independent
 * per-slot reads so a corrupt slot never prevents other slots from listing.
 */
export class LocalStorageSaveStorage implements SaveStorage {
  private readonly explicitStorage: StorageLike | null | undefined;
  private readonly resolver: () => StorageLike;

  constructor(options: LocalStorageSaveStorageOptions = {}) {
    this.explicitStorage = options.storage;
    this.resolver = options.resolveStorage ?? defaultResolveStorage;
  }

  private getStorage(): StorageLike {
    if (this.explicitStorage === null) {
      throw new SaveStorageError('unavailable', 'Save storage is unavailable.');
    }
    if (this.explicitStorage !== undefined) {
      return this.explicitStorage;
    }
    try {
      return this.resolver();
    } catch (error) {
      throw classifyStorageError(error, 'opening local storage');
    }
  }

  async listSlots(): Promise<SaveSlotMetadata[]> {
    const storage = this.getStorage();
    const result: SaveSlotMetadata[] = [];
    for (const slotId of SAVE_SLOT_IDS) {
      let raw: string | null;
      try {
        raw = storage.getItem(localStorageSaveKey(slotId));
      } catch (error) {
        throw classifyStorageError(error, `reading slot '${slotId}'`);
      }
      if (raw === null) {
        result.push(createEmptySlotMetadata(slotId));
        continue;
      }
      result.push(buildMetadata(slotId, raw));
    }
    return result;
  }

  async read(slotId: SaveSlotId): Promise<SaveEnvelope | null> {
    const storage = this.getStorage();
    let raw: string | null;
    try {
      raw = storage.getItem(localStorageSaveKey(slotId));
    } catch (error) {
      throw classifyStorageError(error, `reading slot '${slotId}'`);
    }
    if (raw === null) return null;
    try {
      return parseStoredEnvelope(raw) as unknown as SaveEnvelope;
    } catch (error) {
      throw new SaveStorageError(
        'corrupt',
        `Slot '${slotId}' contains corrupt save data: ${errorMessage(error)}`,
      );
    }
  }

  async write(slotId: SaveSlotId, save: SaveEnvelope): Promise<void> {
    const storage = this.getStorage();
    let serialized: string;
    try {
      serialized = serializeEnvelope(save);
    } catch (error) {
      throw new SaveStorageError(
        'io',
        `Failed to serialize save for slot '${slotId}': ${errorMessage(error)}`,
      );
    }
    try {
      storage.setItem(localStorageSaveKey(slotId), serialized);
    } catch (error) {
      throw classifyStorageError(error, `writing slot '${slotId}'`);
    }
  }

  async delete(slotId: SaveSlotId): Promise<void> {
    const storage = this.getStorage();
    try {
      storage.removeItem(localStorageSaveKey(slotId));
    } catch (error) {
      throw classifyStorageError(error, `deleting slot '${slotId}'`);
    }
  }
}

function parseStoredEnvelope(raw: string): RawSaveEnvelope {
  const envelope = parseEnvelopeBeforeMigration(raw);
  if (envelope.schemaVersion >= CURRENT_SCHEMA_VERSION) {
    const issues = validateEnvelopeShape(envelope);
    if (issues.length > 0) {
      throw new SaveError(
        'invalid-save',
        `Invalid save envelope: ${issues.join('; ')}`,
      );
    }
  }
  return envelope;
}

function buildMetadata(slotId: SaveSlotId, raw: string): SaveSlotMetadata {
  try {
    const envelope = parseStoredEnvelope(raw);
    const metadata: SaveSlotMetadata = {
      slotId,
      kind: getSaveSlotKind(slotId),
      exists: true,
      corrupt: false,
      ...(typeof envelope.saveId === 'string'
        ? { saveId: envelope.saveId }
        : {}),
      schemaVersion: envelope.schemaVersion,
      ...(typeof envelope.contentVersion === 'string'
        ? { contentVersion: envelope.contentVersion }
        : {}),
      ...(typeof envelope.savedAt === 'string'
        ? { savedAt: envelope.savedAt }
        : {}),
      ...(typeof envelope.playtimeMs === 'number' &&
      Number.isFinite(envelope.playtimeMs)
        ? { playtimeMs: envelope.playtimeMs }
        : {}),
    };
    const summary = extractSummary(envelope as unknown as SaveEnvelope);
    if (summary) metadata.summary = summary;
    return metadata;
  } catch (error) {
    return {
      slotId,
      kind: getSaveSlotKind(slotId),
      exists: true,
      corrupt: true,
      error: `Corrupt save data: ${errorMessage(error)}`,
    };
  }
}

function extractSummary(
  envelope: SaveEnvelope,
): SaveSlotMetadata['summary'] {
  const state = envelope.state as unknown as Record<string, unknown>;
  if (!state || typeof state !== 'object') return undefined;
  const clock = state.clock as Record<string, unknown> | undefined;
  const player = state.player as Record<string, unknown> | undefined;
  if (
    !clock ||
    typeof clock.day !== 'number' ||
    !Number.isFinite(clock.day) ||
    typeof state.money !== 'number' ||
    !Number.isFinite(state.money) ||
    typeof state.heat !== 'number' ||
    !Number.isFinite(state.heat) ||
    !player ||
    typeof player.districtId !== 'string'
  ) {
    return undefined;
  }
  return {
    day: clock.day,
    money: state.money,
    heat: state.heat,
    districtName: player.districtId,
  };
}
