import { describe, expect, it } from 'vitest';
import {
  GameSession,
  carryForwardPlaytime,
  channelId,
  districtId,
  isPlaytimeActive,
  itemId,
  npcId,
  parseEnvelope,
  serializeEnvelope,
  shouldAutosave,
  transition,
  type GameEvent,
  type GameState,
} from '@core/index';
import { InMemorySaveStorage } from '@platform/index';
import {
  FakeClock,
  SequenceIdGenerator,
  createTestRegistry,
  createTestState,
  findSeed,
  makeEnvelope,
  mutateState,
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const street = channelId('street');
const mara = npcId('mara');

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

async function loadStateIntoSession(
  session: GameSession,
  storage: InMemorySaveStorage,
  state: GameState,
  slotId: 'slot-1' = 'slot-1',
): Promise<void> {
  storage.setRaw(slotId, serializeEnvelope(makeEnvelope(state, { slotId })));
  await session.load(slotId);
}

describe('session autosave trigger', () => {
  it('writes only autosave when a valid rest crosses into a new day', async () => {
    const { session, storage } = createSession();
    const started = session.newGame('autosave-rest');
    expect(started.events).toEqual([
      { type: 'GameStarted', gameId: started.state.gameId, seed: 'autosave-rest' },
    ]);

    for (let i = 0; i < 15; i += 1) {
      const result = await session.dispatch({ type: 'REST_OR_ADVANCE_TIME' });
      expect(result.error).toBeUndefined();
      expect(result.state.clock.day).toBe(1);
    }
    expect(await storage.read('autosave')).toBeNull();
    expect(await storage.read('slot-1')).toBeNull();

    const crossing = await session.dispatch({ type: 'REST_OR_ADVANCE_TIME' });
    expect(crossing.error).toBeUndefined();
    expect(crossing.state.clock).toEqual({ day: 2, minutes: 0 });
    const auto = await storage.read('autosave');
    expect(auto).not.toBeNull();
    expect(auto?.slotId).toBe('autosave');
    expect(auto?.state).toEqual(crossing.state);
    expect(auto?.state.clock).toEqual({ day: 2, minutes: 0 });
    expect(auto?.playtimeMs).toBe(0);
    expect(await storage.read('slot-1')).toBeNull();
    expect(await storage.read('slot-2')).toBeNull();
    expect(await storage.read('slot-3')).toBeNull();
  });

  it('autosaves a non-rest sale crossing midnight without modifying manual slots', async () => {
    const { session, storage, content } = createSession();
    const nearMidnight = mutateState(createTestState('candyland', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
    });
    const rawManual = serializeEnvelope(makeEnvelope(nearMidnight, { slotId: 'slot-1' }));
    storage.setRaw('slot-1', rawManual);
    await session.load('slot-1');

    const result = await session.dispatch({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(result.error).toBeUndefined();
    expect(result.state.clock).toEqual({ day: 2, minutes: 5 });
    expect(result.state.status).toBe('playing');
    const auto = await storage.read('autosave');
    expect(auto?.state).toEqual(result.state);
    expect(auto?.state.clock).toEqual({ day: 2, minutes: 5 });
    expect(storage.getRaw('slot-1')).toBe(rawManual);
  });

  it('autosaves a successful bribe crossing midnight while playing afterwards', async () => {
    const { session, storage, content } = createSession();
    const encounter = mutateState(createTestState('candyland', content), (draft) => {
      draft.clock = { day: 1, minutes: 1438 };
      draft.heat = 100;
      draft.status = 'policeEncounter';
      draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    });
    await loadStateIntoSession(session, storage, encounter);
    const result = await session.dispatch({ type: 'OFFER_BRIBE' });
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('playing');
    expect(result.state.clock).toEqual({ day: 2, minutes: 3 });
    const auto = await storage.read('autosave');
    expect(auto?.state).toEqual(result.state);
  });

  it('autosaves travel that crosses midnight without modifying manual slots', async () => {
    const { session, storage, content } = createSession();
    const nearMidnight = mutateState(createTestState('travel-autosave', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
    });
    const rawManual = serializeEnvelope(makeEnvelope(nearMidnight, { slotId: 'slot-1' }));
    storage.setRaw('slot-1', rawManual);
    await session.load('slot-1');
    const result = await session.dispatch({
      type: 'TRAVEL_TO_DISTRICT',
      districtId: districtId('uptown'),
    });
    expect(result.error).toBeUndefined();
    expect(result.state.player.districtId).toBe('uptown');
    expect(result.state.clock).toEqual({ day: 2, minutes: 25 });
    const auto = await storage.read('autosave');
    expect(auto?.state).toEqual(result.state);
    expect(auto?.state.clock).toEqual({ day: 2, minutes: 25 });
    expect(storage.getRaw('slot-1')).toBe(rawManual);
  });

  it('does not autosave when the post-command status is encounter or jailed', async () => {
    const content = createTestRegistry();

    const jailedSetup = createSession();
    const failingEncounter = mutateState(createTestState('lucky', content), (draft) => {
      draft.clock = { day: 1, minutes: 1438 };
      draft.heat = 100;
      draft.status = 'policeEncounter';
      draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    });
    await loadStateIntoSession(jailedSetup.session, jailedSetup.storage, failingEncounter);
    const failedBribe = await jailedSetup.session.dispatch({ type: 'OFFER_BRIBE' });
    expect(failedBribe.error).toBeUndefined();
    expect(failedBribe.state.status).toBe('jailed');
    expect(failedBribe.state.clock).toEqual({ day: 2, minutes: 3 });
    expect(failedBribe.state.jail).toEqual({ releaseDay: 3, bailAmount: 100, trialUsed: false });
    expect(await jailedSetup.storage.read('autosave')).toBeNull();

    const encounterSetup = createSession();
    const thresholdState = mutateState(createTestState('candyland', content), (draft) => {
      draft.clock = { day: 1, minutes: 1435 };
      draft.heat = 99;
      draft.inventory[candy] = 1;
    });
    await loadStateIntoSession(encounterSetup.session, encounterSetup.storage, thresholdState);
    const sale = await encounterSetup.session.dispatch({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    expect(sale.error).toBeUndefined();
    expect(sale.state.status).toBe('policeEncounter');
    expect(sale.state.clock).toEqual({ day: 2, minutes: 5 });
    expect(await encounterSetup.storage.read('autosave')).toBeNull();
  });

  it('blocks manual save in court and autosaves only a dismissed midnight verdict', async () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! < 0.75, 1, 'court-autosave');
    const courtBase = mutateState(createTestState(seed, content), (draft) => {
      draft.status = 'court';
      draft.clock = { day: 1, minutes: 1435 };
      draft.money = 150;
      draft.heat = 10;
      draft.channels[channelId('home')]!.unlocked = true;
      draft.trial = {
        round: 3,
        persuasion: 3,
        usedApproachIds: ['character-witness', 'procedural-motion'],
        releaseDay: 2,
        bailAmount: 100,
      };
      delete draft.jail;
    });
    const dismissSetup = createSession();
    const rawManual = serializeEnvelope(
      makeEnvelope(courtBase, { slotId: 'slot-1' }),
    );
    dismissSetup.storage.setRaw('slot-1', rawManual);
    await dismissSetup.session.load('slot-1');
    expect(dismissSetup.session.canSave()).toBe(false);
    await expect(dismissSetup.session.save('slot-2')).rejects.toMatchObject({
      code: 'not-saveable',
    });
    const dismissed = await dismissSetup.session.dispatch({
      type: 'PRESENT_ARGUMENT',
      approachId: 'calm-testimony',
    });
    expect(dismissed.error).toBeUndefined();
    expect(dismissed.state.status).toBe('playing');
    expect(dismissed.state.clock).toEqual({ day: 2, minutes: 5 });
    expect(dismissed.state.money).toBe(140);
    const auto = await dismissSetup.storage.read('autosave');
    expect(auto?.state).toEqual(dismissed.state);
    expect(dismissSetup.storage.getRaw('slot-1')).toBe(rawManual);

    const upheldBase = mutateState(courtBase, (draft) => {
      draft.trial!.persuasion = 0;
    });
    const upheldSetup = createSession();
    await loadStateIntoSession(upheldSetup.session, upheldSetup.storage, upheldBase);
    const upheld = await upheldSetup.session.dispatch({
      type: 'PRESENT_ARGUMENT',
      approachId: 'calm-testimony',
    });
    expect(upheld.error).toBeUndefined();
    expect(upheld.state.status).toBe('jailed');
    expect(upheld.state.clock).toEqual({ day: 2, minutes: 5 });
    expect(upheld.state.money).toBe(150);
    expect(await upheldSetup.storage.read('autosave')).toBeNull();
  });

  it('does not autosave invalid commands and evaluates eligibility deterministically', async () => {
    const content = createTestRegistry();
    const state = createTestState('eligibility', content);
    const invalid = transition(
      state,
      { type: 'SELL_CANDY', candyId: candy, channelId: street, npcId: mara, quantity: 0 },
      { content },
    );
    expect(shouldAutosave(state, invalid, {
      type: 'SELL_CANDY', candyId: candy, channelId: street, npcId: mara, quantity: 0,
    })).toBe(false);

    const dayAdvanced = mutateState(invalid.state, (draft) => {
      draft.clock = { day: 2, minutes: 5 };
    });
    const validResult = { state: dayAdvanced, events: [] as GameEvent[] };
    expect(shouldAutosave(state, validResult, { type: 'REST_OR_ADVANCE_TIME' })).toBe(true);
    expect(shouldAutosave(state, validResult, { type: 'SYNC_PLAYER_TRANSFORM', x: 1, y: 2, facing: 'down' })).toBe(false);

    const encounterState = mutateState(dayAdvanced, (draft) => {
      draft.status = 'policeEncounter';
      draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    });
    expect(shouldAutosave(state, { state: encounterState, events: [] }, { type: 'OFFER_BRIBE' })).toBe(false);
    const jailedState = mutateState(dayAdvanced, (draft) => {
      draft.status = 'jailed';
      draft.jail = { releaseDay: 3, bailAmount: 100, trialUsed: false };
    });
    expect(shouldAutosave(state, { state: jailedState, events: [] }, { type: 'ACCEPT_ARREST' })).toBe(false);

    const sessionSetup = createSession();
    sessionSetup.session.newGame('invalid-no-autosave');
    const bad = await sessionSetup.session.dispatch({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 0,
    });
    expect(bad.error).toBeDefined();
    expect(await sessionSetup.storage.read('autosave')).toBeNull();
  });
});

describe('playtime metadata carry-forward', () => {
  it('accumulates saved and active playtime without affecting simulation state', async () => {
    const { session, storage, content } = createSession();
    const base = mutateState(createTestState('playtime', content), (draft) => {
      draft.inventory = {
        ...draft.inventory,
        [candy]: 10,
      };
    });
    storage.setRaw(
      'slot-1',
      serializeEnvelope(makeEnvelope(base, { slotId: 'slot-1', playtimeMs: 5000 })),
    );
    const loaded = await session.load('slot-1');
    expect(loaded.envelope.playtimeMs).toBe(5000);
    expect(session.getPlaytimeMs()).toBe(5000);

    const before = JSON.parse(JSON.stringify(session.getState()));
    session.recordPlaytime(2000);
    expect(session.getPlaytimeMs()).toBe(7000);
    expect(session.getState()).toEqual(before);
    expect(session.exportActiveSession()).toContain('"playtimeMs":7000');

    const saved = await session.save('slot-2');
    expect(saved.envelope.playtimeMs).toBe(7000);
    expect(saved.envelope.state).toEqual(before);
    expect(saved.events).toEqual([
      { type: 'GameSaved', slotId: 'slot-2', saveId: saved.envelope.saveId },
    ]);
    const parsed = parseEnvelope(await session.exportSave('slot-2'));
    expect(parsed.playtimeMs).toBe(7000);

    await session.load('slot-2');
    expect(session.getPlaytimeMs()).toBe(7000);
    expect(carryForwardPlaytime(5000, 2000)).toBe(7000);
    expect(() => carryForwardPlaytime(-1, 0)).toThrow();
    expect(() => carryForwardPlaytime(0, Number.NaN)).toThrow();
    expect(isPlaytimeActive('playing', true)).toBe(true);
    expect(isPlaytimeActive('playing', false)).toBe(false);
    expect(isPlaytimeActive('jailed', true)).toBe(false);
    expect(isPlaytimeActive('court', true)).toBe(false);
    expect(isPlaytimeActive('policeEncounter', true)).toBe(true);
  });

  it('keeps deterministic state and events identical regardless of playtime accumulation', async () => {
    const storageA = new InMemorySaveStorage();
    const storageB = new InMemorySaveStorage();
    const a = createSession(storageA);
    const b = createSession(storageB);
    a.session.newGame('playtime-determinism');
    b.session.newGame('playtime-determinism');
    b.session.recordPlaytime(123456);

    const commands = [
      { type: 'BUY_CANDY_STOCK' as const, supplierId: 'candy-wholesaler' as never, quantity: 2 },
      { type: 'REST_OR_ADVANCE_TIME' as const },
    ];
    const eventsA: GameEvent[] = [];
    const eventsB: GameEvent[] = [];
    for (const command of commands) {
      const resultA = await a.session.dispatch(command);
      const resultB = await b.session.dispatch(command);
      eventsA.push(...resultA.events);
      eventsB.push(...resultB.events);
    }
    expect(a.session.getState()).toEqual(b.session.getState());
    expect(eventsA).toEqual(eventsB);
    expect(a.session.getPlaytimeMs()).toBe(0);
    expect(b.session.getPlaytimeMs()).toBe(123456);
  });
});
