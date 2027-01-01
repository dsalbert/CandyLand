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

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value);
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

/**
 * Schema 3 -> 4: replace the terminal `arrested` status with deterministic
 * `jailed` booking terms/confiscation/heat reset using active content balance.
 * Playing and policeEncounter states are preserved unchanged without adding
 * `jail`, and malformed legacy booking fields are left untouched so
 * post-migration validation rejects them instead of the migration throwing.
 */
export function migrateV3ToV4(
  envelope: RawSaveEnvelope,
  context?: MigrationContext,
): RawSaveEnvelope {
  if (!context?.content) {
    throw new SaveError(
      'migration-missing',
      'Schema migration 3 -> 4 requires an active content registry.',
    );
  }
  const content = context.content;
  const jailBalance = content.balance.jail;
  const state = isRecord(envelope.state) ? { ...envelope.state } : envelope.state;

  if (isRecord(state) && state.status === 'arrested') {
    state.status = 'jailed';
    const clock = isRecord(state.clock) ? state.clock : undefined;
    if (clock && isInteger(clock.day) && clock.day >= 1) {
      state.jail = {
        releaseDay: clock.day + jailBalance.sentenceDays,
        bailAmount: jailBalance.bailCost,
      };
    }

    if (isInteger(state.money) && state.money >= 0) {
      const moneyConfiscated = Math.floor(
        (state.money * jailBalance.confiscateMoneyPercent) / 100,
      );
      state.money = Math.max(0, state.money - moneyConfiscated);
    }

    if (isRecord(state.inventory)) {
      const inventory: Record<string, unknown> = { ...state.inventory };
      for (const item of content.listItems()) {
        if (item.kind !== 'candy') continue;
        if (!Object.prototype.hasOwnProperty.call(inventory, item.id)) continue;
        const quantity = inventory[item.id];
        if (!isInteger(quantity) || quantity <= 0) continue;
        const confiscated = Math.floor(
          (quantity * jailBalance.confiscateCandyPercent) / 100,
        );
        if (confiscated <= 0) continue;
        const remaining = quantity - confiscated;
        if (remaining === 0) {
          delete inventory[item.id];
        } else {
          inventory[item.id] = remaining;
        }
      }
      state.inventory = inventory;
    }

    if (isInteger(state.heat) && state.heat >= 0 && state.heat <= 100) {
      state.heat = Math.min(state.heat, jailBalance.heatAfterBooking);
    }
  }

  return {
    ...envelope,
    schemaVersion: 4,
    state,
  };
}

/**
 * Schema 4 -> 5: introduce optional `player.interiorId` for enterable
 * buildings. Schema 4 states are exterior-only, so state and metadata are
 * preserved unchanged without adding `interiorId`; malformed fields remain
 * for post-migration validation to reject.
 */
export function migrateV4ToV5(envelope: RawSaveEnvelope): RawSaveEnvelope {
  const state = isRecord(envelope.state) ? { ...envelope.state } : envelope.state;
  if (isRecord(state) && isRecord(state.player)) {
    state.player = { ...state.player };
  }
  return {
    ...envelope,
    schemaVersion: 5,
    state,
  };
}

/**
 * Schema 5 -> 6: record trial eligibility for existing jail bookings. Jailed
 * states receive `trialUsed: false` when the flag is missing; all other state,
 * progress, RNG, metadata, and unknown entries are preserved. Malformed fields
 * are left for post-migration validation to reject.
 */
export function migrateV5ToV6(envelope: RawSaveEnvelope): RawSaveEnvelope {
  const state = isRecord(envelope.state) ? { ...envelope.state } : envelope.state;
  if (isRecord(state) && state.status === 'jailed' && isRecord(state.jail)) {
    const jail = { ...state.jail };
    if (!Object.prototype.hasOwnProperty.call(jail, 'trialUsed')) {
      jail.trialUsed = false;
    }
    state.jail = jail;
  }
  return {
    ...envelope,
    schemaVersion: 6,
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
  registry.register(3, migrateV3ToV4);
  registry.register(4, migrateV4ToV5);
  registry.register(5, migrateV5ToV6);
  return registry;
}

export const defaultMigrationRegistry = createDefaultMigrationRegistry();
