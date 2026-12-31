import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  MigrationRegistry,
  SaveError,
  channelId,
  createDefaultMigrationRegistry,
  defaultMigrationRegistry,
  districtId,
  migrateV1ToV2,
  migrateV2ToV3,
  npcId,
  parseEnvelope,
  parseEnvelopeBeforeMigration,
  serializeEnvelope,
  validateEnvelopeBeforeMigration,
  validateEnvelopeShape,
  validateGameState,
  type RawSaveEnvelope,
} from '@core/index';
import { CONTENT_VERSION } from '@content/index';
import type { GameState } from '@core/index';
import {
  createTestRegistry,
  createTestState,
  makeEnvelope,
} from '../helpers/fixtures';

describe('save envelope serialization', () => {
  it('round-trips an envelope and keeps schemaVersion only on the envelope', () => {
    const state = createTestState('save-round-trip', createTestRegistry());
    const envelope = makeEnvelope(state, {
      saveId: 'save-abc',
      slotId: 'slot-2',
      savedAt: '2026-05-01T12:34:56.000Z',
      playtimeMs: 5000,
      contentVersion: '1.0.0',
    });
    const json = serializeEnvelope(envelope);
    const parsed = parseEnvelope(json);
    expect(parsed).toEqual(envelope);
    expect(parsed.format).toBe('candyland-save');
    expect(CURRENT_SCHEMA_VERSION).toBe(3);
    expect(CONTENT_VERSION).toBe('1.3.0');
    expect(parsed.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(parsed.contentVersion).toBe('1.0.0');
    expect(parsed.saveId).toBe('save-abc');
    expect(parsed.slotId).toBe('slot-2');
    expect(parsed.savedAt).toBe('2026-05-01T12:34:56.000Z');
    expect(parsed.playtimeMs).toBe(5000);

    const schemaKeys: string[] = [];
    const visit = (value: unknown): void => {
      if (Array.isArray(value)) {
        value.forEach(visit);
      } else if (typeof value === 'object' && value !== null) {
        for (const [key, child] of Object.entries(value)) {
          if (key === 'schemaVersion') schemaKeys.push(key);
          visit(child);
        }
      }
    };
    visit(parsed);
    expect(schemaKeys).toEqual(['schemaVersion']);
    expect(Object.prototype.hasOwnProperty.call(parsed.state, 'schemaVersion')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(parsed.state, 'eventLog')).toBe(false);
  });

  it('rejects malformed JSON and missing or invalid envelope fields', () => {
    expect(() => parseEnvelope('{not json')).toThrow(SaveError);
    expect(() => parseEnvelope('{not json')).toThrow(/not valid JSON/i);

    for (const [field, value] of [
      ['format', 'other-game'],
      ['schemaVersion', 1.5],
      ['contentVersion', ''],
      ['saveId', ''],
      ['slotId', 'slot-9'],
      ['savedAt', ''],
      ['playtimeMs', -1],
      ['state', []],
    ] as const) {
      const raw: Record<string, unknown> = {
        format: 'candyland-save',
        schemaVersion: 1,
        contentVersion: '1.0.0',
        saveId: 'save-1',
        slotId: 'slot-1',
        savedAt: '2026-01-01T00:00:00.000Z',
        playtimeMs: 0,
        state: {},
      };
      raw[field] = value;
      const issues = validateEnvelopeShape(raw);
      expect(issues.length, field).toBeGreaterThan(0);
      expect(issues.join(' '), field).toContain(field);
      expect(() => parseEnvelope(JSON.stringify(raw))).toThrow(/Invalid save envelope/);
    }
    expect(validateEnvelopeShape(null).join(' ')).toMatch(/object/);
  });

  it('applies minimal pre-migration validation so metadata migrations can run', () => {
    const state = createTestState('pre-migration', createTestRegistry());
    const old = {
      ...makeEnvelope(state),
      schemaVersion: 0,
    } as unknown as Record<string, unknown>;
    delete old.contentVersion;
    expect(validateEnvelopeBeforeMigration(old)).toEqual([]);
    expect(validateEnvelopeShape(old).join(' ')).toMatch(/contentVersion/);
    const parsed = parseEnvelopeBeforeMigration(JSON.stringify(old));
    expect(parsed.schemaVersion).toBe(0);
    expect(parseEnvelopeBeforeMigration(
      JSON.stringify({ format: 'candyland-save', schemaVersion: CURRENT_SCHEMA_VERSION + 1 }),
    ).schemaVersion).toBe(CURRENT_SCHEMA_VERSION + 1);
    expect(validateEnvelopeBeforeMigration({ format: 'other', schemaVersion: 1 }).join(' ')).toMatch(
      /format/,
    );
    expect(validateEnvelopeBeforeMigration({ format: 'candyland-save', schemaVersion: 1.5 }).join(' ')).toMatch(
      /schemaVersion/,
    );
  });

  it('reports serialization failures readably without producing partial JSON', () => {
    const state = createTestState('serialize-failure', createTestRegistry());
    const envelope = makeEnvelope(state);
    const circular = envelope.state as unknown as Record<string, unknown>;
    circular.self = circular;
    expect(() => serializeEnvelope(envelope)).toThrow(SaveError);
    expect(() => serializeEnvelope(envelope)).toThrow(/Cannot serialize save/);

    const invalid = makeEnvelope(state, { format: 'wrong' as never });
    expect(() => serializeEnvelope(invalid)).toThrow(/Cannot serialize save/);
  });
});

describe('save migrations', () => {
  it('runs a registered versioned migration and rejects unsupported future versions', () => {
    const state = createTestState('migration', createTestRegistry());
    const current = makeEnvelope(state);
    const currentRaw = current as unknown as RawSaveEnvelope;
    const content = createTestRegistry();
    const currentRegistry = new MigrationRegistry();
    const migratedCurrent = currentRegistry.migrate(currentRaw, { content });
    expect(migratedCurrent).toEqual(currentRaw);
    expect(migratedCurrent).not.toBe(currentRaw);

    const unsupported = { ...currentRaw, schemaVersion: CURRENT_SCHEMA_VERSION + 1 };
    expect(() => currentRegistry.migrate(unsupported, { content })).toThrow(SaveError);
    try {
      currentRegistry.migrate(unsupported, { content });
    } catch (error) {
      expect((error as SaveError).code).toBe('unsupported-schema-version');
      expect((error as SaveError).message).toMatch(/newer than supported/);
    }

    const stateWithoutFlags = JSON.parse(JSON.stringify(state)) as GameState;
    delete (stateWithoutFlags as unknown as Record<string, unknown>).flags;
    const v0 = {
      ...currentRaw,
      schemaVersion: 0,
      state: stateWithoutFlags as unknown,
    };
    const registry = new MigrationRegistry();
    registry.register(0, (envelope) => ({
      ...envelope,
      schemaVersion: 1,
      state: {
        ...(envelope.state as Record<string, unknown>),
        flags: { firstSaleCompleted: false, metSupplier: false },
      },
    }));
    registry.register(1, migrateV1ToV2);
    registry.register(2, migrateV2ToV3);
    expect(registry.has(0)).toBe(true);
    expect(registry.has(1)).toBe(true);
    expect(registry.has(2)).toBe(true);
    const migrated = registry.migrate(v0, { content }) as unknown as typeof current;
    expect(migrated.schemaVersion).toBe(3);
    expect(migrated.state.flags).toEqual({ firstSaleCompleted: false, metSupplier: false });
    expect(migrated.state).toEqual(state);
    expect((v0 as { schemaVersion: number }).schemaVersion).toBe(0);
    expect((v0.state as Record<string, unknown>).flags).toBeUndefined();
    expect(() => registry.register(0, (envelope) => envelope)).toThrow(/already registered/);
  });

  it('registers the default 1 -> 2 content backfill migration', () => {
    expect(defaultMigrationRegistry.has(1)).toBe(true);
    const content = createTestRegistry();
    const freshDefault = createDefaultMigrationRegistry();
    expect(freshDefault.has(1)).toBe(true);
    const state = createTestState('default-migration', content);
    const legacyState = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    delete (legacyState.districts as Record<string, unknown>).uptown;
    delete (legacyState.npcs as Record<string, unknown>).jules;
    delete (legacyState.channels as Record<string, unknown>).street;
    legacyState.money = 77;
    legacyState.rng = { s: 123456 };
    const legacy = {
      ...makeEnvelope(state),
      schemaVersion: 1,
      contentVersion: '1.0.0',
      state: legacyState,
    } as unknown as RawSaveEnvelope;
    const original = JSON.parse(JSON.stringify(legacy));
    const migrated = freshDefault.migrate(legacy, { content });
    expect(migrated.schemaVersion).toBe(3);
    expect(migrated.contentVersion).toBe('1.0.0');
    const migratedState = migrated.state as GameState;
    expect(migratedState.money).toBe(77);
    expect(migratedState.rng).toEqual({ s: 123456 });
    expect(migratedState.districts[districtId('uptown')]).toEqual({ visited: false });
    expect(migratedState.districts[districtId('downtown')]).toEqual({ visited: true });
    expect(migratedState.npcs[npcId('jules')]).toEqual({
      relationship: 0,
      interactions: 0,
    });
    expect(migratedState.npcs[npcId('mara')]).toEqual({ relationship: 0, interactions: 0 });
    expect(migratedState.channels[channelId('street')]).toEqual({
      unlocked: true,
      salesCompleted: 0,
    });
    expect(migratedState.channels[channelId('internet')]).toEqual({
      unlocked: false,
      salesCompleted: 0,
    });
    expect(migratedState.channels[channelId('home')]).toEqual({
      unlocked: false,
      salesCompleted: 0,
    });
    expect(migratedState.channels[channelId('car')]).toEqual({
      unlocked: false,
      salesCompleted: 0,
    });
    expect(validateGameState(migratedState, content)).toEqual([]);
    expect(legacy).toEqual(original);
    expect(() => migrateV1ToV2(legacy)).toThrow(/requires an active content registry/);
  });

  it('migrates a schema v2 save to v3 with passive channel backfill', () => {
    const content = createTestRegistry();
    const state = createTestState('v2-to-v3', content);
    const legacyState = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    const channels = legacyState.channels as Record<string, unknown>;
    delete channels.internet;
    delete channels.home;
    delete channels.car;
    channels.street = { unlocked: true, salesCompleted: 4 };
    legacyState.money = 123;
    legacyState.rng = { s: 987654 };
    const legacy = {
      ...makeEnvelope(state, { contentVersion: '1.2.0' }),
      schemaVersion: 2,
      state: legacyState,
    } as unknown as RawSaveEnvelope;
    const original = JSON.parse(JSON.stringify(legacy));

    expect(() => migrateV2ToV3(legacy)).toThrow(/requires an active content registry/);
    const migrated = defaultMigrationRegistry.migrate(legacy, { content });
    expect(migrated.schemaVersion).toBe(3);
    expect(migrated.contentVersion).toBe('1.2.0');
    const migratedState = migrated.state as GameState;
    expect(migratedState.money).toBe(123);
    expect(migratedState.rng).toEqual({ s: 987654 });
    expect(migratedState.channels[channelId('street')]).toEqual({
      unlocked: true,
      salesCompleted: 4,
    });
    expect(migratedState.channels[channelId('internet')]).toEqual({
      unlocked: false,
      salesCompleted: 0,
    });
    expect(migratedState.channels[channelId('home')]).toEqual({
      unlocked: false,
      salesCompleted: 0,
    });
    expect(migratedState.channels[channelId('car')]).toEqual({
      unlocked: false,
      salesCompleted: 0,
    });
    expect(validateGameState(migratedState, content)).toEqual([]);
    expect(legacy).toEqual(original);
  });

  it('preserves unknown runtime entries so post-migration validation rejects them', () => {
    const content = createTestRegistry();
    const state = createTestState('unknown-after-migration', content);
    const legacyState = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    delete (legacyState.districts as Record<string, unknown>).uptown;
    (legacyState.districts as Record<string, unknown>).ghost = { visited: false };
    const legacy = {
      ...makeEnvelope(state),
      schemaVersion: 1,
      state: legacyState,
    } as unknown as RawSaveEnvelope;
    const migrated = defaultMigrationRegistry.migrate(legacy, { content });
    expect(
      (migrated.state as { districts: Record<string, unknown> }).districts.ghost,
    ).toEqual({
      visited: false,
    });
    expect(validateGameState(migrated.state as GameState, content).join('\n')).toMatch(
      /unknown district 'ghost'/,
    );

    const unknownChannelState = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    (unknownChannelState.channels as Record<string, unknown>).ghost = {
      unlocked: true,
      salesCompleted: 0,
    };
    const unknownChannel = {
      ...makeEnvelope(state),
      schemaVersion: 2,
      state: unknownChannelState,
    } as unknown as RawSaveEnvelope;
    const migratedUnknown = defaultMigrationRegistry.migrate(unknownChannel, { content });
    expect(
      (migratedUnknown.state as { channels: Record<string, unknown> }).channels.ghost,
    ).toEqual({ unlocked: true, salesCompleted: 0 });
    expect(validateGameState(migratedUnknown.state as GameState, content).join('\n')).toMatch(
      /unknown channel 'ghost'/,
    );
  });

  it('rejects missing migrations for older versions', () => {
    const state = createTestState('missing-migration', createTestRegistry());
    const old = { ...makeEnvelope(state, { schemaVersion: 0 }) } as unknown as RawSaveEnvelope;
    const registry = new MigrationRegistry();
    expect(() => registry.migrate(old, { content: createTestRegistry() })).toThrow(SaveError);
    try {
      registry.migrate(old, { content: createTestRegistry() });
    } catch (error) {
      expect((error as SaveError).code).toBe('migration-missing');
    }
  });
});
