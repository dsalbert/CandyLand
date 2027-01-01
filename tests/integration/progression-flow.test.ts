import { describe, expect, it } from 'vitest';
import {
  GameSession,
  calculateSkillSuccessBonus,
  channelId,
  computeSalePreview,
  itemId,
  npcId,
  serializeEnvelope,
  skillId,
  type Command,
  type GameEvent,
  type GameState,
} from '@core/index';
import { selectSkillsView } from '@ui/selectors/skill-selectors';
import { InMemorySaveStorage } from '@platform/index';
import {
  FakeClock,
  SequenceIdGenerator,
  createTestRegistry,
  createTestState,
  makeEnvelope,
  mutateState,
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const street = channelId('street');
const mara = npcId('mara');
const smoothTalker = skillId('smooth-talker');
const coldReader = skillId('cold-reader');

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

const sellOne: Command = {
  type: 'SELL_CANDY',
  candyId: candy,
  channelId: street,
  npcId: mara,
  quantity: 1,
};

describe('progression integration flows', () => {
  it('levels up on a sale, learns a skill, persists it through save/load, and updates preview', async () => {
    const content = createTestRegistry();
    const { session, storage } = createSession();
    const prepared = mutateState(createTestState('candyland', content), (draft) => {
      draft.player.xp = 90;
    });
    storage.setRaw(
      'slot-1',
      serializeEnvelope(makeEnvelope(prepared, { slotId: 'slot-1' })),
    );
    await session.load('slot-1');

    const sold = await session.dispatch(sellOne);
    expect(sold.error).toBeUndefined();
    expect(sold.state.player).toMatchObject({
      level: 2,
      xp: 10,
      skillPoints: 1,
    });
    expect(sold.events).toEqual(
      expect.arrayContaining([
        { type: 'XpGained', amount: 20, xp: 10, level: 2 },
        { type: 'LevelUp', level: 2, skillPoints: 1 },
      ]),
    );

    const learned = await session.dispatch({
      type: 'LEARN_SKILL',
      skillId: smoothTalker,
    });
    expect(learned.error).toBeUndefined();
    expect(learned.state.player).toMatchObject({
      level: 2,
      xp: 10,
      skillPoints: 0,
      skills: { [smoothTalker]: 1 },
    });
    expect(learned.state.clock).toEqual({ day: 1, minutes: 505 });
    expect(learned.state.rng).toEqual(sold.state.rng);
    expect(learned.events).toEqual([
      {
        type: 'SkillLearned',
        skillId: smoothTalker,
        rank: 1,
        skillPoints: 0,
      },
      {
        type: 'ClockAdvanced',
        minutes: 15,
        clock: { day: 1, minutes: 505 },
      },
    ]);

    const saved = await session.save('slot-1');
    expect(saved.envelope.schemaVersion).toBe(6);
    expect(saved.envelope.contentVersion).toBe('1.7.0');
    const loader = createSession(storage);
    const loaded = await loader.session.load('slot-1');
    expect(loaded.state).toEqual(learned.state);
    expect(loaded.state.player).toMatchObject({
      level: 2,
      xp: 10,
      skillPoints: 0,
      skills: { [smoothTalker]: 1 },
    });
    expect(loaded.state.clock).toEqual({ day: 1, minutes: 505 });
    expect(loaded.state.rng).toEqual(learned.state.rng);

    const preview = computeSalePreview(
      loaded.state,
      {
        candyId: candy,
        channelId: street,
        npcId: mara,
        quantity: 1,
      },
      content,
    );
    expect(preview.skillBonus).toBeCloseTo(0.03, 10);
    expect(calculateSkillSuccessBonus(loaded.state.player.skills, content)).toBeCloseTo(
      0.03,
      10,
    );
    expect(selectSkillsView(loaded.state, content).skills[0]).toMatchObject({
      id: smoothTalker,
      rank: 1,
      maxRank: 5,
      canLearn: false,
      unavailableReason: 'No skill points available.',
    });
  });

  it('autosaves when learning a skill crosses into the next day', async () => {
    const content = createTestRegistry();
    const { session, storage } = createSession();
    const prepared = mutateState(createTestState('learn-midnight', content), (draft) => {
      draft.player.level = 2;
      draft.player.skillPoints = 1;
      draft.clock = { day: 1, minutes: 1435 };
    });
    const manualRaw = serializeEnvelope(makeEnvelope(prepared, { slotId: 'slot-1' }));
    storage.setRaw('slot-1', manualRaw);
    await session.load('slot-1');

    const learned = await session.dispatch({
      type: 'LEARN_SKILL',
      skillId: coldReader,
    });
    expect(learned.error).toBeUndefined();
    expect(learned.state.clock).toEqual({ day: 2, minutes: 10 });
    const autosave = await storage.read('autosave');
    expect(autosave?.state).toEqual(learned.state);
    expect(autosave?.state.player.skills[coldReader]).toBe(1);
    expect(storage.getRaw('slot-1')).toBe(manualRaw);
  });

  it('rejects invalid learn commands without changing state, clock, RNG, or autosave', async () => {
    const { session, storage } = createSession();
    session.newGame('candyland');
    const snapshot = JSON.parse(JSON.stringify(session.getState())) as GameState;

    for (const command of [
      { type: 'LEARN_SKILL', skillId: smoothTalker },
      { type: 'LEARN_SKILL', skillId: skillId('ghost-skill') },
    ] satisfies Command[]) {
      const result = await session.dispatch(command);
      expect(result.error).toBeDefined();
      expect(result.events).toEqual([]);
      expect(session.getState()).toEqual(snapshot);
      expect(session.getState().rng).toEqual(snapshot.rng);
      expect(session.getState().clock).toEqual(snapshot.clock);
      expect(await storage.read('autosave')).toBeNull();
    }
  });

  it('replays identical progression state and events after loading mid-sequence', async () => {
    const content = createTestRegistry();
    const prepared = mutateState(createTestState('candyland', content), (draft) => {
      draft.player.level = 2;
      draft.player.skillPoints = 1;
    });
    const storage = new InMemorySaveStorage();
    storage.setRaw(
      'slot-1',
      serializeEnvelope(makeEnvelope(prepared, { slotId: 'slot-1' })),
    );
    const { session } = createSession(storage);
    await session.load('slot-1');

    const preCommands: Command[] = [
      sellOne,
      { type: 'LEARN_SKILL', skillId: smoothTalker },
    ];
    for (const command of preCommands) {
      const result = await session.dispatch(command);
      expect(result.error).toBeUndefined();
    }
    await session.save('slot-1');
    const savedState = JSON.parse(JSON.stringify(session.getState())) as GameState;

    const loader = createSession(storage);
    const loaded = await loader.session.load('slot-1');
    expect(loaded.state).toEqual(savedState);

    const postCommands: Command[] = [
      sellOne,
      { type: 'LEARN_SKILL', skillId: coldReader },
      { type: 'LEARN_SKILL', skillId: smoothTalker },
    ];
    const run = async (
      target: GameSession,
    ): Promise<{ state: GameState; events: GameEvent[]; errors: Array<string | undefined> }> => {
      const events: GameEvent[] = [];
      const errors: Array<string | undefined> = [];
      for (const command of postCommands) {
        const result = await target.dispatch(command);
        events.push(...result.events);
        errors.push(result.error?.code);
      }
      return { state: target.getState(), events, errors };
    };

    const original = await run(session);
    const resumed = await run(loader.session);
    expect(original.state).toEqual(resumed.state);
    expect(original.events).toEqual(resumed.events);
    expect(original.errors).toEqual(resumed.errors);
    expect(original.errors[1]).toBe('NO_SKILL_POINTS');
    expect(original.state.player.skills[smoothTalker]).toBe(1);
    expect(original.state.rng).toEqual(resumed.state.rng);
  });

  it('rejects loaded progression with unknown skills or out-of-range ranks', async () => {
    const content = createTestRegistry();
    const base = createTestState('bad-progression', content);
    const unknownSkill = mutateState(base, (draft) => {
      draft.player.skills['ghost-skill' as never] = 1;
    });
    const excessiveRank = mutateState(base, (draft) => {
      draft.player.skills[coldReader] = 4;
    });
    const overflowingXp = mutateState(base, (draft) => {
      draft.player.level = 1;
      draft.player.xp = 100;
    });
    const cases: Array<{ state: GameState; pattern: RegExp }> = [
      { state: unknownSkill, pattern: /unknown skill 'ghost-skill'/ },
      { state: excessiveRank, pattern: /player\.skills\.cold-reader.*0\.\.3/ },
      { state: overflowingXp, pattern: /player\.xp must be less than 100 for level 1/ },
    ];
    for (const testCase of cases) {
      const storage = new InMemorySaveStorage();
      storage.setRaw(
        'slot-1',
        serializeEnvelope(makeEnvelope(testCase.state, { slotId: 'slot-1' })),
      );
      const { session } = createSession(storage);
      session.newGame('active-state');
      const activeSnapshot = JSON.parse(JSON.stringify(session.getState()));
      await expect(session.load('slot-1')).rejects.toThrow(testCase.pattern);
      expect(session.getState()).toEqual(activeSnapshot);
    }
  });
});
