import type { RawSaveEnvelope } from '@core/save/serialization';
import { CURRENT_SCHEMA_VERSION } from '@core/state/SaveEnvelope';
import { SaveError } from '@core/save/errors';

export type EnvelopeMigration = (envelope: RawSaveEnvelope) => RawSaveEnvelope;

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

  migrate<TEnvelope extends RawSaveEnvelope>(envelope: TEnvelope): TEnvelope {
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
      const migrated = migration(cloneRawEnvelope(current));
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

export const defaultMigrationRegistry = new MigrationRegistry();
