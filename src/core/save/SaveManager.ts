import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { Clock } from '@core/ports/Clock';
import type { IdGenerator } from '@core/ports/IdGenerator';
import type { SaveStorage } from '@core/ports/SaveStorage';
import type { GameEvent } from '@core/events/GameEvent';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import type { SaveEnvelope, SaveSlotId } from '@core/state/SaveEnvelope';
import {
  CURRENT_SCHEMA_VERSION,
  SAVE_FORMAT,
  SLOT_PRIORITY,
  isManualSlotId,
  isSaveSlotId,
} from '@core/state/SaveEnvelope';
import type { SaveSlotMetadata } from '@core/save/SaveSlotMetadata';
import { SaveError, SaveStorageError } from '@core/save/errors';
import type { RawSaveEnvelope } from '@core/save/serialization';
import {
  parseEnvelopeBeforeMigration,
  serializeEnvelope,
  serializeEnvelopeForExport,
  validateEnvelopeBeforeMigration,
  validateEnvelopeShape,
} from '@core/save/serialization';
import type { MigrationRegistry } from '@core/save/migrations/migration-registry';
import { defaultMigrationRegistry } from '@core/save/migrations/migration-registry';
import {
  sanitizeLoadedPosition,
  validateGameState,
} from '@core/engine/validate-loaded-state';
import { canSave } from '@core/engine/save-eligibility';
import { assertPlaytimeMs } from '@core/save/playtime';

export interface SaveManagerDependencies {
  storage: SaveStorage;
  clock: Clock;
  idGenerator: IdGenerator;
  content: ContentRegistry;
  migrationRegistry?: MigrationRegistry;
}

export interface SaveMetadataOptions {
  playtimeMs?: number;
}

export interface LoadedSave {
  slotId: SaveSlotId;
  envelope: SaveEnvelope;
  state: GameState;
  notifications: GameEvent[];
  migratedFromVersion?: number;
}

export interface ExportActiveSessionOptions {
  slotId?: SaveSlotId;
  playtimeMs?: number;
}

export class SaveManager {
  private readonly storage: SaveStorage;
  private readonly clock: Clock;
  private readonly idGenerator: IdGenerator;
  private readonly content: ContentRegistry;
  private readonly migrations: MigrationRegistry;

  constructor(dependencies: SaveManagerDependencies) {
    this.storage = dependencies.storage;
    this.clock = dependencies.clock;
    this.idGenerator = dependencies.idGenerator;
    this.content = dependencies.content;
    this.migrations =
      dependencies.migrationRegistry ?? defaultMigrationRegistry;
  }

  async listSlots(): Promise<SaveSlotMetadata[]> {
    const metadata = await this.storage.listSlots();
    return metadata.map((entry) => this.enrichMetadata(entry));
  }

  async save(
    slotId: SaveSlotId,
    state: GameState,
    options: SaveMetadataOptions = {},
  ): Promise<SaveEnvelope> {
    this.assertValidSlot(slotId);
    if (!isManualSlotId(slotId)) {
      throw new SaveError(
        'invalid-slot',
        'Manual saves must target slot-1, slot-2, or slot-3.',
      );
    }
    if (!canSave(state)) {
      throw new SaveError(
        'not-saveable',
        `Cannot save while game status is '${state.status}'.`,
      );
    }
    const envelope = this.buildEnvelope(slotId, state, options.playtimeMs ?? 0);
    await this.storage.write(slotId, envelope);
    return envelope;
  }

  async autosave(
    state: GameState,
    options: SaveMetadataOptions = {},
  ): Promise<SaveEnvelope> {
    if (!canSave(state)) {
      throw new SaveError(
        'not-saveable',
        `Autosave is blocked while game status is '${state.status}'.`,
      );
    }
    const envelope = this.buildEnvelope('autosave', state, options.playtimeMs ?? 0);
    await this.storage.write('autosave', envelope);
    return envelope;
  }

