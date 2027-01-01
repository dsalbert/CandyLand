import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  MigrationRegistry,
  SaveError,
  SaveManager,
  SaveStorageError,
  channelId,
  itemId,
  migrateV1ToV2,
  migrateV2ToV3,
  migrateV3ToV4,
  migrateV4ToV5,
  migrateV5ToV6,
  npcId,
  parseEnvelope,
  serializeEnvelope,
  type ContentRegistry,
  type GameState,
} from '@core/index';
import { InMemorySaveStorage } from '@platform/index';
import {
  FakeClock,
  SequenceIdGenerator,
  createTestRegistry,
  createTestState,
  makeEnvelope,
  mutateState,
} from '../helpers/fixtures';

interface Harness {
  content: ContentRegistry;
  storage: InMemorySaveStorage;
  clock: FakeClock;
  ids: SequenceIdGenerator;
  manager: SaveManager;
}

function createHarness(options: {
  content?: ContentRegistry;
  storage?: InMemorySaveStorage;
  migrationRegistry?: MigrationRegistry;
} = {}): Harness {
  const content = options.content ?? createTestRegistry();
  const storage = options.storage ?? new InMemorySaveStorage();
  const clock = new FakeClock();
  const ids = new SequenceIdGenerator();
  const manager = new SaveManager({
    storage,
    clock,
    idGenerator: ids,
    content,
    ...(options.migrationRegistry ? { migrationRegistry: options.migrationRegistry } : {}),
  });
  return { content, storage, clock, ids, manager };
}

