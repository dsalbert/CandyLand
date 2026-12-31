import type { SaveStorage } from '@core/ports/SaveStorage';
import type { SaveEnvelope, SaveSlotId } from '@core/state/SaveEnvelope';
import {
  CURRENT_SCHEMA_VERSION,
  SAVE_SLOT_IDS,
  getSaveSlotKind,
} from '@core/state/SaveEnvelope';
import type { SaveSlotMetadata } from '@core/save/SaveSlotMetadata';
import { createEmptySlotMetadata } from '@core/save/SaveSlotMetadata';
import { SaveError, SaveStorageError, type StorageErrorCode } from '@core/save/errors';
import {
  parseEnvelopeBeforeMigration,
  serializeEnvelope,
  validateEnvelopeShape,
  type RawSaveEnvelope,
} from '@core/save/serialization';

export interface InMemorySaveStorageOptions {
  unavailable?: boolean;
  writeError?: StorageErrorCode | null;
  initialRaw?: Partial<Record<SaveSlotId, string>>;
}

export class InMemorySaveStorage implements SaveStorage {
  private readonly slots = new Map<SaveSlotId, string>();
  private unavailable: boolean;
  private writeError: StorageErrorCode | null;

  constructor(options: InMemorySaveStorageOptions = {}) {
    this.unavailable = options.unavailable ?? false;
    this.writeError = options.writeError ?? null;
    if (options.initialRaw) {
      for (const [slotId, raw] of Object.entries(options.initialRaw)) {
        if (raw !== undefined) this.slots.set(slotId as SaveSlotId, raw);
      }
    }
  }

  setUnavailable(value: boolean): void {
    this.unavailable = value;
  }

  setWriteError(code: StorageErrorCode | null): void {
    this.writeError = code;
  }

  setRaw(slotId: SaveSlotId, raw: string | null): void {
    if (raw === null) {
      this.slots.delete(slotId);
    } else {
      this.slots.set(slotId, raw);
    }
  }

  getRaw(slotId: SaveSlotId): string | undefined {
    return this.slots.get(slotId);
  }

  getRawSnapshot(): Partial<Record<SaveSlotId, string>> {
    const snapshot: Partial<Record<SaveSlotId, string>> = {};
    for (const slotId of SAVE_SLOT_IDS) {
      const raw = this.slots.get(slotId);
      if (raw !== undefined) snapshot[slotId] = raw;
    }
    return snapshot;
  }

  async listSlots(): Promise<SaveSlotMetadata[]> {
    this.assertAvailable();
    return SAVE_SLOT_IDS.map((slotId) => this.readMetadata(slotId));
  }

  async read(slotId: SaveSlotId): Promise<SaveEnvelope | null> {
    this.assertAvailable();
    const raw = this.slots.get(slotId);
    if (raw === undefined) return null;
    try {
      return parseStoredEnvelope(raw) as unknown as SaveEnvelope;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new SaveStorageError(
        'corrupt',
        `Slot '${slotId}' contains corrupt save data: ${message}`,
      );
    }
  }

  async write(slotId: SaveSlotId, save: SaveEnvelope): Promise<void> {
    this.assertAvailable();
    if (this.writeError) {
      const code = this.writeError;
      const reason =
        code === 'quota'
          ? 'Storage quota exceeded'
          : code === 'unavailable'
            ? 'Save storage is unavailable'
            : code === 'corrupt'
              ? 'Storage write failed because the slot is corrupt'
              : 'Storage I/O error';
      throw new SaveStorageError(code, `${reason} while writing slot '${slotId}'.`);
    }
    let serialized: string;
    try {
      serialized = serializeEnvelope(save);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new SaveStorageError(
        'io',
        `Failed to serialize save for slot '${slotId}': ${message}`,
      );
    }
    this.slots.set(slotId, serialized);
  }

  async delete(slotId: SaveSlotId): Promise<void> {
    this.assertAvailable();
    this.slots.delete(slotId);
  }

  private assertAvailable(): void {
    if (this.unavailable) {
      throw new SaveStorageError('unavailable', 'Save storage is unavailable.');
    }
  }

  private readMetadata(slotId: SaveSlotId): SaveSlotMetadata {
    const raw = this.slots.get(slotId);
    if (raw === undefined) {
      return createEmptySlotMetadata(slotId);
    }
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
      const message = error instanceof Error ? error.message : String(error);
      return {
        slotId,
        kind: getSaveSlotKind(slotId),
        exists: true,
        corrupt: true,
        error: `Corrupt save data: ${message}`,
      };
    }
  }
}

function parseStoredEnvelope(raw: string): RawSaveEnvelope {
  const envelope = parseEnvelopeBeforeMigration(raw);
  if (envelope.schemaVersion >= CURRENT_SCHEMA_VERSION) {
    const issues = validateEnvelopeShape(envelope);
    if (issues.length > 0) {
      throw new SaveError('invalid-save', `Invalid save envelope: ${issues.join('; ')}`);
    }
  }
  return envelope;
}

function extractSummary(envelope: SaveEnvelope): SaveSlotMetadata['summary'] {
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
