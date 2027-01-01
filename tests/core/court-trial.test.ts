import { describe, expect, it } from 'vitest';
import {
  COMMAND_TYPES,
  DOMAIN_COMMAND_TYPES,
  GAME_EVENT_TYPES,
  channelId,
  cloneGameState,
  computeArgumentSuccessChance,
  createRngState,
  getActionTimeCostMinutes,
  nextRandom,
  shouldAutosave,
  transition,
  validateGameState,
  type Command,
  type ContentRegistry,
  type GameState,
} from '@core/index';
import {
  createTestRegistry,
  createTestState,
  findSeed,
  mutateState,
} from '../helpers/fixtures';

function makeJailed(
  seed = 'court-jailed',
  options: {
    content?: ContentRegistry;
    clock?: { day: number; minutes: number };
    money?: number;
    heat?: number;
    reputation?: number;
    releaseDay?: number;
    bailAmount?: number;
    trialUsed?: boolean;
  } = {},
): GameState {
  const content = options.content ?? createTestRegistry();
  return mutateState(createTestState(seed, content), (draft) => {
    draft.status = 'jailed';
    draft.clock = options.clock ?? { day: 1, minutes: 480 };
    draft.money = options.money ?? 150;
    draft.heat = options.heat ?? 10;
    draft.reputation = options.reputation ?? 0;
    draft.jail = {
      releaseDay: options.releaseDay ?? 2,
      bailAmount: options.bailAmount ?? 100,
      trialUsed: options.trialUsed ?? false,
    };
    delete draft.police.encounterId;
  });
}

function makeCourt(
  seed = 'court-state',
  options: {
    content?: ContentRegistry;
    round?: number;
    persuasion?: number;
    usedApproachIds?: string[];
    clock?: { day: number; minutes: number };
    money?: number;
    heat?: number;
    reputation?: number;
    releaseDay?: number;
    bailAmount?: number;
  } = {},
): GameState {
  const content = options.content ?? createTestRegistry();
  const trial = {
    round: options.round ?? 1,
    persuasion: options.persuasion ?? 0,
    usedApproachIds: options.usedApproachIds ?? [],
    releaseDay: options.releaseDay ?? 2,
    bailAmount: options.bailAmount ?? 100,
  };
  return mutateState(createTestState(seed, content), (draft) => {
    draft.status = 'court';
    draft.clock = options.clock ?? { day: 1, minutes: 480 };
    draft.money = options.money ?? 150;
    draft.heat = options.heat ?? 10;
    draft.reputation = options.reputation ?? 0;
    draft.trial = trial;
    delete draft.jail;
    delete draft.police.encounterId;
  });
}

function rngAfterDraws(seed: string, count: number): { s: number } {
  const rng = createRngState(seed);
  for (let i = 0; i < count; i += 1) nextRandom(rng);
  return rng;
}

function expectRejectedUnchanged(
  state: GameState,
  command: Command,
  content: ContentRegistry,
  expectedCode?: string,
): void {
  const snapshot = JSON.parse(JSON.stringify(state)) as GameState;
  const result = transition(state, command, { content });
  expect(result.error, `${command.type} should reject`).toBeDefined();
  if (expectedCode) expect(result.error?.code).toBe(expectedCode);
  expect(result.events).toEqual([]);
  expect(result.state).toEqual(snapshot);
  expect(state).toEqual(snapshot);
}

