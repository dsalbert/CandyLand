import { describe, expect, it } from 'vitest';
import {
  GameSession,
  channelId,
  createInitialState,
  districtId,
  interactionId,
  itemId,
  npcId,
  serializeEnvelope,
  skillId,
  transition,
  type Command,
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
  const session = new GameSession({
    content,
    storage,
    clock: new FakeClock(),
    idGenerator: new SequenceIdGenerator(),
  });
  return { session, storage, content };
}

describe('deterministic replay', () => {
  it('produces strict deep-equal state and events for identical seeds and commands', () => {
    const content = createTestRegistry();
    const commands: Command[] = [
      {
        type: 'BUY_CANDY_STOCK',
        supplierId: interactionId('candy-wholesaler'),
        quantity: 2,
      },
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 1,
      },
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 0,
      },
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 3,
      },
      {
        type: 'DONATE_CHARITY',
        charityId: interactionId('city-charity'),
        amount: 5,
      },
      {
        type: 'SYNC_PLAYER_TRANSFORM',
        x: 120,
        y: 130,
        facing: 'left',
      },
      { type: 'SET_PLAYER_FACING', facing: 'right' },
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('uptown') },
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('downtown') },
      { type: 'REST_OR_ADVANCE_TIME' },
      { type: 'LEARN_SKILL', skillId: skillId('smooth-talker') },
      { type: 'LEARN_SKILL', skillId: skillId('ghost-skill') },
    ];

    const run = (): { state: GameState; events: GameEvent[]; errors: Array<string | undefined> } => {
      let state = createInitialState('candyland', content);
      const events: GameEvent[] = [];
      const errors: Array<string | undefined> = [];
      for (const command of commands) {
        const result = transition(state, command, { content });
        state = result.state;
        events.push(...result.events);
        errors.push(result.error?.code);
      }
      return { state, events, errors };
    };

    const first = run();
    const second = run();
    expect(first.state).toEqual(second.state);
    expect(first.events).toEqual(second.events);
    expect(first.errors).toEqual(second.errors);
    expect(first.state.gameId).toBe(second.state.gameId);
    expect(first.errors[2]).toBeDefined();
  });
});

