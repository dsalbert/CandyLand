import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  ContentRegistry,
  MigrationRegistry,
  SaveError,
  channelId,
  createDefaultMigrationRegistry,
  defaultMigrationRegistry,
  districtId,
  itemId,
  migrateV1ToV2,
  migrateV2ToV3,
  migrateV3ToV4,
  migrateV4ToV5,
  migrateV5ToV6,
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
  cloneDataset,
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
    expect(CURRENT_SCHEMA_VERSION).toBe(6);
    expect(CONTENT_VERSION).toBe('1.7.0');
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
    registry.register(3, migrateV3ToV4);
    registry.register(4, migrateV4ToV5);
    registry.register(5, migrateV5ToV6);
    expect(registry.has(0)).toBe(true);
    expect(registry.has(1)).toBe(true);
    expect(registry.has(2)).toBe(true);
    expect(registry.has(3)).toBe(true);
    const migrated = registry.migrate(v0, { content }) as unknown as typeof current;
    expect(migrated.schemaVersion).toBe(6);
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
    expect(migrated.schemaVersion).toBe(6);
    expect(migrated.contentVersion).toBe('1.0.0');
    const migratedState = migrated.state as GameState;
    expect(Object.prototype.hasOwnProperty.call(migratedState, 'jail')).toBe(false);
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
    expect(migrated.schemaVersion).toBe(6);
    expect(migrated.contentVersion).toBe('1.2.0');
    const migratedState = migrated.state as GameState;
    expect(Object.prototype.hasOwnProperty.call(migratedState, 'jail')).toBe(false);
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

  it('migrates a schema v3 playing/policeEncounter save to v4 preserving state and metadata', () => {
    const content = createTestRegistry();
    expect(() => migrateV3ToV4({ ...makeEnvelope(createTestState('v3-missing', content)), schemaVersion: 3 })).toThrow(
      /requires an active content registry/,
    );

    const playing = createTestState('v3-playing', content);
    playing.money = 77;
    playing.heat = 12;
    playing.rng = { s: 424242 };
    playing.player.level = 2;
    playing.player.xp = 10;
    playing.stats.salesCompleted = 3;
    const playingEnvelope = {
      ...makeEnvelope(playing, {
        schemaVersion: 3,
        contentVersion: '1.3.0',
        saveId: 'save-v3-playing',
        slotId: 'slot-2',
        savedAt: '2026-07-01T10:00:00.000Z',
        playtimeMs: 4321,
      }),
    } as unknown as RawSaveEnvelope;
    const playingOriginal = JSON.parse(JSON.stringify(playingEnvelope));
    const migratedPlaying = defaultMigrationRegistry.migrate(playingEnvelope, { content });
    expect(migratedPlaying.schemaVersion).toBe(6);
    expect(migratedPlaying.contentVersion).toBe('1.3.0');
    expect(migratedPlaying.saveId).toBe('save-v3-playing');
    expect(migratedPlaying.slotId).toBe('slot-2');
    expect(migratedPlaying.savedAt).toBe('2026-07-01T10:00:00.000Z');
    expect(migratedPlaying.playtimeMs).toBe(4321);
    expect(migratedPlaying.state).toEqual(playing);
    expect(
      Object.prototype.hasOwnProperty.call(migratedPlaying.state as object, 'jail'),
    ).toBe(false);
    expect(validateGameState(migratedPlaying.state as GameState, content)).toEqual([]);
    expect(playingEnvelope).toEqual(playingOriginal);

    const encounter = createTestState('v3-encounter', content);
    encounter.status = 'policeEncounter';
    encounter.heat = 100;
    encounter.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    const encounterEnvelope = {
      ...makeEnvelope(encounter, { schemaVersion: 3, contentVersion: '1.3.0' }),
    } as unknown as RawSaveEnvelope;
    const migratedEncounter = defaultMigrationRegistry.migrate(encounterEnvelope, { content });
    expect(migratedEncounter.schemaVersion).toBe(6);
    expect(migratedEncounter.state).toEqual(encounter);
    expect(
      Object.prototype.hasOwnProperty.call(migratedEncounter.state as object, 'jail'),
    ).toBe(false);
    expect(validateGameState(migratedEncounter.state as GameState, content)).toEqual([]);
  });

  it('migrates a legacy schema v3 arrested save to jailed with deterministic booking', () => {
    const content = createTestRegistry();
    const state = createTestState('v3-arrested', content);
    state.status = 'arrested' as never;
    state.clock = { day: 2, minutes: 600 };
    state.money = 100;
    state.heat = 100;
    state.inventory = {
      [itemId('sour-strawberry')]: 10,
      [itemId('salted-caramel')]: 3,
    };
    state.rng = { s: 123456 };
    const legacy = {
      ...makeEnvelope(state, {
        schemaVersion: 3,
        contentVersion: '1.3.0',
        saveId: 'save-v3-arrested',
        slotId: 'slot-3',
        savedAt: '2026-07-02T10:00:00.000Z',
        playtimeMs: 9999,
      }),
    } as unknown as RawSaveEnvelope;
    const original = JSON.parse(JSON.stringify(legacy));
    const migrated = defaultMigrationRegistry.migrate(legacy, { content });
    expect(migrated.schemaVersion).toBe(6);
    expect(migrated.contentVersion).toBe('1.3.0');
    expect(migrated.saveId).toBe('save-v3-arrested');
    expect(migrated.slotId).toBe('slot-3');
    expect(migrated.savedAt).toBe('2026-07-02T10:00:00.000Z');
    expect(migrated.playtimeMs).toBe(9999);
    const migratedState = migrated.state as GameState;
    expect(migratedState.status).toBe('jailed');
    expect(migratedState.jail).toEqual({ releaseDay: 3, bailAmount: 100, trialUsed: false });
    expect(migratedState.clock).toEqual({ day: 2, minutes: 600 });
    expect(migratedState.money).toBe(75);
    expect(migratedState.heat).toBe(25);
    expect(migratedState.inventory).toEqual({
      [itemId('sour-strawberry')]: 5,
      [itemId('salted-caramel')]: 2,
    });
    expect(migratedState.rng).toEqual({ s: 123456 });
    expect(validateGameState(migratedState, content)).toEqual([]);
    expect(legacy).toEqual(original);
  });

  it('applies configured zero jail percentages and heat reset when migrating arrested saves', () => {
    const dataset = cloneDataset();
    dataset.balance.jail.confiscateMoneyPercent = 0;
    dataset.balance.jail.confiscateCandyPercent = 0;
    dataset.balance.jail.heatAfterBooking = 0;
    const content = new ContentRegistry(dataset);
    const state = createTestState('v3-arrested-zero', content);
    state.status = 'arrested' as never;
    state.money = 30;
    state.heat = 100;
    state.inventory = { [itemId('sour-strawberry')]: 1 };
    const legacy = {
      ...makeEnvelope(state, { schemaVersion: 3, contentVersion: '1.3.0' }),
    } as unknown as RawSaveEnvelope;
    const migrated = defaultMigrationRegistry.migrate(legacy, { content });
    const migratedState = migrated.state as GameState;
    expect(migratedState.status).toBe('jailed');
    expect(migratedState.jail).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: false });
    expect(migratedState.money).toBe(30);
    expect(migratedState.inventory).toEqual({ [itemId('sour-strawberry')]: 1 });
    expect(migratedState.heat).toBe(0);
    expect(validateGameState(migratedState, content)).toEqual([]);
  });

  it('preserves unknown v3 runtime entries and malformed arrested fields for validation', () => {
    const content = createTestRegistry();
    const unknownState = createTestState('v3-unknown', content);
    (unknownState.channels as Record<string, unknown>).ghost = {
      unlocked: true,
      salesCompleted: 0,
    };
    const unknownEnvelope = {
      ...makeEnvelope(unknownState, { schemaVersion: 3, contentVersion: '1.3.0' }),
    } as unknown as RawSaveEnvelope;
    const migratedUnknown = defaultMigrationRegistry.migrate(unknownEnvelope, { content });
    expect(
      (migratedUnknown.state as { channels: Record<string, unknown> }).channels.ghost,
    ).toEqual({ unlocked: true, salesCompleted: 0 });
    expect(validateGameState(migratedUnknown.state as GameState, content).join('\n')).toMatch(
      /unknown channel 'ghost'/,
    );

    const malformed = createTestState('v3-malformed', content) as unknown as Record<
      string,
      unknown
    >;
    malformed.status = 'arrested';
    malformed.clock = { day: 0, minutes: 0 };
    malformed.money = 'not-money';
    malformed.heat = 'hot';
    malformed.inventory = 'not-inventory';
    const malformedEnvelope = {
      ...makeEnvelope(createTestState('v3-malformed', content), {
        schemaVersion: 3,
        contentVersion: '1.3.0',
      }),
      state: malformed,
    } as unknown as RawSaveEnvelope;
    const migratedMalformed = defaultMigrationRegistry.migrate(malformedEnvelope, { content });
    expect(migratedMalformed.schemaVersion).toBe(6);
    const malformedState = migratedMalformed.state as Record<string, unknown>;
    expect(malformedState.status).toBe('jailed');
    expect(malformedState.clock).toEqual({ day: 0, minutes: 0 });
    expect(malformedState.money).toBe('not-money');
    expect(malformedState.heat).toBe('hot');
    expect(malformedState.inventory).toBe('not-inventory');
    const issues = validateGameState(migratedMalformed.state as GameState, content).join('\n');
    expect(issues).toMatch(/clock\.day/);
    expect(issues).toMatch(/jail must be set while status is jailed/);
    expect(issues).toMatch(/money/);
    expect(issues).toMatch(/heat/);
    expect(issues).toMatch(/inventory/);
  });

  it('migrates schema v5 jailed and playing saves to v6 with trialUsed backfill', () => {
    const content = createTestRegistry();
    const jailed = createTestState('v5-jailed', content);
    jailed.status = 'jailed';
    jailed.clock = { day: 1, minutes: 480 };
    jailed.money = 77;
    jailed.heat = 25;
    jailed.rng = { s: 123456 };
    delete (jailed as unknown as Record<string, unknown>).trial;
    (jailed as unknown as Record<string, unknown>).jail = {
      releaseDay: 2,
      bailAmount: 100,
    };
    const jailedEnvelope = {
      ...makeEnvelope(jailed, {
        schemaVersion: 5,
        contentVersion: '1.6.0',
        saveId: 'save-v5-jailed',
        slotId: 'slot-3',
        savedAt: '2026-10-01T08:30:00.000Z',
        playtimeMs: 12345,
      }),
    } as unknown as RawSaveEnvelope;
    const jailedOriginal = JSON.parse(JSON.stringify(jailedEnvelope));
    expect(validateGameState(jailedEnvelope.state as GameState, content).join('\n')).toMatch(
      /trialUsed/,
    );

    const direct = migrateV5ToV6(jailedEnvelope);
    expect(direct.schemaVersion).toBe(6);
    expect((direct.state as GameState).jail).toEqual({
      releaseDay: 2,
      bailAmount: 100,
      trialUsed: false,
    });

    const migratedJailed = defaultMigrationRegistry.migrate(jailedEnvelope, { content });
    expect(migratedJailed.schemaVersion).toBe(6);
    expect(migratedJailed.contentVersion).toBe('1.6.0');
    expect(migratedJailed.saveId).toBe('save-v5-jailed');
    expect(migratedJailed.slotId).toBe('slot-3');
    expect(migratedJailed.savedAt).toBe('2026-10-01T08:30:00.000Z');
    expect(migratedJailed.playtimeMs).toBe(12345);
    const migratedJailedState = migratedJailed.state as GameState;
    expect(migratedJailedState.status).toBe('jailed');
    expect(migratedJailedState.jail).toEqual({
      releaseDay: 2,
      bailAmount: 100,
      trialUsed: false,
    });
    expect(Object.prototype.hasOwnProperty.call(migratedJailedState, 'trial')).toBe(false);
    expect(migratedJailedState.money).toBe(77);
    expect(migratedJailedState.heat).toBe(25);
    expect(migratedJailedState.rng).toEqual({ s: 123456 });
    expect(validateGameState(migratedJailedState, content)).toEqual([]);
    expect(jailedEnvelope).toEqual(jailedOriginal);

    const playing = createTestState('v5-playing', content);
    playing.money = 42;
    playing.rng = { s: 424242 };
    (playing as unknown as Record<string, unknown>).customPreserved = { keep: true };
    const playingEnvelope = {
      ...makeEnvelope(playing, {
        schemaVersion: 5,
        contentVersion: '1.6.0',
        saveId: 'save-v5-playing',
        slotId: 'slot-1',
        savedAt: '2026-10-02T09:00:00.000Z',
        playtimeMs: 456,
      }),
    } as unknown as RawSaveEnvelope;
    const playingOriginal = JSON.parse(JSON.stringify(playingEnvelope));
    const migratedPlaying = defaultMigrationRegistry.migrate(playingEnvelope, { content });
    expect(migratedPlaying.schemaVersion).toBe(6);
    expect(migratedPlaying.saveId).toBe('save-v5-playing');
    expect(migratedPlaying.playtimeMs).toBe(456);
    const migratedPlayingState = migratedPlaying.state as GameState;
    expect(Object.prototype.hasOwnProperty.call(migratedPlayingState, 'jail')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(migratedPlayingState, 'trial')).toBe(false);
    expect(migratedPlayingState.money).toBe(42);
    expect(migratedPlayingState.rng).toEqual({ s: 424242 });
    expect((migratedPlayingState as unknown as Record<string, unknown>).customPreserved).toEqual({
      keep: true,
    });
    expect(validateGameState(migratedPlayingState, content)).toEqual([]);
    expect(playingEnvelope).toEqual(playingOriginal);
  });

  it('preserves malformed and existing trialUsed fields in schema 5 -> 6 migration for validation', () => {
    const content = createTestRegistry();
    const used = createTestState('v5-trial-used', content);
    used.status = 'jailed';
    used.jail = { releaseDay: 2, bailAmount: 100, trialUsed: true };
    const usedEnvelope = {
      ...makeEnvelope(used, { schemaVersion: 5 }),
    } as unknown as RawSaveEnvelope;
    const migratedUsed = migrateV5ToV6(usedEnvelope);
    expect((migratedUsed.state as GameState).jail?.trialUsed).toBe(true);

    const malformed = { ...used } as unknown as Record<string, unknown>;
    malformed.jail = { releaseDay: 2, bailAmount: 100 };
    const malformedEnvelope = {
      ...makeEnvelope(used, { schemaVersion: 5 }),
      state: malformed,
    } as unknown as RawSaveEnvelope;
    const migratedMalformed = migrateV5ToV6(malformedEnvelope);
    expect((migratedMalformed.state as GameState).jail).toEqual({
      releaseDay: 2,
      bailAmount: 100,
      trialUsed: false,
    });

    const nonObject = { ...used } as unknown as Record<string, unknown>;
    nonObject.jail = 'bad';
    const nonObjectEnvelope = {
      ...makeEnvelope(used, { schemaVersion: 5 }),
      state: nonObject,
    } as unknown as RawSaveEnvelope;
    const migratedNonObject = migrateV5ToV6(nonObjectEnvelope);
    expect((migratedNonObject.state as unknown as Record<string, unknown>).jail).toBe('bad');
    expect(
      validateGameState(migratedNonObject.state as GameState, content).join('\n'),
    ).toMatch(/jail must be an object/);

    const malformedFlag = { ...used } as unknown as Record<string, unknown>;
    malformedFlag.jail = { releaseDay: 2, bailAmount: 100, trialUsed: 'bad' };
    const malformedFlagEnvelope = {
      ...makeEnvelope(used, { schemaVersion: 5 }),
      state: malformedFlag,
    } as unknown as RawSaveEnvelope;
    const migratedFlag = migrateV5ToV6(malformedFlagEnvelope);
    expect(
      (migratedFlag.state as unknown as Record<string, unknown>).jail,
    ).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: 'bad' });
    expect(
      validateGameState(migratedFlag.state as GameState, content).join('\n'),
    ).toMatch(/jail\.trialUsed must be a boolean/);

    const strayTrial = createTestState('v5-stray-trial', content);
    (strayTrial as unknown as Record<string, unknown>).trial = {
      round: 1,
      persuasion: 0,
      usedApproachIds: [],
      releaseDay: 2,
      bailAmount: 100,
    };
    const strayEnvelope = {
      ...makeEnvelope(strayTrial, { schemaVersion: 5 }),
    } as unknown as RawSaveEnvelope;
    const migratedStray = migrateV5ToV6(strayEnvelope);
    expect(
      (migratedStray.state as unknown as Record<string, unknown>).trial,
    ).toEqual((strayTrial as unknown as Record<string, unknown>).trial);
    expect(
      validateGameState(migratedStray.state as GameState, content).join('\n'),
    ).toMatch(/trial must be absent unless status is court/);
  });
});