describe('court/trial catalogs and chance math', () => {
  it('registers trial commands, events, and argument time cost', () => {
    for (const type of ['REQUEST_TRIAL', 'PRESENT_ARGUMENT'] as const) {
      expect(COMMAND_TYPES).toContain(type);
      expect(DOMAIN_COMMAND_TYPES).toContain(type);
    }
    for (const type of [
      'TrialRequested',
      'TrialArgumentPresented',
      'TrialVerdictReached',
    ] as const) {
      expect(GAME_EVENT_TYPES).toContain(type);
    }
    const content = createTestRegistry();
    expect(getActionTimeCostMinutes('PRESENT_ARGUMENT', content.balance)).toBe(10);
  });

  it('scales reputation chance and clamps inputs', () => {
    const content = createTestRegistry();
    const witness = content.getTrialApproach('character-witness');
    expect(computeArgumentSuccessChance(witness, 0, 100)).toBeCloseTo(0.45);
    expect(computeArgumentSuccessChance(witness, 50, 100)).toBeCloseTo(0.65);
    expect(computeArgumentSuccessChance(witness, 100, 100)).toBeCloseTo(0.85);
    expect(computeArgumentSuccessChance(witness, 250, 100)).toBeCloseTo(0.85);
    expect(computeArgumentSuccessChance(witness, 50, 0)).toBeCloseTo(0.45);
    expect(
      computeArgumentSuccessChance(
        { successChance: 0.9, reputationSuccessBonus: 0.5 },
        100,
        100,
      ),
    ).toBe(1);
    expect(
      computeArgumentSuccessChance(
        { successChance: 0, reputationSuccessBonus: 0 },
        100,
        100,
      ),
    ).toBe(0);
  });
});

describe('REQUEST_TRIAL', () => {
  it('moves jailed terms into court trial state without clock or RNG changes', () => {
    const content = createTestRegistry();
    const state = makeJailed('request-trial');
    const result = transition(state, { type: 'REQUEST_TRIAL' }, { content });
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('court');
    expect(Object.prototype.hasOwnProperty.call(result.state, 'jail')).toBe(false);
    expect(result.state.trial).toEqual({
      round: 1,
      persuasion: 0,
      usedApproachIds: [],
      releaseDay: 2,
      bailAmount: 100,
    });
    expect(result.state.clock).toEqual(state.clock);
    expect(result.state.rng).toEqual(state.rng);
    expect(result.state.money).toBe(state.money);
    expect(result.events).toEqual([
      {
        type: 'TrialRequested',
        releaseDay: 2,
        bailAmount: 100,
        rounds: 3,
      },
    ]);
    expect(validateGameState(result.state, content)).toEqual([]);
  });

  it('rejects requests outside jail or with used/malformed jail terms unchanged', () => {
    const content = createTestRegistry();
    const jailed = makeJailed('request-invalid', { trialUsed: true });
    expectRejectedUnchanged(
      jailed,
      { type: 'REQUEST_TRIAL' },
      content,
      'TRIAL_ALREADY_USED',
    );

    expectRejectedUnchanged(
      createTestState('playing-request', content),
      { type: 'REQUEST_TRIAL' },
      content,
      'INVALID_STATUS',
    );

    const court = makeCourt('court-request');
    expectRejectedUnchanged(
      court,
      { type: 'REQUEST_TRIAL' },
      content,
      'INVALID_STATUS',
    );

    const encounter = mutateState(createTestState('encounter-request', content), (draft) => {
      draft.status = 'policeEncounter';
      draft.heat = 100;
      draft.police = { encounterId: 'encounter-1', nextEncounterSeq: 2 };
    });
    expectRejectedUnchanged(
      encounter,
      { type: 'REQUEST_TRIAL' },
      content,
      'INVALID_STATUS',
    );

    const missingJail = mutateState(makeJailed('missing-jail-request'), (draft) => {
      delete draft.jail;
    });
    expectRejectedUnchanged(
      missingJail,
      { type: 'REQUEST_TRIAL' },
      content,
      'INVALID_STATE',
    );

    const badFlag = mutateState(makeJailed('bad-flag-request'), (draft) => {
      (draft.jail as unknown as Record<string, unknown>).trialUsed = 'no';
    });
    expectRejectedUnchanged(
      badFlag,
      { type: 'REQUEST_TRIAL' },
      content,
      'INVALID_STATE',
    );
  });

  it('rejects a second request after a jailed verdict sets trialUsed', () => {
    const content = createTestRegistry();
    const found = findSeed((rolls) => rolls[0]! < 0.75, 1, 'trial-used');
    let state = makeCourt(found, {
      round: 3,
      persuasion: 0,
    });
    const verdict = transition(
      state,
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      { content },
    );
    expect(verdict.error).toBeUndefined();
    expect(verdict.state.status).toBe('jailed');
    expect(verdict.state.jail?.trialUsed).toBe(true);
    state = verdict.state;
    expectRejectedUnchanged(
      state,
      { type: 'REQUEST_TRIAL' },
      content,
      'TRIAL_ALREADY_USED',
    );
  });
});

