import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { RawSaveEnvelope } from '@core/save/serialization';
import { CURRENT_SCHEMA_VERSION } from '@core/state/SaveEnvelope';
import { SaveError } from '@core/save/errors';

export interface MigrationContext {
  content: ContentRegistry;
}

export type EnvelopeMigration = (
  envelope: RawSaveEnvelope,
  context?: MigrationContext,
) => RawSaveEnvelope;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function cloneRecordMap(value: unknown): Record<string, unknown> | undefined {
  return isRecord(value) ? { ...value } : undefined;
}

/**
 * Schema 1 -> 2: backfill runtime entries introduced by content expansion
 * using the active content registry while preserving existing entries,
 * progress, RNG, and untouched envelope metadata. Unknown entries are kept so
 * post-migration validation can still reject them.
 */
export function migrateV1ToV2(
  envelope: RawSaveEnvelope,
  context?: MigrationContext,
): RawSaveEnvelope {
  if (!context?.content) {
    throw new SaveError(
      'migration-missing',
      'Schema migration 1 -> 2 requires an active content registry.',
    );
  }
  const content = context.content;
  const state = isRecord(envelope.state) ? { ...envelope.state } : envelope.state;

  if (isRecord(state)) {
    const districts = cloneRecordMap(state.districts);
    if (districts) {
      for (const district of content.listDistricts()) {
        if (!Object.prototype.hasOwnProperty.call(districts, district.id)) {
          districts[district.id] = { visited: false };
        }
      }
      state.districts = districts;
    }

    const npcs = cloneRecordMap(state.npcs);
    if (npcs) {
      for (const npc of content.listNpcs()) {
        if (!Object.prototype.hasOwnProperty.call(npcs, npc.id)) {
          npcs[npc.id] = { relationship: 0, interactions: 0 };
        }
      }
      state.npcs = npcs;
    }

    const channels = cloneRecordMap(state.channels);
    if (channels) {
      for (const channel of content.listChannels()) {
        if (!Object.prototype.hasOwnProperty.call(channels, channel.id)) {
          channels[channel.id] = {
            unlocked: channel.unlockedByDefault,
            salesCompleted: 0,
          };
        }
      }
      state.channels = channels;
    }
  }

  return {
    ...envelope,
    schemaVersion: 2,
    state,
  };
}

/**
 * Schema 2 -> 3: backfill runtime channel entries introduced by the passive
 * channel content expansion. Existing entries, progress, RNG, and metadata are
 * preserved; unknown entries remain for post-migration validation.
 */
export function migrateV2ToV3(
  envelope: RawSaveEnvelope,
  context?: MigrationContext,
): RawSaveEnvelope {
  if (!context?.content) {
    throw new SaveError(
      'migration-missing',
      'Schema migration 2 -> 3 requires an active content registry.',
    );
  }
  const content = context.content;
  const state = isRecord(envelope.state) ? { ...envelope.state } : envelope.state;

  if (isRecord(state)) {
    const channels = cloneRecordMap(state.channels);
    if (channels) {
      for (const channel of content.listChannels()) {
        if (!Object.prototype.hasOwnProperty.call(channels, channel.id)) {
          channels[channel.id] = {
            unlocked: channel.unlockedByDefault,
            salesCompleted: 0,
          };
        }
      }
      state.channels = channels;
    }
  }

  return {
    ...envelope,
    schemaVersion: 3,
    state,
  };
}

export class MigrationRegistry {
  private readonly migrations = new Map<number, EnvelopeMigration>();

  register(fromVersion: number, migration: EnvelopeMigration): this {
    if (!Number.isInteger(fromVersion) || fromVersion < 0) {
      throw new RangeError('Migration source version must be a nonnegative integer.');
    }
    if (this.migrations.has(fromVersion)) {
      throw new Error(`A migration from schema version ${fromVersion} is already registered.`);
    }
    this.migrations.set(fromVersion, migration);
    return this;
  }

  has(fromVersion: number): boolean {
    return this.migrations.has(fromVersion);
  }

  migrate<TEnvelope extends RawSaveEnvelope>(
    envelope: TEnvelope,
    context?: MigrationContext,
  ): TEnvelope {
    let current: RawSaveEnvelope = cloneRawEnvelope<RawSaveEnvelope>(envelope);
    if (!Number.isInteger(current.schemaVersion) || current.schemaVersion < 0) {
      throw new SaveError(
        'invalid-save',
        `Invalid save schema version '${String(current.schemaVersion)}'.`,
      );
    }
    if (current.schemaVersion > CURRENT_SCHEMA_VERSION) {
      throw new SaveError(
        'unsupported-schema-version',
        `Save schema version ${current.schemaVersion} is newer than supported version ${CURRENT_SCHEMA_VERSION}.`,
      );
    }
    while (current.schemaVersion < CURRENT_SCHEMA_VERSION) {
      const fromVersion = current.schemaVersion;
      const migration = this.migrations.get(fromVersion);
      if (!migration) {
        throw new SaveError(
          'migration-missing',
          `No migration registered from schema version ${fromVersion} to ${fromVersion + 1}.`,
        );
      }
      const migrated = migration(cloneRawEnvelope(current), context);
      if (!migrated || migrated.schemaVersion !== fromVersion + 1) {
        throw new SaveError(
          'invalid-save',
          `Migration from schema version ${fromVersion} must produce version ${fromVersion + 1}.`,
        );
      }
      current = cloneRawEnvelope(migrated);
    }
    return current as unknown as TEnvelope;
  }
}

function cloneRawEnvelope<TEnvelope extends RawSaveEnvelope>(envelope: TEnvelope): TEnvelope {
  // Envelopes are JSON data; JSON cloning keeps migrations isolated from stored data.
  return JSON.parse(JSON.stringify(envelope)) as TEnvelope;
}

export function createDefaultMigrationRegistry(): MigrationRegistry {
  const registry = new MigrationRegistry();
  registry.register(1, migrateV1ToV2);
  registry.register(2, migrateV2ToV3);
  return registry;
}

export const defaultMigrationRegistry = createDefaultMigrationRegistry();