describe('save continuation determinism', () => {
  it('continues the same RNG sequence and produces equal state/events after load', async () => {
    const storage = new InMemorySaveStorage();
    const originalContent = createTestRegistry();
    const original = new GameSession({
      content: originalContent,
      storage,
      clock: new FakeClock(),
      idGenerator: new SequenceIdGenerator(),
    });
    original.newGame('continuation-seed');

    const preCommands: Command[] = [
      {
        type: 'BUY_CANDY_STOCK',
        supplierId: interactionId('candy-wholesaler'),
        quantity: 2,
      },
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 1,
      },
    ];
    for (const command of preCommands) {
      const result = await original.dispatch(command);
      expect(result.error).toBeUndefined();
    }
    const saved = await original.save('slot-1');
    const preSaveState = JSON.parse(JSON.stringify(original.getState())) as GameState;

    const postCommands: Command[] = [
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 1,
      },
      {
        type: 'SELL_CANDY',
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 2,
      },
      {
        type: 'BUY_CANDY_STOCK',
        supplierId: interactionId('candy-wholesaler'),
        quantity: 1,
      },
      {
        type: 'DONATE_CHARITY',
        charityId: interactionId('city-charity'),
        amount: 5,
      },
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('uptown') },
      { type: 'TRAVEL_TO_DISTRICT', districtId: districtId('downtown') },
      { type: 'REST_OR_ADVANCE_TIME' },
    ];

    const eventsOriginal: GameEvent[] = [];
    for (const command of postCommands) {
      const result = await original.dispatch(command);
      expect(result.error).toBeUndefined();
      eventsOriginal.push(...result.events);
    }
    const finalOriginal = original.getState();

    const loadedSession = new GameSession({
      content: createTestRegistry(),
      storage,
      clock: new FakeClock(),
      idGenerator: new SequenceIdGenerator(),
    });
    const loaded = await loadedSession.load('slot-1');
    expect(loaded.envelope.saveId).toBe(saved.envelope.saveId);
    expect(loaded.state).toEqual(preSaveState);
    expect(loaded.events[0]).toMatchObject({ type: 'GameLoaded', slotId: 'slot-1' });

    const eventsLoaded: GameEvent[] = [];
    for (const command of postCommands) {
      const result = await loadedSession.dispatch(command);
      expect(result.error).toBeUndefined();
      eventsLoaded.push(...result.events);
    }
    const finalLoaded = loadedSession.getState();

    expect(finalLoaded).toEqual(finalOriginal);
    expect(finalLoaded.rng).toEqual(finalOriginal.rng);
    expect(eventsLoaded).toEqual(eventsOriginal);
  });

  it('replays fresh sessions with valid level-ups and skill learning before and after save/load', async () => {
    // Fifteen successful sale rolls: five before save (level 2 + skill point)
    // and ten after load (level 3 + skill point). The predicate is
    // conservative for both pre- and post-Smooth-Talker success chances.
    const seed = findSeed(
      (rolls) => rolls.every((roll, index) => roll < 0.7 - 0.004 * index),
      15,
      'progress-replay',
    );
    const sellCommand = (): Command => ({
      type: 'SELL_CANDY',
      candyId: candy,
      channelId: street,
      npcId: mara,
      quantity: 1,
    });
    const smoothTalker = skillId('smooth-talker');
    const coldReader = skillId('cold-reader');
    const preCommands: Command[] = [
      ...Array.from({ length: 5 }, sellCommand),
      { type: 'LEARN_SKILL', skillId: smoothTalker },
    ];
    const postCommands: Command[] = [
      {
        type: 'BUY_CANDY_STOCK',
        supplierId: interactionId('candy-wholesaler'),
        quantity: 10,
      },
      ...Array.from({ length: 10 }, sellCommand),
      { type: 'LEARN_SKILL', skillId: coldReader },
    ];
    const runCommands = async (
      session: GameSession,
      commands: readonly Command[],
    ): Promise<{ events: GameEvent[]; errors: Array<string | undefined> }> => {
      const events: GameEvent[] = [];
      const errors: Array<string | undefined> = [];
      for (const command of commands) {
        const result = await session.dispatch(command);
        events.push(...result.events);
        errors.push(result.error?.code);
      }
      return { events, errors };
    };

    const uninterrupted = createSession().session;
    uninterrupted.newGame(seed);
    const uninterruptedPre = await runCommands(uninterrupted, preCommands);
    const uninterruptedPost = await runCommands(uninterrupted, postCommands);
    expect(uninterruptedPre.errors).toEqual(preCommands.map(() => undefined));
    expect(uninterruptedPost.errors).toEqual(postCommands.map(() => undefined));
    const uninterruptedEvents = [
      ...uninterruptedPre.events,
      ...uninterruptedPost.events,
    ];
    const uninterruptedState = uninterrupted.getState();
    expect(uninterruptedState.player).toMatchObject({
      level: 3,
      xp: 0,
      skillPoints: 0,
      skills: { [smoothTalker]: 1, [coldReader]: 1 },
    });
    expect(
      uninterruptedEvents.filter((event) => event.type === 'LevelUp'),
    ).toEqual([
      { type: 'LevelUp', level: 2, skillPoints: 1 },
      { type: 'LevelUp', level: 3, skillPoints: 1 },
    ]);
    expect(
      uninterruptedEvents.filter((event) => event.type === 'SkillLearned'),
    ).toEqual([
      { type: 'SkillLearned', skillId: smoothTalker, rank: 1, skillPoints: 0 },
      { type: 'SkillLearned', skillId: coldReader, rank: 1, skillPoints: 0 },
    ]);

    const storage = new InMemorySaveStorage();
    const replay = createSession(storage).session;
    replay.newGame(seed);
    const replayPre = await runCommands(replay, preCommands);
    expect(replayPre.errors).toEqual(preCommands.map(() => undefined));
    expect(replay.getState().player).toMatchObject({
      level: 2,
      xp: 0,
      skillPoints: 0,
      skills: { [smoothTalker]: 1 },
    });
    const preSaveState = JSON.parse(JSON.stringify(replay.getState())) as GameState;
    const saved = await replay.save('slot-1');
    expect(saved.envelope.state).toEqual(preSaveState);

    const loadedSession = createSession(storage).session;
    const loaded = await loadedSession.load('slot-1');
    expect(loaded.state).toEqual(preSaveState);
    const replayPost = await runCommands(loadedSession, postCommands);
    expect(replayPost.errors).toEqual(postCommands.map(() => undefined));

    const replayState = loadedSession.getState();
    expect(replayState).toEqual(uninterruptedState);
    expect(replayState.rng).toEqual(uninterruptedState.rng);
    expect([...replayPre.events, ...replayPost.events]).toEqual(
      uninterruptedEvents,
    );
    expect(replayState.player.skills[smoothTalker]).toBe(1);
    expect(replayState.player.skills[coldReader]).toBe(1);
  });

  it('replays a court trial deterministically from a stored jailed save and preserves the raw save', async () => {
    const content = createTestRegistry();
    const seed = findSeed(
      (rolls) =>
        rolls[0]! < 0.75 && rolls[1]! < 0.45 && rolls[2]! < 0.35,
      3,
      'trial-replay',
    );
    const prepared = mutateState(createTestState(seed, content), (draft) => {
      draft.status = 'jailed';
      draft.clock = { day: 1, minutes: 480 };
      draft.money = 150;
      draft.heat = 10;
      draft.reputation = 0;
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
      delete draft.police.encounterId;
    });
    const commands: Command[] = [
      { type: 'REQUEST_TRIAL' },
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      { type: 'PRESENT_ARGUMENT', approachId: 'character-witness' },
      { type: 'PRESENT_ARGUMENT', approachId: 'procedural-motion' },
    ];

    const pureEvents: GameEvent[] = [];
    let pureState = JSON.parse(JSON.stringify(prepared)) as GameState;
    for (const command of commands) {
      const result = transition(pureState, command, { content });
      expect(result.error, command.type).toBeUndefined();
      pureState = result.state;
      pureEvents.push(...result.events);
    }
    expect(pureState.status).toBe('playing');
    expect(pureState.trial).toBeUndefined();

    const storage = new InMemorySaveStorage();
    const raw = serializeEnvelope(makeEnvelope(prepared, { slotId: 'slot-1' }));
    storage.setRaw('slot-1', raw);
    const loadedSession = createSession(storage).session;
    const loaded = await loadedSession.load('slot-1');
    expect(loaded.state).toEqual(prepared);

    const replayEvents: GameEvent[] = [];
    for (const command of commands) {
      const result = await loadedSession.dispatch(command);
      expect(result.error, command.type).toBeUndefined();
      replayEvents.push(...result.events);
    }
    expect(loadedSession.getState()).toEqual(pureState);
    expect(loadedSession.getState().rng).toEqual(pureState.rng);
    expect(replayEvents).toEqual(pureEvents);
    expect(storage.getRaw('slot-1')).toBe(raw);
  });

  it('throws no error during stored envelope round-trip and preserves deterministic fields', async () => {
    const { session, storage } = createSession();
    session.newGame('round-trip-session');
    await session.dispatch({
      type: 'BUY_CANDY_STOCK',
      supplierId: interactionId('candy-wholesaler'),
      quantity: 1,
    });
    const saved = await session.save('slot-1');
    const exported = await session.exportSave('slot-1');
    const imported = await session.importSave(exported, 'slot-2');
    expect(imported.saveId).toBe(saved.envelope.saveId);
    expect(imported.slotId).toBe('slot-2');
    expect(imported.state).toEqual(saved.envelope.state);
    expect(storage.getRaw('slot-2')).toBeDefined();
  });
});