describe('PRESENT_ARGUMENT rounds', () => {
  it('adds persuasion, records the approach, advances time, and consumes one RNG draw on success', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! < 0.75, 1, 'calm-success');
    const state = makeCourt(seed);
    const result = transition(
      state,
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      { content },
    );
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('court');
    expect(result.state.trial).toEqual({
      round: 2,
      persuasion: 1,
      usedApproachIds: ['calm-testimony'],
      releaseDay: 2,
      bailAmount: 100,
    });
    expect(result.state.rng).toEqual(rngAfterDraws(seed, 1));
    expect(result.state.clock).toEqual({ day: 1, minutes: 490 });
    expect(result.events).toEqual([
      {
        type: 'TrialArgumentPresented',
        approachId: 'calm-testimony',
        success: true,
        persuasionGained: 1,
        persuasion: 1,
        chance: 0.75,
      },
      {
        type: 'ClockAdvanced',
        minutes: 10,
        clock: { day: 1, minutes: 490 },
      },
    ]);
  });

  it('leaves persuasion unchanged and still advances on a failed argument', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! >= 0.75, 1, 'calm-fail');
    const state = makeCourt(seed);
    const result = transition(
      state,
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      { content },
    );
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('court');
    expect(result.state.trial).toMatchObject({
      round: 2,
      persuasion: 0,
      usedApproachIds: ['calm-testimony'],
    });
    expect(result.state.rng).toEqual(rngAfterDraws(seed, 1));
    expect(result.state.clock).toEqual({ day: 1, minutes: 490 });
    expect(result.events[0]).toEqual({
      type: 'TrialArgumentPresented',
      approachId: 'calm-testimony',
      success: false,
      persuasionGained: 0,
      persuasion: 0,
      chance: 0.75,
    });
  });

  it('uses reputation-scaled chance for both display and seeded roll comparison', () => {
    const content = createTestRegistry();
    const successSeed = findSeed(
      (rolls) => rolls[0]! >= 0.45 && rolls[0]! < 0.65,
      1,
      'rep-success',
    );
    const state = makeCourt(successSeed, { reputation: 50 });
    const result = transition(
      state,
      { type: 'PRESENT_ARGUMENT', approachId: 'character-witness' },
      { content },
    );
    expect(result.error).toBeUndefined();
    expect(result.events[0]).toMatchObject({
      type: 'TrialArgumentPresented',
      approachId: 'character-witness',
      success: true,
      chance: 0.65,
      persuasionGained: 1,
    });

    const failSeed = findSeed((rolls) => rolls[0]! >= 0.65, 1, 'rep-fail');
    const failed = transition(
      makeCourt(failSeed, { reputation: 50 }),
      { type: 'PRESENT_ARGUMENT', approachId: 'character-witness' },
      { content },
    );
    expect(failed.events[0]).toMatchObject({
      type: 'TrialArgumentPresented',
      approachId: 'character-witness',
      success: false,
      chance: 0.65,
    });
  });

  it('rejects invalid arguments with no state, clock, RNG, or event changes', () => {
    const content = createTestRegistry();
    const court = makeCourt('invalid-arg', {
      usedApproachIds: ['calm-testimony'],
      round: 2,
    });
    const cases: Array<[GameState, Command, string]> = [
      [
        createTestState('playing-arg', content),
        { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
        'INVALID_STATUS',
      ],
      [court, { type: 'PRESENT_ARGUMENT', approachId: 'ghost-approach' }, 'UNKNOWN_APPROACH'],
      [court, { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' }, 'APPROACH_ALREADY_USED'],
      [
        court,
        { type: 'PRESENT_ARGUMENT', approachId: 42 as unknown as string },
        'UNKNOWN_APPROACH',
      ],
      [
        mutateState(court, (draft) => {
          delete draft.trial;
        }),
        { type: 'PRESENT_ARGUMENT', approachId: 'character-witness' },
        'INVALID_STATE',
      ],
    ];
    for (const [state, command, code] of cases) {
      expectRejectedUnchanged(state, command, content, code);
    }

    expectRejectedUnchanged(
      makeJailed('jailed-arg'),
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      content,
      'INVALID_STATUS',
    );
  });

  it('rejects all non-court commands while in court unchanged', () => {
    const content = createTestRegistry();
    const court = makeCourt('court-gate');
    const commands: Command[] = [
      { type: 'PAY_BAIL' },
      { type: 'SERVE_JAIL_TIME' },
      { type: 'REQUEST_TRIAL' },
      { type: 'OFFER_BRIBE' },
      { type: 'ACCEPT_ARREST' },
      { type: 'BRIBE_POLICE' },
      { type: 'REST_OR_ADVANCE_TIME' },
      { type: 'TRAVEL_TO_DISTRICT', districtId: 'uptown' as never },
      { type: 'SYNC_PLAYER_TRANSFORM', x: 1, y: 2, facing: 'down' },
      { type: 'SET_PLAYER_FACING', facing: 'down' },
    ];
    for (const command of commands) {
      expectRejectedUnchanged(court, command, content, 'INVALID_STATUS');
    }
  });

  it('never applies passive heat decay to court arguments even across an hour boundary', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! < 0.75, 1, 'court-no-decay');
    const state = makeCourt(seed, {
      clock: { day: 1, minutes: 1435 },
      heat: 10,
      round: 1,
    });
    const result = transition(
      state,
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      { content },
    );
    expect(result.error).toBeUndefined();
    expect(result.state.clock).toEqual({ day: 2, minutes: 5 });
    expect(result.state.heat).toBe(10);
    expect(result.events.map((event) => event.type)).toEqual([
      'TrialArgumentPresented',
      'ClockAdvanced',
    ]);
  });
});