describe('SaveManager slot basics', () => {
  it('lists exactly four fixed slots when empty', async () => {
    const { manager } = createHarness();
    const slots = await manager.listSlots();
    expect(slots).toHaveLength(4);
    expect(slots.map((slot) => slot.slotId)).toEqual(['slot-1', 'slot-2', 'slot-3', 'autosave']);
    expect(slots.map((slot) => slot.kind)).toEqual(['manual', 'manual', 'manual', 'autosave']);
    for (const slot of slots) {
      expect(slot.exists).toBe(false);
      expect(slot.corrupt).toBe(false);
    }
  });

  it('saves, lists metadata, and overwrites with a new saveId', async () => {
    const { manager, storage, clock } = createHarness();
    const content = createTestRegistry();
    const state = createTestState('slot-save', content);
    const first = await manager.save('slot-1', state, { playtimeMs: 1234 });
    expect(first.saveId).toBe('save-1');
    expect(first.slotId).toBe('slot-1');
    expect(first.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(first.contentVersion).toBe(content.version);
    expect(first.playtimeMs).toBe(1234);
    expect(first.state).toEqual(state);

    let slots = await manager.listSlots();
    expect(slots[0]).toMatchObject({
      slotId: 'slot-1',
      kind: 'manual',
      exists: true,
      corrupt: false,
      saveId: 'save-1',
      playtimeMs: 1234,
      summary: { day: 1, money: 30, heat: 0, districtName: 'Downtown' },
    });
    expect(slots[1]!.exists).toBe(false);
    expect(slots[3]!.exists).toBe(false);

    const progressed = mutateState(state, (draft) => {
      draft.money = 77;
      draft.heat = 12;
      draft.clock = { day: 3, minutes: 120 };
    });
    clock.set('2026-02-02T03:04:05.000Z');
    const second = await manager.save('slot-1', progressed, { playtimeMs: 4000 });
    expect(second.saveId).not.toBe(first.saveId);
    expect(second.saveId).toBe('save-2');
    expect(second.savedAt).toBe('2026-02-02T03:04:05.000Z');
    expect(second.state).toEqual(progressed);

    slots = await manager.listSlots();
    expect(slots[0]).toMatchObject({
      saveId: 'save-2',
      savedAt: '2026-02-02T03:04:05.000Z',
      playtimeMs: 4000,
      summary: { day: 3, money: 77, heat: 12, districtName: 'Downtown' },
    });
    const loaded = await manager.load('slot-1');
    expect(loaded.state).toEqual(progressed);
    expect(loaded.envelope.saveId).toBe('save-2');
    expect(storage.getRaw('slot-1')).toBeDefined();
  });

  it('deletes one slot without touching others', async () => {
    const { manager, clock } = createHarness();
    const content = createTestRegistry();
    const state = createTestState('delete', content);
    await manager.save('slot-1', state);
    clock.set('2026-01-02T00:00:00.000Z');
    await manager.save('slot-2', state);
    const slot2Before = await manager.load('slot-2');

    await manager.deleteSlot('slot-1');
    const slots = await manager.listSlots();
    expect(slots[0]!.exists).toBe(false);
    expect(slots[1]).toMatchObject({ exists: true, saveId: slot2Before.envelope.saveId });
    expect(await manager.load('slot-2')).toEqual(slot2Before);
    await expect(manager.load('slot-1')).rejects.toMatchObject({ code: 'empty-slot' });
  });

  it('rejects manual save into autosave and invalid slots', async () => {
    const { manager } = createHarness();
    const state = createTestState('bad-slot', createTestRegistry());
    await expect(manager.save('autosave', state)).rejects.toMatchObject({ code: 'invalid-slot' });
    await expect(manager.save('slot-9' as never, state)).rejects.toMatchObject({
      code: 'invalid-slot',
    });
  });
});

describe('SaveManager continue selection', () => {
  it('chooses the latest valid save and ignores a newer corrupt slot', async () => {
    const { manager, storage, clock } = createHarness();
    const content = createTestRegistry();
    const state = createTestState('continue', content);
    clock.set('2026-01-01T10:00:00.000Z');
    await manager.save('slot-1', state);
    clock.set('2026-01-01T11:00:00.000Z');
    await manager.save('slot-2', state);
    storage.setRaw('slot-3', '{"newest": true, BROKEN');

    const slots = await manager.listSlots();
    const corrupt = slots.find((slot) => slot.slotId === 'slot-3');
    expect(corrupt).toMatchObject({ exists: true, corrupt: true });
    expect(corrupt?.error).toMatch(/JSON/i);
    expect(slots.find((slot) => slot.slotId === 'slot-1')).toMatchObject({
      exists: true,
      corrupt: false,
    });
    expect(slots.find((slot) => slot.slotId === 'slot-2')).toMatchObject({
      exists: true,
      corrupt: false,
    });

    const chosen = await manager.continue();
    expect(chosen?.slotId).toBe('slot-2');
    expect(chosen?.envelope.savedAt).toBe('2026-01-01T11:00:00.000Z');
  });

  it('breaks equal savedAt ties by slot priority slot-1 > slot-2 > slot-3 > autosave', async () => {
    const { manager, clock } = createHarness();
    const content = createTestRegistry();
    const state = createTestState('ties', content);

    clock.set('2026-03-01T00:00:00.000Z');
    await manager.save('slot-2', state);
    await manager.autosave(state);
    const slot2VsAutosave = await manager.continue();
    expect(slot2VsAutosave?.slotId).toBe('slot-2');

    await manager.save('slot-1', state);
    const slot1Wins = await manager.continue();
    expect(slot1Wins?.slotId).toBe('slot-1');

    await manager.deleteSlot('slot-1');
    await manager.save('slot-3', state);
    const slot2VsSlot3 = await manager.continue();
    expect(slot2VsSlot3?.slotId).toBe('slot-2');

    await manager.deleteSlot('slot-2');
    const slot3VsAutosave = await manager.continue();
    expect(slot3VsAutosave?.slotId).toBe('slot-3');
  });

  it('returns null when all slots are empty or corrupt', async () => {
    const { manager, storage } = createHarness();
    expect(await manager.continue()).toBeNull();
    storage.setRaw('slot-1', '{broken');
    storage.setRaw('slot-2', 'null');
    storage.setRaw('autosave', '"not an envelope"');
    expect(await manager.continue()).toBeNull();
  });
});

describe('SaveManager corruption, quota, unavailable, and status errors', () => {
  it('isolates corrupt slots and surfaces corrupt reads', async () => {
    const { manager, storage } = createHarness();
    const state = createTestState('corrupt', createTestRegistry());
    await manager.save('slot-1', state);
    storage.setRaw('slot-2', '{bad json');

    const slots = await manager.listSlots();
    expect(slots).toHaveLength(4);
    expect(slots[0]!.corrupt).toBe(false);
    expect(slots[1]).toMatchObject({ exists: true, corrupt: true });
    expect(slots[1]!.error).toBeTruthy();

    await expect(storage.read('slot-2')).rejects.toBeInstanceOf(SaveStorageError);
    await expect(storage.read('slot-2')).rejects.toMatchObject({ code: 'corrupt' });
    await expect(manager.load('slot-2')).rejects.toMatchObject({ code: 'corrupt' });
  });

  it('reports current-schema envelopes missing required fields as corrupt', async () => {
    const { manager, storage } = createHarness();
    const raw = JSON.stringify({
      format: 'candyland-save',
      schemaVersion: CURRENT_SCHEMA_VERSION,
    });
    storage.setRaw('slot-1', raw);

    const slots = await manager.listSlots();
    expect(slots[0]).toMatchObject({
      slotId: 'slot-1',
      kind: 'manual',
      exists: true,
      corrupt: true,
    });
    expect(slots[0]!.error).toMatch(/Corrupt save data/);
    expect(slots[0]!.error).toMatch(/contentVersion|saveId|slotId/);

    await expect(storage.read('slot-1')).rejects.toBeInstanceOf(SaveStorageError);
    await expect(storage.read('slot-1')).rejects.toMatchObject({ code: 'corrupt' });
    await expect(manager.load('slot-1')).rejects.toMatchObject({ code: 'corrupt' });
    expect(storage.getRaw('slot-1')).toBe(raw);
  });

  it('preserves the existing slot on quota write failures', async () => {
    const { manager, storage, clock } = createHarness();
    const content = createTestRegistry();
    const original = createTestState('quota-original', content);
    await manager.save('slot-1', original);
    const rawBefore = storage.getRaw('slot-1');

    clock.set('2026-04-01T00:00:00.000Z');
    const replacement = mutateState(original, (draft) => {
      draft.money = 999;
    });
    storage.setWriteError('quota');
    await expect(manager.save('slot-1', replacement)).rejects.toMatchObject({ code: 'quota' });
    expect(storage.getRaw('slot-1')).toBe(rawBefore);
    const loaded = await manager.load('slot-1');
    expect(loaded.state).toEqual(original);
    expect(loaded.envelope.saveId).toBe('save-1');
  });

  it('preserves the existing slot on typed io write failures', async () => {
    const { manager, storage, clock } = createHarness();
    const content = createTestRegistry();
    const original = createTestState('io-original', content);
    await manager.save('slot-1', original);
    const rawBefore = storage.getRaw('slot-1');

    clock.set('2026-04-02T00:00:00.000Z');
    const replacement = mutateState(original, (draft) => {
      draft.money = 888;
    });
    storage.setWriteError('io');
    try {
      await manager.save('slot-1', replacement);
      expect.unreachable('write should fail');
    } catch (error) {
      expect(error).toBeInstanceOf(SaveStorageError);
      expect((error as SaveStorageError).code).toBe('io');
    }
    expect(storage.getRaw('slot-1')).toBe(rawBefore);
    const loaded = await manager.load('slot-1');
    expect(loaded.state).toEqual(original);
    expect(loaded.envelope.saveId).toBe('save-1');
  });

  it('surfaces typed unavailable for slot operations but allows active-session export', async () => {
    const { manager, storage, content } = createHarness();
    const state = createTestState('unavailable', content);
    await manager.save('slot-1', state);
    const rawBefore = storage.getRawSnapshot();
    storage.setUnavailable(true);

    await expect(manager.listSlots()).rejects.toMatchObject({ code: 'unavailable' });
    await expect(manager.save('slot-1', state)).rejects.toMatchObject({ code: 'unavailable' });
    await expect(manager.load('slot-1')).rejects.toMatchObject({ code: 'unavailable' });
    await expect(manager.deleteSlot('slot-1')).rejects.toMatchObject({ code: 'unavailable' });
    await expect(manager.exportSlot('slot-1')).rejects.toMatchObject({ code: 'unavailable' });
    await expect(
      manager.importSave(manager.exportActiveSession(state), 'slot-2'),
    ).rejects.toMatchObject({ code: 'unavailable' });
    await expect(manager.continue()).rejects.toMatchObject({ code: 'unavailable' });
    expect(storage.getRawSnapshot()).toEqual(rawBefore);

    const exported = manager.exportActiveSession(state, { playtimeMs: 250 });
    const parsed = parseEnvelope(exported);
    expect(parsed.format).toBe('candyland-save');
    expect(parsed.slotId).toBe('slot-1');
    expect(parsed.playtimeMs).toBe(250);
    expect(parsed.state).toEqual(state);
  });

  it('blocks manual and auto saves during policeEncounter and jailed', async () => {
    const { manager, storage } = createHarness();
    const content = createTestRegistry();
    const playing = createTestState('save-block', content);
    await manager.save('slot-1', playing);
    const rawBefore = storage.getRawSnapshot();

    const encounter = mutateState(playing, (draft) => {
      draft.status = 'policeEncounter';
      draft.heat = 100;
      draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    });
    const jailed = mutateState(playing, (draft) => {
      draft.status = 'jailed';
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
    });
    for (const blocked of [encounter, jailed]) {
      await expect(manager.save('slot-1', blocked)).rejects.toMatchObject({
        code: 'not-saveable',
      });
      await expect(manager.save('slot-2', blocked)).rejects.toMatchObject({
        code: 'not-saveable',
      });
      await expect(manager.autosave(blocked)).rejects.toMatchObject({
        code: 'not-saveable',
      });
    }
    expect(storage.getRawSnapshot()).toEqual(rawBefore);
  });

  it('migrates older versions lacking newly required metadata on load without modifying stored data', async () => {
    const content = createTestRegistry();
    const state = createTestState('load-migration', content);
    const stateWithoutFlags = JSON.parse(JSON.stringify(state)) as GameState;
    delete (stateWithoutFlags as unknown as Record<string, unknown>).flags;
    const v0 = {
      ...makeEnvelope(state),
      schemaVersion: 0,
      state: stateWithoutFlags,
    } as unknown as Record<string, unknown>;
    delete v0.contentVersion;
    const raw = JSON.stringify(v0);
    expect(raw).not.toContain('contentVersion');
    const storage = new InMemorySaveStorage({ initialRaw: { 'slot-1': raw } });
    const migrations = new MigrationRegistry();
    migrations.register(0, (envelope) => ({
      ...envelope,
      schemaVersion: 1,
      contentVersion: content.version,
      state: {
        ...(envelope.state as Record<string, unknown>),
        flags: { firstSaleCompleted: false, metSupplier: false },
      },
    }));
    migrations.register(1, migrateV1ToV2);
    migrations.register(2, migrateV2ToV3);
    migrations.register(3, migrateV3ToV4);
    migrations.register(4, migrateV4ToV5);
    migrations.register(5, migrateV5ToV6);
    const { manager } = createHarness({ content, storage, migrationRegistry: migrations });
    const listed = await manager.listSlots();
    expect(listed[0]).toMatchObject({
      slotId: 'slot-1',
      exists: true,
      corrupt: false,
      schemaVersion: 0,
    });
    const loaded = await manager.load('slot-1');
    expect(loaded.migratedFromVersion).toBe(0);
    expect(loaded.envelope.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(loaded.envelope.contentVersion).toBe(content.version);
    expect(loaded.state).toEqual(state);
    expect(storage.getRaw('slot-1')).toBe(raw);
  });

  it('loads a real schema v1 save with content-aware backfill and leaves storage untouched', async () => {
    const content = createTestRegistry();
    const fixture = readFileSync(
      resolve(process.cwd(), 'tests/fixtures/saves/v1-downtown.json'),
      'utf8',
    );
    const storage = new InMemorySaveStorage({ initialRaw: { 'slot-1': fixture } });
    const { manager } = createHarness({ content, storage });
    const listed = await manager.listSlots();
    expect(listed[0]).toMatchObject({
      slotId: 'slot-1',
      exists: true,
      corrupt: false,
      schemaVersion: 1,
    });
    const loaded = await manager.load('slot-1');
    expect(loaded.migratedFromVersion).toBe(1);
    expect(loaded.envelope.schemaVersion).toBe(6);
    expect(loaded.envelope.saveId).toBe('save-legacy-v1');
    expect(loaded.envelope.contentVersion).toBe('1.0.0');
    expect(loaded.state.districts).toEqual({
      downtown: { visited: true },
      uptown: { visited: false },
    });
    expect(loaded.state.npcs[npcId('mara')]).toEqual({
      relationship: 4,
      interactions: 9,
    });
    expect(loaded.state.npcs[npcId('jules')]).toEqual({
      relationship: 0,
      interactions: 0,
    });
    expect(loaded.state.channels[channelId('street')]).toEqual({
      unlocked: true,
      salesCompleted: 3,
    });
    expect(loaded.state.money).toBe(42);
    expect(loaded.state.heat).toBe(7);
    expect(loaded.state.reputation).toBe(3);
    expect(loaded.state.clock).toEqual({ day: 2, minutes: 600 });
    expect(loaded.state.player).toMatchObject({
      districtId: 'downtown',
      x: 112,
      y: 96,
      facing: 'left',
    });
    expect(loaded.state.rng).toEqual({ s: 1266525823 });
    expect(loaded.state.flags).toEqual({
      firstSaleCompleted: true,
      metSupplier: true,
    });
    expect(loaded.state.stats.salesCompleted).toBe(3);
    expect(storage.getRaw('slot-1')).toBe(fixture);
  });

  it('passes the active content registry through migration context', async () => {
    const content = createTestRegistry();
    const state = createTestState('context-migration', content);
    const v1 = {
      ...makeEnvelope(state, { schemaVersion: 1 }),
    };
    const storage = new InMemorySaveStorage({
      initialRaw: { 'slot-1': JSON.stringify(v1) },
    });
    const seen: Array<string | undefined> = [];
    const migrations = new MigrationRegistry();
    migrations.register(1, (envelope, context) => {
      seen.push(context?.content.version);
      return { ...envelope, schemaVersion: 2 };
    });
    migrations.register(2, migrateV2ToV3);
    migrations.register(3, migrateV3ToV4);
    migrations.register(4, migrateV4ToV5);
    migrations.register(5, migrateV5ToV6);
    const { manager } = createHarness({ content, storage, migrationRegistry: migrations });
    const loaded = await manager.load('slot-1');
    expect(seen).toEqual([content.version]);
    expect(loaded.envelope.schemaVersion).toBe(6);
  });

  it('rejects current-schema saves missing runtime entries or containing unknown districts', async () => {
    const content = createTestRegistry();
    const base = createTestState('missing-runtime', content);
    const missing = mutateState(base, (draft) => {
      delete (draft.districts as Record<string, unknown>).uptown;
    });
    const unknown = mutateState(base, (draft) => {
      (draft.districts as Record<string, unknown>).ghost = { visited: false };
    });
    const storage = new InMemorySaveStorage({
      initialRaw: {
        'slot-1': serializeEnvelope(makeEnvelope(missing)),
        'slot-2': serializeEnvelope(makeEnvelope(unknown)),
      },
    });
    const { manager } = createHarness({ content, storage });
    await expect(manager.load('slot-1')).rejects.toMatchObject({
      code: 'invalid-state',
    });
    await expect(manager.load('slot-1')).rejects.toThrow(/Missing runtime state.*uptown/);
    await expect(manager.load('slot-2')).rejects.toThrow(/unknown district 'ghost'/);
  });

  it('loads legacy v3 arrested saves as jailed without rewriting storage and rejects invalid jail states', async () => {
    const content = createTestRegistry();
    const legacyState = mutateState(createTestState('v3-load-arrested', content), (draft) => {
      (draft as unknown as Record<string, unknown>).status = 'arrested';
      draft.money = 100;
      draft.heat = 100;
      draft.inventory = { [itemId('sour-strawberry')]: 10 };
      draft.rng = { s: 777777 };
    });
    const legacyRaw = JSON.stringify(
      makeEnvelope(legacyState, {
        schemaVersion: 3,
        contentVersion: '1.3.0',
        saveId: 'save-v3-load',
      }),
    );
    const storage = new InMemorySaveStorage({ initialRaw: { 'slot-1': legacyRaw } });
    const { manager } = createHarness({ content, storage });
    const loaded = await manager.load('slot-1');
    expect(loaded.migratedFromVersion).toBe(3);
    expect(loaded.envelope.schemaVersion).toBe(6);
    expect(loaded.envelope.contentVersion).toBe('1.3.0');
    expect(loaded.envelope.saveId).toBe('save-v3-load');
    expect(loaded.state.status).toBe('jailed');
    expect(loaded.state.jail).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: false });
    expect(loaded.state.money).toBe(75);
    expect(loaded.state.inventory).toEqual({ [itemId('sour-strawberry')]: 5 });
    expect(loaded.state.heat).toBe(25);
    expect(loaded.state.rng).toEqual({ s: 777777 });
    expect(storage.getRaw('slot-1')).toBe(legacyRaw);

    const v3Playing = mutateState(createTestState('v3-load-playing', content), (draft) => {
      draft.money = 88;
      draft.heat = 13;
      draft.clock = { day: 2, minutes: 600 };
    });
    const v3PlayingRaw = JSON.stringify(
      makeEnvelope(v3Playing, {
        schemaVersion: 3,
        contentVersion: '1.3.0',
        saveId: 'save-v3-playing-load',
      }),
    );
    storage.setRaw('slot-3', v3PlayingRaw);
    const loadedPlaying = await manager.load('slot-3');
    expect(loadedPlaying.migratedFromVersion).toBe(3);
    expect(loadedPlaying.envelope.schemaVersion).toBe(6);
    expect(loadedPlaying.envelope.contentVersion).toBe('1.3.0');
    expect(loadedPlaying.envelope.saveId).toBe('save-v3-playing-load');
    expect(loadedPlaying.state).toEqual(v3Playing);
    expect(
      Object.prototype.hasOwnProperty.call(loadedPlaying.state, 'jail'),
    ).toBe(false);
    expect(storage.getRaw('slot-3')).toBe(v3PlayingRaw);

    const invalidJail = mutateState(createTestState('bad-jail-load', content), (draft) => {
      draft.status = 'jailed';
    });
    const invalidRaw = serializeEnvelope(makeEnvelope(invalidJail));
    storage.setRaw('slot-2', invalidRaw);
    await expect(manager.load('slot-2')).rejects.toMatchObject({ code: 'invalid-state' });
    await expect(manager.load('slot-2')).rejects.toThrow(/jail/);
    expect(storage.getRaw('slot-2')).toBe(invalidRaw);
  });

  it('rejects unsupported newer versions without modifying stored data', async () => {
    const content = createTestRegistry();
    const state = createTestState('future-version', content);
    const future = serializeEnvelope(
      makeEnvelope(state, { schemaVersion: CURRENT_SCHEMA_VERSION + 5 }),
    );
    const storage = new InMemorySaveStorage({ initialRaw: { 'slot-1': future } });
    const { manager } = createHarness({ content, storage });
    await expect(manager.load('slot-1')).rejects.toBeInstanceOf(SaveError);
    await expect(manager.load('slot-1')).rejects.toMatchObject({
      code: 'unsupported-schema-version',
    });
    await expect(manager.load('slot-1')).rejects.toThrow(/newer than supported/);
    expect(storage.getRaw('slot-1')).toBe(future);
  });
});
