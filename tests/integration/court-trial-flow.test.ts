import { describe, expect, it } from 'vitest';
import {
  GameSession,
  createRngState,
  nextRandom,
  serializeEnvelope,
  validateGameState,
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

async function seedSessionAtState(
  session: GameSession,
  storage: InMemorySaveStorage,
  state: GameState,
  slotId: 'slot-1' = 'slot-1',
): Promise<string> {
  const raw = serializeEnvelope(makeEnvelope(state, { slotId }));
  storage.setRaw(slotId, raw);
  await session.load(slotId);
  return raw;
}

function rngAfterDraws(seed: string, count: number): { s: number } {
  const rng = createRngState(seed);
  for (let i = 0; i < count; i += 1) nextRandom(rng);
  return rng;
}

function makeJailed(
  seed: string,
  content = createTestRegistry(),
  overrides: { releaseDay?: number; bailAmount?: number } = {},
): GameState {
  return mutateState(createTestState(seed, content), (draft) => {
    draft.status = 'jailed';
    draft.clock = { day: 1, minutes: 480 };
    draft.money = 150;
    draft.heat = 10;
    draft.reputation = 0;
    draft.jail = {
      releaseDay: overrides.releaseDay ?? 2,
      bailAmount: overrides.bailAmount ?? 100,
      trialUsed: false,
    };
    delete draft.police.encounterId;
  });
}

const DISMISS_COMMANDS: Command[] = [
  { type: 'REQUEST_TRIAL' },
  { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
  { type: 'PRESENT_ARGUMENT', approachId: 'character-witness' },
  { type: 'PRESENT_ARGUMENT', approachId: 'procedural-motion' },
];

describe('court and trial integration flows', () => {
  it('requests a trial from jail, plays to dismissal, blocks manual saves, and replays after load', async () => {
    const content = createTestRegistry();
    const seed = findSeed(
      (rolls) =>
        rolls[0]! < 0.75 && rolls[1]! < 0.45 && rolls[2]! < 0.35,
      3,
      'court-flow-dismiss',
    );
    const prepared = makeJailed(seed, content);
    const first = createSession();
    const rawManual = await seedSessionAtState(first.session, first.storage, prepared);

    const requested = await first.session.dispatch({ type: 'REQUEST_TRIAL' });
    expect(requested.error).toBeUndefined();
    expect(requested.state.status).toBe('court');
    expect(requested.state.trial).toEqual({
      round: 1,
      persuasion: 0,
      usedApproachIds: [],
      releaseDay: 2,
      bailAmount: 100,
    });
    expect(requested.state.jail).toBeUndefined();
    expect(requested.events).toEqual([
      { type: 'TrialRequested', releaseDay: 2, bailAmount: 100, rounds: 3 },
    ]);
    expect(requested.state.clock).toEqual({ day: 1, minutes: 480 });
    expect(requested.state.rng).toEqual(prepared.rng);
    expect(first.session.canSave()).toBe(false);
    await expect(first.session.save('slot-2')).rejects.toMatchObject({
      code: 'not-saveable',
    });

    const calm = await first.session.dispatch({
      type: 'PRESENT_ARGUMENT',
      approachId: 'calm-testimony',
    });
    expect(calm.error).toBeUndefined();
    expect(calm.state.status).toBe('court');
    expect(calm.state.trial).toMatchObject({
      round: 2,
      persuasion: 1,
      usedApproachIds: ['calm-testimony'],
    });
    expect(calm.events.map((event) => event.type)).toEqual([
      'TrialArgumentPresented',
      'ClockAdvanced',
    ]);
    await expect(first.session.save('slot-2')).rejects.toMatchObject({
      code: 'not-saveable',
    });

    const witness = await first.session.dispatch({
      type: 'PRESENT_ARGUMENT',
      approachId: 'character-witness',
    });
    expect(witness.error).toBeUndefined();
    expect(witness.state.status).toBe('court');
    expect(witness.state.trial).toMatchObject({
      round: 3,
      persuasion: 2,
      usedApproachIds: ['calm-testimony', 'character-witness'],
    });
    expect(witness.events.map((event) => event.type)).toEqual([
      'TrialArgumentPresented',
      'ClockAdvanced',
    ]);

    const verdict = await first.session.dispatch({
      type: 'PRESENT_ARGUMENT',
      approachId: 'procedural-motion',
    });
    expect(verdict.error).toBeUndefined();
    expect(verdict.state.status).toBe('playing');
    expect(verdict.state.trial).toBeUndefined();
    expect(verdict.state.jail).toBeUndefined();
    expect(verdict.state.clock).toEqual({ day: 1, minutes: 510 });
    expect(verdict.state.money).toBe(150);
    expect(verdict.state.heat).toBe(10);
    expect(verdict.state.rng).toEqual(rngAfterDraws(seed, 3));
    expect(verdict.events.map((event) => event.type)).toEqual([
      'TrialArgumentPresented',
      'TrialVerdictReached',
      'ClockAdvanced',
    ]);
    expect(verdict.events[1]).toMatchObject({
      type: 'TrialVerdictReached',
      verdict: 'dismissed',
      persuasion: 4,
    });
    expect(validateGameState(verdict.state, content)).toEqual([]);
    expect(await first.storage.read('autosave')).toBeNull();
    expect(first.storage.getRaw('slot-1')).toBe(rawManual);

    const replay = createSession(first.storage);
    const loaded = await replay.session.load('slot-1');
    expect(loaded.state).toEqual(prepared);
    const replayEvents: GameEvent[] = [];
    for (const command of DISMISS_COMMANDS) {
      const result = await replay.session.dispatch(command);
      expect(result.error, command.type).toBeUndefined();
      replayEvents.push(...result.events);
    }
    expect(replay.session.getState()).toEqual(verdict.state);
    expect(replayEvents).toEqual([
      requested.events[0]!,
      ...calm.events,
      ...witness.events,
      ...verdict.events,
    ]);
    expect(first.storage.getRaw('slot-1')).toBe(rawManual);
  });

  it('returns a reduced-bail verdict to jail with trialUsed, rejects a second trial, and pays the reduced bail', async () => {
    const content = createTestRegistry();
    const seed = findSeed(
      (rolls) =>
        rolls[0]! < 0.75 && rolls[1]! < 0.45 && rolls[2]! >= 0.35,
      3,
      'court-flow-reduced',
    );
    const prepared = makeJailed(seed, content, {
      releaseDay: 2,
      bailAmount: 100,
    });
    const { session, storage } = createSession();
    const rawManual = await seedSessionAtState(session, storage, prepared);

    expect((await session.dispatch({ type: 'REQUEST_TRIAL' })).error).toBeUndefined();
    expect(
      (
        await session.dispatch({
          type: 'PRESENT_ARGUMENT',
          approachId: 'calm-testimony',
        })
      ).error,
    ).toBeUndefined();
    expect(
      (
        await session.dispatch({
          type: 'PRESENT_ARGUMENT',
          approachId: 'character-witness',
        })
      ).error,
    ).toBeUndefined();

    const verdict = await session.dispatch({
      type: 'PRESENT_ARGUMENT',
      approachId: 'procedural-motion',
    });
    expect(verdict.error).toBeUndefined();
    expect(verdict.state.status).toBe('jailed');
    expect(verdict.state.trial).toBeUndefined();
    expect(verdict.state.jail).toEqual({
      releaseDay: 2,
      bailAmount: 50,
      trialUsed: true,
    });
    expect(verdict.state.clock).toEqual({ day: 1, minutes: 510 });
    expect(verdict.state.rng).toEqual(rngAfterDraws(seed, 3));
    expect(verdict.events.map((event) => event.type)).toEqual([
      'TrialArgumentPresented',
      'TrialVerdictReached',
      'ClockAdvanced',
    ]);
    expect(verdict.events[1]).toMatchObject({
      type: 'TrialVerdictReached',
      verdict: 'reduced',
      persuasion: 2,
      releaseDay: 2,
      bailAmount: 50,
    });
    expect(validateGameState(verdict.state, content)).toEqual([]);
    expect(session.canSave()).toBe(false);
    expect(await storage.read('autosave')).toBeNull();

    const beforeRetry = JSON.parse(JSON.stringify(verdict.state)) as GameState;
    const retry = await session.dispatch({ type: 'REQUEST_TRIAL' });
    expect(retry.error?.code).toBe('TRIAL_ALREADY_USED');
    expect(retry.events).toEqual([]);
    expect(retry.state).toEqual(beforeRetry);
    expect(session.getState()).toEqual(beforeRetry);

    const bail = await session.dispatch({ type: 'PAY_BAIL' });
    expect(bail.error).toBeUndefined();
    expect(bail.state.status).toBe('playing');
    expect(bail.state.jail).toBeUndefined();
    expect(bail.state.money).toBe(100);
    expect(bail.state.clock).toEqual({ day: 1, minutes: 520 });
    expect(bail.state.rng).toEqual(rngAfterDraws(seed, 3));
    expect(bail.events.map((event) => event.type)).toEqual([
      'BailPaid',
      'MoneyChanged',
      'ClockAdvanced',
    ]);
    expect(await storage.read('autosave')).toBeNull();
    expect(storage.getRaw('slot-1')).toBe(rawManual);
  });
});