describe('trial verdicts', () => {
  it('dismisses the case at persuasionToDismiss and returns to playing', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! < 0.75, 1, 'dismiss');
    const state = makeCourt(seed, {
      round: 3,
      persuasion: 3,
      usedApproachIds: ['character-witness', 'procedural-motion'],
    });
    const result = transition(
      state,
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      { content },
    );
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('playing');
    expect(Object.prototype.hasOwnProperty.call(result.state, 'trial')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(result.state, 'jail')).toBe(false);
    expect(result.events.map((event) => event.type)).toEqual([
      'TrialArgumentPresented',
      'TrialVerdictReached',
      'ClockAdvanced',
    ]);
    const verdict = result.events[1]!;
    expect(verdict).toMatchObject({
      type: 'TrialVerdictReached',
      verdict: 'dismissed',
      persuasion: 4,
    });
    expect('releaseDay' in verdict).toBe(false);
    expect('bailAmount' in verdict).toBe(false);
    expect((verdict as { message: string }).message.length).toBeGreaterThan(0);
    expect(shouldAutosave(state, result, { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' })).toBe(false);
    expect(validateGameState(result.state, content)).toEqual([]);
  });

  it('reduces bail by floor percent at persuasionToReduce and marks the trial used', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! < 0.75, 1, 'reduce');
    const state = makeCourt(seed, {
      round: 3,
      persuasion: 1,
      usedApproachIds: ['character-witness', 'procedural-motion'],
      bailAmount: 101,
    });
    const result = transition(
      state,
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      { content },
    );
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('jailed');
    expect(Object.prototype.hasOwnProperty.call(result.state, 'trial')).toBe(false);
    expect(result.state.jail).toEqual({
      releaseDay: 2,
      bailAmount: 51,
      trialUsed: true,
    });
    expect(result.events[1]).toMatchObject({
      type: 'TrialVerdictReached',
      verdict: 'reduced',
      persuasion: 2,
      releaseDay: 2,
      bailAmount: 51,
    });
    expect(validateGameState(result.state, content)).toEqual([]);
  });

  it('upholds original terms at persuasion 1', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! < 0.75, 1, 'uphold');
    const state = makeCourt(seed, {
      round: 3,
      persuasion: 0,
      usedApproachIds: ['character-witness', 'procedural-motion'],
    });
    const result = transition(
      state,
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      { content },
    );
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('jailed');
    expect(result.state.jail).toEqual({
      releaseDay: 2,
      bailAmount: 100,
      trialUsed: true,
    });
    expect(result.events[1]).toMatchObject({
      type: 'TrialVerdictReached',
      verdict: 'upheld',
      persuasion: 1,
      releaseDay: 2,
      bailAmount: 100,
    });
    expect(validateGameState(result.state, content)).toEqual([]);
  });

  it('imposes contempt with extra sentence day and ceil bail increase at persuasion 0', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! >= 0.75, 1, 'contempt');
    const state = makeCourt(seed, {
      round: 3,
      persuasion: 0,
      usedApproachIds: ['character-witness', 'procedural-motion'],
      bailAmount: 101,
    });
    const result = transition(
      state,
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      { content },
    );
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('jailed');
    expect(result.state.jail).toEqual({
      releaseDay: 3,
      bailAmount: 127,
      trialUsed: true,
    });
    expect(result.events[1]).toMatchObject({
      type: 'TrialVerdictReached',
      verdict: 'contempt',
      persuasion: 0,
      releaseDay: 3,
      bailAmount: 127,
    });
    expect(validateGameState(result.state, content)).toEqual([]);
  });

  it('clamps releaseDay to clock.day on a jailed verdict that crosses the release day', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! < 0.75, 1, 'clamp-release');
    const state = makeCourt(seed, {
      round: 3,
      persuasion: 0,
      usedApproachIds: ['character-witness', 'procedural-motion'],
      clock: { day: 2, minutes: 1435 },
      releaseDay: 2,
    });
    const result = transition(
      state,
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      { content },
    );
    expect(result.error).toBeUndefined();
    expect(result.state.clock).toEqual({ day: 3, minutes: 5 });
    expect(result.state.status).toBe('jailed');
    expect(result.state.jail).toEqual({
      releaseDay: 3,
      bailAmount: 100,
      trialUsed: true,
    });
    expect(validateGameState(result.state, content)).toEqual([]);
  });

  it('applies day-rollover upkeep but no decay when a dismissal crosses midnight', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! < 0.75, 1, 'dismiss-midnight');
    const home = channelId('home');
    const state = makeCourt(seed, {
      round: 3,
      persuasion: 3,
      usedApproachIds: ['character-witness', 'procedural-motion'],
      clock: { day: 1, minutes: 1435 },
      money: 150,
      heat: 10,
    });
    state.channels[home]!.unlocked = true;
    const result = transition(
      state,
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      { content },
    );
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('playing');
    expect(result.state.clock).toEqual({ day: 2, minutes: 5 });
    expect(result.state.money).toBe(140);
    expect(result.state.heat).toBe(10);
    expect(result.events.map((event) => event.type)).toEqual([
      'TrialArgumentPresented',
      'TrialVerdictReached',
      'ClockAdvanced',
      'UpkeepCharged',
      'MoneyChanged',
    ]);
    expect(
      shouldAutosave(state, result, {
        type: 'PRESENT_ARGUMENT',
        approachId: 'calm-testimony',
      }),
    ).toBe(true);
  });

  it('skips upkeep and autosave when a jailed verdict crosses midnight', () => {
    const content = createTestRegistry();
    const seed = findSeed((rolls) => rolls[0]! < 0.75, 1, 'uphold-midnight');
    const home = channelId('home');
    const state = makeCourt(seed, {
      round: 3,
      persuasion: 0,
      usedApproachIds: ['character-witness', 'procedural-motion'],
      clock: { day: 1, minutes: 1435 },
      money: 150,
      heat: 10,
    });
    state.channels[home]!.unlocked = true;
    const result = transition(
      state,
      { type: 'PRESENT_ARGUMENT', approachId: 'calm-testimony' },
      { content },
    );
    expect(result.error).toBeUndefined();
    expect(result.state.status).toBe('jailed');
    expect(result.state.money).toBe(150);
    expect(result.state.heat).toBe(10);
    expect(result.events.map((event) => event.type)).toEqual([
      'TrialArgumentPresented',
      'TrialVerdictReached',
      'ClockAdvanced',
    ]);
    expect(
      shouldAutosave(state, result, {
        type: 'PRESENT_ARGUMENT',
        approachId: 'calm-testimony',
      }),
    ).toBe(false);
  });
});