  async load(slotId: SaveSlotId): Promise<LoadedSave> {
    this.assertValidSlot(slotId);
    const stored = await this.storage.read(slotId);
    if (!stored) {
      throw new SaveError('empty-slot', `No save exists in slot '${slotId}'.`);
    }
    const prepared = this.prepareEnvelope(stored, `slot '${slotId}'`);
    return {
      slotId,
      envelope: prepared.envelope,
      state: prepared.envelope.state,
      notifications: prepared.notifications,
      ...(prepared.migratedFromVersion !== undefined
        ? { migratedFromVersion: prepared.migratedFromVersion }
        : {}),
    };
  }

  async continue(): Promise<LoadedSave | null> {
    const metadata = await this.listSlots();
    const candidates = metadata
      .filter(
        (entry) =>
          entry.exists &&
          !entry.corrupt &&
          typeof entry.savedAt === 'string' &&
          entry.savedAt.length > 0,
      )
      .slice()
      .sort((a, b) => {
        const aSaved = a.savedAt ?? '';
        const bSaved = b.savedAt ?? '';
        if (aSaved > bSaved) return -1;
        if (aSaved < bSaved) return 1;
        return SLOT_PRIORITY[a.slotId] - SLOT_PRIORITY[b.slotId];
      });

    for (const candidate of candidates) {
      try {
        return await this.load(candidate.slotId);
      } catch (error) {
        if (error instanceof SaveStorageError) {
          if (error.code === 'corrupt') continue;
          throw error;
        }
        if (error instanceof SaveError) {
          continue;
        }
        throw error;
      }
    }
    return null;
  }

  async deleteSlot(slotId: SaveSlotId): Promise<void> {
    this.assertValidSlot(slotId);
    await this.storage.delete(slotId);
  }

  async deleteSave(slotId: SaveSlotId): Promise<void> {
    return this.deleteSlot(slotId);
  }

  async exportSlot(slotId: SaveSlotId): Promise<string> {
    this.assertValidSlot(slotId);
    const envelope = await this.storage.read(slotId);
    if (!envelope) {
      throw new SaveError('empty-slot', `No save exists in slot '${slotId}'.`);
    }
    // Preserve stored envelope data on export, including legacy schema shapes
    // that are only migrated when loaded. Current/future shapes still validate fully.
    return serializeEnvelopeForExport(envelope as unknown as RawSaveEnvelope);
  }

  exportActiveSession(
    state: GameState,
    options: ExportActiveSessionOptions = {},
  ): string {
    const slotId = options.slotId ?? 'slot-1';
    this.assertValidSlot(slotId);
    const envelope = this.buildEnvelope(
      slotId,
      state,
      options.playtimeMs ?? 0,
    );
    return serializeEnvelope(envelope);
  }

