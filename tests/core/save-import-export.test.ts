import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  GameSession,
  MigrationRegistry,
  SaveError,
  SaveManager,
  districtId,
  itemId,
  migrateV1ToV2,
  migrateV2ToV3,
  migrateV3ToV4,
  migrateV4ToV5,
  migrateV5ToV6,
  npcId,
  parseEnvelope,
  serializeEnvelope,
  transition,
  type GameState,
} from '@core/index';
import { CONTENT_VERSION } from '@content/index';
import { InMemorySaveStorage } from '@platform/index';
import {
  FakeClock,
  SequenceIdGenerator,
  createTestRegistry,
  createTestState,
  makeEnvelope,
  mutateState,
} from '../helpers/fixtures';

function createManager(storage = new InMemorySaveStorage(), migrationRegistry?: MigrationRegistry) {
  const content = createTestRegistry();
  const clock = new FakeClock();
  const ids = new SequenceIdGenerator();
  const manager = new SaveManager({
    storage,
    clock,
    idGenerator: ids,
    content,
    ...(migrationRegistry ? { migrationRegistry } : {}),
  });
  return { manager, storage, clock, ids, content };
}

function createSession(storage = new InMemorySaveStorage()) {
  const content = createTestRegistry();
  const clock = new FakeClock();
  const ids = new SequenceIdGenerator();
  const session = new GameSession({
    content,
    storage,
    clock,
    idGenerator: ids,
  });
  return { session, storage, clock, ids, content };
}