describe('court/trial state invariants', () => {
  it('accepts valid court state and clones trial immutably', () => {
    const content = createTestRegistry();
    const court = makeCourt('valid-court', {
      round: 2,
      persuasion: 1,
      usedApproachIds: ['calm-testimony'],
    });
    expect(validateGameState(court, content)).toEqual([]);
    const clone = cloneGameState(court);
    expect(clone.trial).toEqual(court.trial);
    expect(clone.trial).not.toBe(court.trial);
    expect(clone.trial!.usedApproachIds).not.toBe(court.trial!.usedApproachIds);
  });

  it('rejects missing, stray, and malformed trial/jail trialUsed fields', () => {
    const content = createTestRegistry();
    const court = makeCourt('invalid-court', {
      round: 2,
      usedApproachIds: ['calm-testimony'],
    });

    const missingTrial = mutateState(court, (draft) => {
      delete draft.trial;
    });
    expect(validateGameState(missingTrial, content).join('\n')).toMatch(
      /trial must be set while status is court/,
    );

    const strayTrial = mutateState(createTestState('stray-trial', content), (draft) => {
      draft.trial = {
        round: 1,
        persuasion: 0,
        usedApproachIds: [],
        releaseDay: 2,
        bailAmount: 100,
      };
    });
    expect(validateGameState(strayTrial, content).join('\n')).toMatch(
      /trial must be absent unless status is court/,
    );

    const bothJailAndTrial = mutateState(court, (draft) => {
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
    });
    const bothIssues = validateGameState(bothJailAndTrial, content).join('\n');
    expect(bothIssues).toMatch(/jail must be absent unless status is jailed/);

    const malformedCases: Array<[string, (draft: GameState) => void, RegExp]> = [
      ['non-object trial', (draft) => { (draft as unknown as Record<string, unknown>).trial = 'bad'; }, /trial must be an object/],
      ['round zero', (draft) => { draft.trial!.round = 0; }, /trial\.round/],
      ['round too high', (draft) => { draft.trial!.round = 4; }, /trial\.round/],
      ['fractional round', (draft) => { draft.trial!.round = 1.5; }, /trial\.round/],
      ['negative persuasion', (draft) => { draft.trial!.persuasion = -1; }, /trial\.persuasion/],
      ['fractional persuasion', (draft) => { draft.trial!.persuasion = 1.5; }, /trial\.persuasion/],
      ['missing releaseDay', (draft) => { delete (draft.trial as unknown as Record<string, unknown>).releaseDay; }, /trial\.releaseDay/],
      ['negative bail', (draft) => { draft.trial!.bailAmount = -1; }, /trial\.bailAmount/],
      ['non-array used ids', (draft) => { (draft.trial as unknown as Record<string, unknown>).usedApproachIds = 'bad'; }, /trial\.usedApproachIds must be an array/],
      ['unknown used approach', (draft) => { draft.trial!.usedApproachIds = ['ghost-approach']; }, /unknown trial approach 'ghost-approach'/],
      ['duplicate used approach', (draft) => {
        draft.trial!.round = 3;
        draft.trial!.usedApproachIds = ['calm-testimony', 'calm-testimony'];
      }, /duplicates trial approach 'calm-testimony'/],
      ['wrong used count', (draft) => {
        draft.trial!.round = 3;
        draft.trial!.usedApproachIds = ['calm-testimony'];
      }, /usedApproachIds must contain 2 entries/],
      ['empty used approach id', (draft) => { draft.trial!.usedApproachIds = ['']; }, /usedApproachIds\[0\] must be a nonempty string/],
    ];
    for (const [label, mutate, pattern] of malformedCases) {
      const mutated = mutateState(court, mutate);
      const issues = validateGameState(mutated, content).join('\n');
      expect(issues, label).toMatch(pattern);
    }

    const jailedMissingFlag = mutateState(makeJailed('jail-flag-missing'), (draft) => {
      delete (draft.jail as unknown as Record<string, unknown>).trialUsed;
    });
    expect(validateGameState(jailedMissingFlag, content).join('\n')).toMatch(
      /jail\.trialUsed must be a boolean/,
    );
    const jailedBadFlag = mutateState(makeJailed('jail-flag-bad'), (draft) => {
      (draft.jail as unknown as Record<string, unknown>).trialUsed = 1;
    });
    expect(validateGameState(jailedBadFlag, content).join('\n')).toMatch(
      /jail\.trialUsed must be a boolean/,
    );
  });
});