  async importSave(
    jsonText: string,
    targetSlotId: SaveSlotId,
  ): Promise<SaveEnvelope> {
    this.assertValidSlot(targetSlotId);
    if (!isManualSlotId(targetSlotId)) {
      throw new SaveError(
        'invalid-slot',
        'Imports must target a manual slot (slot-1, slot-2, or slot-3).',
      );
    }
    let parsedRaw: RawSaveEnvelope;
    try {
      parsedRaw = parseEnvelopeBeforeMigration(jsonText);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new SaveError('invalid-import', `Import failed: ${message}`);
    }
    let migrated: SaveEnvelope;
    try {
      const migratedRaw = this.migrations.migrate(parsedRaw, {
        content: this.content,
      });
      const issues = validateEnvelopeShape(migratedRaw);
      if (issues.length > 0) {
        throw new SaveError(
          'invalid-import',
          `Import failed: ${issues.join('; ')}`,
        );
      }
      migrated = migratedRaw as unknown as SaveEnvelope;
    } catch (error) {
      if (error instanceof SaveError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      throw new SaveError('invalid-import', `Import failed: ${message}`);
    }
    const stateIssues = validateGameState(migrated.state, this.content);
    if (stateIssues.length > 0) {
      throw new SaveError(
        'invalid-import',
        `Import failed: ${stateIssues.join('; ')}`,
      );
    }
    const targetEnvelope: SaveEnvelope = {
      ...migrated,
      slotId: targetSlotId,
    };
    await this.storage.write(targetSlotId, targetEnvelope);
    return targetEnvelope;
  }

  private prepareEnvelope(
    stored: SaveEnvelope,
    context: string,
  ): {
    envelope: SaveEnvelope;
    notifications: GameEvent[];
    migratedFromVersion?: number;
  } {
    const preMigrationIssues = validateEnvelopeBeforeMigration(stored);
    if (preMigrationIssues.length > 0) {
      throw new SaveError(
        'invalid-save',
        `Invalid save envelope in ${context}: ${preMigrationIssues.join('; ')}`,
      );
    }
    const storedRaw = stored as unknown as RawSaveEnvelope;
    const originalVersion = storedRaw.schemaVersion;
    let migratedRaw: RawSaveEnvelope;
    try {
      migratedRaw = this.migrations.migrate(storedRaw, {
        content: this.content,
      });
    } catch (error) {
      if (error instanceof SaveError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      throw new SaveError(
        'invalid-save',
        `Failed to migrate save in ${context}: ${message}`,
      );
    }
    const migratedIssues = validateEnvelopeShape(migratedRaw);
    if (migratedIssues.length > 0) {
      throw new SaveError(
        'invalid-save',
        `Migrated save in ${context} is invalid: ${migratedIssues.join('; ')}`,
      );
    }
    const migrated = migratedRaw as unknown as SaveEnvelope;
    const stateIssues = validateGameState(migrated.state, this.content);
    if (stateIssues.length > 0) {
      throw new SaveError(
        'invalid-state',
        `Save in ${context} failed validation: ${stateIssues.join('; ')}`,
      );
    }
    const sanitized = sanitizeLoadedPosition(migrated.state, this.content);
    return {
      envelope: {
        ...migrated,
        state: sanitized.state,
      },
      notifications: sanitized.notifications,
      ...(originalVersion !== CURRENT_SCHEMA_VERSION
        ? { migratedFromVersion: originalVersion }
        : {}),
    };
  }

  private buildEnvelope(
    slotId: SaveSlotId,
    state: GameState,
    playtimeMs: number,
  ): SaveEnvelope {
    try {
      assertPlaytimeMs(playtimeMs);
    } catch (error) {
      throw new SaveError(
        'invalid-metadata',
        error instanceof Error ? error.message : String(error),
      );
    }
    const saveId = this.idGenerator.next('save');
    if (typeof saveId !== 'string' || saveId.length === 0) {
      throw new SaveError('invalid-metadata', 'ID generator returned an invalid saveId.');
    }
    const savedAt = this.clock.nowIso();
    if (typeof savedAt !== 'string' || savedAt.length === 0) {
      throw new SaveError('invalid-metadata', 'Clock returned an invalid savedAt timestamp.');
    }
    const envelope: SaveEnvelope = {
      format: SAVE_FORMAT,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      contentVersion: this.content.version,
      saveId,
      slotId,
      savedAt,
      playtimeMs,
      state: cloneGameState(state),
    };
    return envelope;
  }

  private enrichMetadata(entry: SaveSlotMetadata): SaveSlotMetadata {
    if (!entry.summary) return { ...entry };
    const originalDistrict = entry.summary.districtName;
    let districtName = originalDistrict;
    if (this.content.hasDistrict(originalDistrict)) {
      districtName = this.content.getDistrict(originalDistrict as never).name;
    }
    return {
      ...entry,
      summary: {
        ...entry.summary,
        districtName,
      },
    };
  }

  private assertValidSlot(slotId: SaveSlotId): void {
    if (!isSaveSlotId(slotId)) {
      throw new SaveError('invalid-slot', `Invalid save slot '${String(slotId)}'.`);
    }
  }
}