describe('save export and import', () => {
  it('exports an occupied slot and rejects empty or corrupt exports', async () => {
    const { manager, storage } = createManager();
    const state = createTestState('export-slot', createTestRegistry());
    const saved = await manager.save('slot-1', state, { playtimeMs: 999 });
    const exported = await manager.exportSlot('slot-1');
    expect(parseEnvelope(exported)).toEqual(saved);
    expect(parseEnvelope(exported).format).toBe('candyland-save');

    await expect(manager.exportSlot('slot-2')).rejects.toMatchObject({ code: 'empty-slot' });
    storage.setRaw('slot-3', '{broken');
    await expect(manager.exportSlot('slot-3')).rejects.toMatchObject({ code: 'corrupt' });
  });

  it('exports legacy stored envelopes without forcing current required metadata', async () => {
    const content = createTestRegistry();
    const state = createTestState('legacy-export', content);
    const legacy = {
      ...makeEnvelope(state),
      schemaVersion: 0,
    } as unknown as Record<string, unknown>;
    delete legacy.contentVersion;
    const raw = JSON.stringify(legacy);
    const storage = new InMemorySaveStorage({ initialRaw: { 'slot-1': raw } });
    const { manager } = createManager(storage);

    const slots = await manager.listSlots();
    expect(slots[0]).toMatchObject({
      slotId: 'slot-1',
      exists: true,
      corrupt: false,
      schemaVersion: 0,
    });
    const exported = await manager.exportSlot('slot-1');
    expect(JSON.parse(exported)).toEqual(JSON.parse(raw));
    expect(exported).not.toContain('contentVersion');
    await expect(manager.load('slot-1')).rejects.toMatchObject({
      code: 'migration-missing',
    });
    expect(storage.getRaw('slot-1')).toBe(raw);
  });

  it('imports into a target manual slot overriding slotId and preserving saveId', async () => {
    const { manager, content } = createManager();
    const state = createTestState('import-valid', content);
    const original = await manager.save('slot-1', state, { playtimeMs: 1200 });
    const exported = await manager.exportSlot('slot-1');

    const imported = await manager.importSave(exported, 'slot-3');
    expect(imported.slotId).toBe('slot-3');
    expect(imported.saveId).toBe(original.saveId);
    expect(imported.savedAt).toBe(original.savedAt);
    expect(imported.playtimeMs).toBe(1200);
    expect(imported.state).toEqual(state);

    const stored = await manager.load('slot-3');
    expect(stored.envelope.slotId).toBe('slot-3');
    expect(stored.envelope.saveId).toBe(original.saveId);
    expect(stored.state).toEqual(state);
  });

  it('rejects invalid imports without overwriting the target slot', async () => {
    const { manager, storage, content } = createManager();
    const originalState = createTestState('import-target', content);
    const original = await manager.save('slot-3', originalState);
    const rawBefore = storage.getRaw('slot-3')!;
    const validJson = await manager.exportSlot('slot-3');
    const validEnvelope = JSON.parse(validJson) as Record<string, unknown>;

    const malformed = '{not json';
    const missingField = JSON.parse(validJson) as Record<string, unknown>;
    delete missingField.saveId;
    const unsupported = {
      ...validEnvelope,
      schemaVersion: 999,
    };
    const invalidState = JSON.parse(validJson) as {
      state: GameState;
    };
    invalidState.state.money = -5;
    const unknownContent = JSON.parse(validJson) as { state: GameState };
    unknownContent.state.inventory = { [itemId('ghost-candy')]: 1 };
    const activeDialogueState = JSON.parse(validJson) as {
      state: GameState & { activeDialogue?: unknown };
    };
    activeDialogueState.state.activeDialogue = {
      treeId: 'mara-dialogue',
      nodeId: 'greeting',
    };

    const invalidInputs = [
      malformed,
      JSON.stringify(missingField),
      JSON.stringify(unsupported),
      JSON.stringify(invalidState),
      JSON.stringify(unknownContent),
      JSON.stringify(activeDialogueState),
    ];
    for (const input of invalidInputs) {
      await expect(manager.importSave(input, 'slot-3')).rejects.toBeInstanceOf(SaveError);
      expect(storage.getRaw('slot-3')).toBe(rawBefore);
    }
    await expect(manager.importSave(JSON.stringify(unknownContent), 'slot-3')).rejects.toThrow(
      /ghost-candy/,
    );
    await expect(manager.importSave(JSON.stringify(unsupported), 'slot-3')).rejects.toMatchObject({
      code: 'unsupported-schema-version',
    });
    await expect(
      manager.importSave(JSON.stringify(activeDialogueState), 'slot-3'),
    ).rejects.toThrow(/activeDialogue/);
    const stillThere = await manager.load('slot-3');
    expect(stillThere.envelope.saveId).toBe(original.saveId);
    expect(stillThere.state).toEqual(originalState);
  });

  it('rejects importing into autosave without modifying any slot', async () => {
    const { manager, storage, content } = createManager();
    const state = createTestState('import-autosave', content);
    await manager.save('slot-1', state);
    const rawBefore = storage.getRawSnapshot();
    const exported = await manager.exportSlot('slot-1');
    await expect(manager.importSave(exported, 'autosave')).rejects.toMatchObject({
      code: 'invalid-slot',
    });
    expect(storage.getRawSnapshot()).toEqual(rawBefore);
  });

  it('sanitizes an imported out-of-bounds position on load with a notification', async () => {
    const { manager, content } = createManager();
    const badState = mutateState(createTestState('import-position', content), (draft) => {
      draft.player.x = -10;
      draft.player.y = 10;
    });
    const json = serializeEnvelope(
      makeEnvelope(badState, { saveId: 'import-position-save' }),
    );
    const imported = await manager.importSave(json, 'slot-2');
    expect(imported.slotId).toBe('slot-2');
    expect(imported.saveId).toBe('import-position-save');
    const loaded = await manager.load('slot-2');
    expect(loaded.state.player).toMatchObject({ x: 80, y: 96 });
    expect(loaded.notifications).toContainEqual(
      expect.objectContaining({ type: 'NotificationRaised', code: 'POSITION_RESET' }),
    );
  });

  it('migrates imported envelopes lacking newly required metadata and preserves their saveId', async () => {
    const content = createTestRegistry();
    const state = createTestState('import-migration', content);
    const stateWithoutFlags = JSON.parse(JSON.stringify(state)) as GameState;
    delete (stateWithoutFlags as unknown as Record<string, unknown>).flags;
    const oldEnvelope = {
      ...makeEnvelope(state, { saveId: 'legacy-save' }),
      schemaVersion: 0,
      state: stateWithoutFlags,
    } as unknown as Record<string, unknown>;
    delete oldEnvelope.contentVersion;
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
    const { manager } = createManager(new InMemorySaveStorage(), migrations);
    const imported = await manager.importSave(JSON.stringify(oldEnvelope), 'slot-2');
    expect(imported.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(imported.contentVersion).toBe(content.version);
    expect(imported.saveId).toBe('legacy-save');
    expect(imported.slotId).toBe('slot-2');
    expect(imported.state).toEqual(state);
    const loaded = await manager.load('slot-2');
    expect(loaded.state).toEqual(state);
  });

  it('imports a real schema v1 save into the target slot preserving saveId and migrated state', async () => {
    const content = createTestRegistry();
    const { manager, storage } = createManager();
    const fixtureRaw = readFileSync(
      resolve(process.cwd(), 'tests/fixtures/saves/v1-downtown.json'),
      'utf8',
    );
    const existing = await manager.save('slot-3', createTestState('existing', content));
    expect(existing.slotId).toBe('slot-3');
    const imported = await manager.importSave(fixtureRaw, 'slot-3');
    expect(imported.schemaVersion).toBe(6);
    expect(imported.slotId).toBe('slot-3');
    expect(imported.saveId).toBe('save-legacy-v1');
    expect(imported.savedAt).toBe('2026-06-01T10:00:00.000Z');
    expect(imported.contentVersion).toBe('1.0.0');
    expect(imported.state.districts).toEqual({
      downtown: { visited: true },
      uptown: { visited: false },
    });
    expect(imported.state.npcs[npcId('jules')]).toEqual({
      relationship: 0,
      interactions: 0,
    });
    expect(imported.state.npcs[npcId('mara')]).toEqual({
      relationship: 4,
      interactions: 9,
    });
    expect(imported.state.money).toBe(42);
    expect(imported.state.rng).toEqual({ s: 1266525823 });
    expect(imported.state.player.districtId).toBe(districtId('downtown'));
    expect(storage.getRaw('slot-3')).toBeDefined();
    const loaded = await manager.load('slot-3');
    expect(loaded.envelope.slotId).toBe('slot-3');
    expect(loaded.envelope.saveId).toBe('save-legacy-v1');
    expect(loaded.state).toEqual(imported.state);
  });

  it('imports a legacy schema v3 arrested save as jailed and preserves stored data until save', async () => {
    const content = createTestRegistry();
    const legacyState = mutateState(createTestState('v3-import-arrested', content), (draft) => {
      (draft as unknown as Record<string, unknown>).status = 'arrested';
      draft.clock = { day: 2, minutes: 600 };
      draft.money = 100;
      draft.heat = 100;
      draft.inventory = { [itemId('sour-strawberry')]: 10 };
      draft.rng = { s: 55555 };
    });
    const legacyRaw = JSON.stringify(
      makeEnvelope(legacyState, {
        schemaVersion: 3,
        contentVersion: '1.3.0',
        saveId: 'save-v3-arrested-import',
      }),
    );
    const storage = new InMemorySaveStorage({ initialRaw: { 'slot-1': legacyRaw } });
    const { manager } = createManager(storage);

    const imported = await manager.importSave(legacyRaw, 'slot-2');
    expect(imported.schemaVersion).toBe(6);
    expect(imported.contentVersion).toBe('1.3.0');
    expect(imported.slotId).toBe('slot-2');
    expect(imported.state.status).toBe('jailed');
    expect(imported.state.jail).toEqual({ releaseDay: 3, bailAmount: 100, trialUsed: false });
    expect(imported.state.money).toBe(75);
    expect(imported.state.inventory).toEqual({ [itemId('sour-strawberry')]: 5 });
    expect(imported.state.heat).toBe(25);
    expect(imported.state.rng).toEqual({ s: 55555 });

    const loaded = await manager.load('slot-1');
    expect(loaded.migratedFromVersion).toBe(3);
    expect(loaded.envelope.schemaVersion).toBe(6);
    expect(loaded.state).toEqual(imported.state);
    expect(storage.getRaw('slot-1')).toBe(legacyRaw);

    await expect(manager.save('slot-3', loaded.state)).rejects.toMatchObject({
      code: 'not-saveable',
    });
    const released = transition(
      loaded.state,
      { type: 'SERVE_JAIL_TIME' },
      { content },
    );
    expect(released.state.status).toBe('playing');
    await manager.save('slot-3', released.state);
    const savedRaw = storage.getRaw('slot-3');
    expect(savedRaw).toBeDefined();
    expect(JSON.parse(savedRaw!) as { schemaVersion: number }).toMatchObject({
      schemaVersion: 6,
    });
    expect(storage.getRaw('slot-1')).toBe(legacyRaw);
  });

  it('rejects invalid jailed states and future versions without overwriting target slots', async () => {
    const { manager, storage, content } = createManager();
    const original = await manager.save('slot-3', createTestState('target-jail', content));
    const rawBefore = storage.getRaw('slot-3')!;

    const jailedWithoutTerms = mutateState(createTestState('bad-jail', content), (draft) => {
      draft.status = 'jailed';
    });
    const jailedBelowClock = mutateState(createTestState('bad-jail-terms', content), (draft) => {
      draft.clock = { day: 3, minutes: 480 };
      draft.status = 'jailed';
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
    });
    const nonJailedWithJail = mutateState(createTestState('stray-jail', content), (draft) => {
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
    });
    const badEnvelopes = [jailedWithoutTerms, jailedBelowClock, nonJailedWithJail];
    for (const state of badEnvelopes) {
      const json = serializeEnvelope(makeEnvelope(state));
      await expect(manager.importSave(json, 'slot-3')).rejects.toThrow(/jail/);
      expect(storage.getRaw('slot-3')).toBe(rawBefore);
    }

    const future = serializeEnvelope(
      makeEnvelope(createTestState('future', content), {
        schemaVersion: CURRENT_SCHEMA_VERSION + 1,
      }),
    );
    await expect(manager.importSave(future, 'slot-3')).rejects.toMatchObject({
      code: 'unsupported-schema-version',
    });
    expect(storage.getRaw('slot-3')).toBe(rawBefore);
    const stillThere = await manager.load('slot-3');
    expect(stillThere.envelope.saveId).toBe(original.saveId);
  });

  it('rejects current-schema saves missing runtime entries or with unknown content', async () => {
    const { manager, storage, content } = createManager();
    const base = createTestState('reject-runtime', content);
    const missingUptown = JSON.parse(JSON.stringify(base)) as {
      districts: Record<string, unknown>;
    };
    delete missingUptown.districts.uptown;
    const missingEnvelope = makeEnvelope(missingUptown as unknown as GameState, {
      saveId: 'missing-uptown',
    });
    const unknownDistrictState = JSON.parse(JSON.stringify(base)) as GameState;
    (unknownDistrictState.districts as Record<string, unknown>).ghost = {
      visited: false,
    };
    const unknownEnvelope = makeEnvelope(unknownDistrictState, {
      saveId: 'unknown-district',
    });
    await expect(
      manager.importSave(serializeEnvelope(missingEnvelope), 'slot-1'),
    ).rejects.toThrow(/Missing runtime state.*uptown/);
    await expect(
      manager.importSave(serializeEnvelope(unknownEnvelope), 'slot-1'),
    ).rejects.toThrow(/unknown district 'ghost'/);
    expect(storage.getRaw('slot-1')).toBeUndefined();
  });

  it('sanitizes out-of-bounds and solid positions on load with a notification', async () => {
    const { manager, content, storage } = createManager();
    const base = createTestState('position', content);

    const outOfBounds = mutateState(base, (draft) => {
      draft.player.x = -25;
      draft.player.y = 50;
    });
    await manager.save('slot-1', outOfBounds);
    const rawOut = storage.getRaw('slot-1');
    const loadedOut = await manager.load('slot-1');
    expect(loadedOut.state.player.x).toBe(80);
    expect(loadedOut.state.player.y).toBe(96);
    expect(loadedOut.envelope.state.player.x).toBe(80);
    expect(loadedOut.envelope.state.player.y).toBe(96);
    expect(loadedOut.notifications).toContainEqual(
      expect.objectContaining({ type: 'NotificationRaised', code: 'POSITION_RESET' }),
    );
    expect(storage.getRaw('slot-1')).toBe(rawOut);

    const solid = mutateState(base, (draft) => {
      draft.player.x = 24;
      draft.player.y = 24;
    });
    const savedSolid = await manager.save('slot-2', solid);
    expect(savedSolid.state.player.x).toBe(24);
    const loadedSolid = await manager.load('slot-2');
    expect(loadedSolid.state.player).toMatchObject({ x: 80, y: 96 });
    expect(loadedSolid.notifications.some((event) => event.type === 'NotificationRaised')).toBe(true);

    const walkable = mutateState(base, (draft) => {
      draft.player.x = 112;
      draft.player.y = 96;
    });
    await manager.save('slot-3', walkable);
    const loadedWalkable = await manager.load('slot-3');
    expect(loadedWalkable.state.player).toMatchObject({ x: 112, y: 96 });
    expect(loadedWalkable.notifications).toEqual([]);
  });
});

describe('GameSession load and active-session export', () => {
  it('rejects unknown content on load without modifying the active session', async () => {
    const { session, storage, content } = createSession();
    session.newGame('active-session');
    const activeBefore = JSON.parse(JSON.stringify(session.getState()));

    const badState = mutateState(session.getState(), (draft) => {
      draft.inventory = { [itemId('ghost-candy')]: 2 };
    });
    storage.setRaw(
      'slot-1',
      serializeEnvelope(makeEnvelope(badState, { contentVersion: content.version })),
    );
    await expect(session.load('slot-1')).rejects.toBeInstanceOf(SaveError);
    await expect(session.load('slot-1')).rejects.toThrow(/ghost-candy/);
    expect(session.getState()).toEqual(activeBefore);
    expect(session.getPlaytimeMs()).toBe(0);
  });

  it('rejects unknown district content on load without modifying the active session', async () => {
    const { session, storage, content } = createSession();
    session.newGame('active-session-district');
    const activeBefore = JSON.parse(JSON.stringify(session.getState()));
    const badState = mutateState(session.getState(), (draft) => {
      draft.player.districtId = 'ghost-district' as never;
    });
    storage.setRaw(
      'slot-1',
      serializeEnvelope(makeEnvelope(badState, { contentVersion: content.version })),
    );
    await expect(session.load('slot-1')).rejects.toThrow(/ghost-district/);
    expect(session.getState()).toEqual(activeBefore);
  });

  it('exports the active in-memory session without reading storage', async () => {
    const storage = new InMemorySaveStorage({ unavailable: true });
    const { session, content } = createSession(storage);
    session.newGame('active-export');
    const state = session.getState();
    const json = session.exportActiveSession();
    const envelope = parseEnvelope(json);
    expect(envelope.format).toBe('candyland-save');
    expect(envelope.slotId).toBe('slot-1');
    expect(envelope.contentVersion).toBe(CONTENT_VERSION);
    expect(content.version).toBe(CONTENT_VERSION);
    expect(envelope.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(envelope.schemaVersion).toBe(6);
    expect(envelope.state).toEqual(state);
    expect(envelope.playtimeMs).toBe(0);
  });

  it('emits GameLoaded and position notifications on load', async () => {
    const { session, storage, content } = createSession();
    const state = mutateState(createTestState('session-load', content), (draft) => {
      draft.player.x = -10;
      draft.player.y = 10;
    });
    storage.setRaw(
      'slot-2',
      serializeEnvelope(makeEnvelope(state, { slotId: 'slot-2' })),
    );
    const loaded = await session.load('slot-2');
    expect(loaded.state.player).toMatchObject({ x: 80, y: 96 });
    expect(loaded.events[0]).toMatchObject({ type: 'GameLoaded', slotId: 'slot-2' });
    expect(loaded.events.some((event) => event.type === 'NotificationRaised')).toBe(true);
    expect(session.getState()).toEqual(loaded.state);
  });
});


