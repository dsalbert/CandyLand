import { describe, expect, it } from 'vitest';
import {
  COMMAND_TYPES,
  ContentRegistry,
  DOMAIN_COMMAND_TYPES,
  GAME_EVENT_TYPES,
  applyXpGain,
  calculateSkillSuccessBonus,
  channelId,
  computeSalePreview,
  getActionTimeCostMinutes,
  getXpToNextLevel,
  itemId,
  learnSkillHandler,
  nextRandom,
  npcId,
  shouldAutosave,
  type LearnSkillCommand,
  type SellCandyCommand,
  type SkillId,
} from '@core/index';
import {
  advance,
  cloneDataset,
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

const candy = itemId('sour-strawberry');
const street = channelId('street');
const mara = npcId('mara');
const smoothTalker = 'smooth-talker' as SkillId;
const coldReader = 'cold-reader' as SkillId;

function sell(quantity = 1): SellCandyCommand {
  return {
    type: 'SELL_CANDY',
    candyId: candy,
    channelId: street,
    npcId: mara,
    quantity,
  };
}

function learn(skillId: SkillId): LearnSkillCommand {
  return { type: 'LEARN_SKILL', skillId };
}

function nextRng(state: { rng: { s: number } }): number {
  const copy = { s: state.rng.s };
  return nextRandom(copy);
}

describe('progression helpers and catalogs', () => {
  it('computes per-level XP thresholds and validates inputs', () => {
    expect(getXpToNextLevel(1, 100)).toBe(100);
    expect(getXpToNextLevel(2, 100)).toBe(200);
    expect(getXpToNextLevel(3, 100)).toBe(300);
    expect(() => getXpToNextLevel(0, 100)).toThrow();
    expect(() => getXpToNextLevel(1.5, 100)).toThrow();
    expect(() => getXpToNextLevel(1, 0)).toThrow();
    expect(() => getXpToNextLevel(1, 1.5)).toThrow();
  });

  it('applies XP with remainder carry and multiple level-ups without mutation', () => {
    expect(applyXpGain({ level: 1, xp: 0, skillPoints: 0 }, 20, 100)).toEqual({
      level: 1,
      xp: 20,
      skillPoints: 0,
      levelsGained: 0,
    });
    expect(applyXpGain({ level: 1, xp: 90, skillPoints: 0 }, 20, 100)).toEqual({
      level: 2,
      xp: 10,
      skillPoints: 1,
      levelsGained: 1,
    });
    expect(applyXpGain({ level: 1, xp: 0, skillPoints: 0 }, 350, 100)).toEqual({
      level: 3,
      xp: 50,
      skillPoints: 2,
      levelsGained: 2,
    });
    expect(applyXpGain({ level: 2, xp: 190, skillPoints: 1 }, 310, 100)).toEqual({
      level: 4,
      xp: 0,
      skillPoints: 3,
      levelsGained: 2,
    });

    const player = { level: 1, xp: 90, skillPoints: 0 };
    applyXpGain(player, 20, 100);
    expect(player).toEqual({ level: 1, xp: 90, skillPoints: 0 });

    expect(() => applyXpGain({ level: 1, xp: 0, skillPoints: 0 }, -1, 100)).toThrow();
    expect(() => applyXpGain({ level: 1, xp: 0, skillPoints: 0 }, 1.5, 100)).toThrow();
    expect(() => applyXpGain({ level: 1, xp: 0, skillPoints: 0 }, 10, 0)).toThrow();
  });

  it('registers progression commands/events and learning time cost', () => {
    expect(COMMAND_TYPES).toContain('LEARN_SKILL');
    expect(DOMAIN_COMMAND_TYPES).toContain('LEARN_SKILL');
    expect(GAME_EVENT_TYPES).toEqual(
      expect.arrayContaining(['XpGained', 'LevelUp', 'SkillLearned']),
    );
    const content = createTestRegistry();
    expect(getActionTimeCostMinutes('LEARN_SKILL', content.balance)).toBe(15);
  });
});

describe('sale XP awards and level-ups', () => {
  it('awards flat XP on a successful sale and emits XpGained before clock', () => {
    const content = createTestRegistry();
    const state = createTestState('candyland', content);
    const result = advance(state, sell(), content);
    expect(result.error).toBeUndefined();
    expect(result.state.player).toMatchObject({
      level: 1,
      xp: 20,
      skillPoints: 0,
    });
    const rngAfterOneSale = { s: state.rng.s };
    nextRandom(rngAfterOneSale);
    expect(result.state.rng).toEqual(rngAfterOneSale);
    expect(result.events.map((event) => event.type)).toEqual([
      'SaleCompleted',
      'InventoryChanged',
      'MoneyChanged',
      'HeatChanged',
      'XpGained',
      'ClockAdvanced',
    ]);
    expect(result.events).toContainEqual({
      type: 'XpGained',
      amount: 20,
      xp: 20,
      level: 1,
    });
  });

  it('awards flat per-sale XP for a bulk sale, not per unit', () => {
    const content = createTestRegistry();
    const state = createTestState('candyland', content);
    const result = advance(state, sell(10), content);
    expect(result.error).toBeUndefined();
    expect(result.state.player.xp).toBe(20);
    expect(result.state.player.level).toBe(1);
  });

  it('awards no XP or progression events on a rejected sale', () => {
    const content = createTestRegistry();
    const state = createTestState('lucky', content);
    const result = advance(state, sell(), content);
    expect(result.error).toBeUndefined();
    expect(result.state.player).toMatchObject({
      level: 1,
      xp: 0,
      skillPoints: 0,
    });
    expect(result.events.map((event) => event.type)).not.toContain('XpGained');
    expect(result.events.map((event) => event.type)).not.toContain('LevelUp');
  });

  it('levels up with remainder and emits LevelUp with skill points', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('candyland', content), (draft) => {
      draft.player.xp = 90;
    });
    const result = advance(state, sell(), content);
    expect(result.error).toBeUndefined();
    expect(result.state.player).toMatchObject({
      level: 2,
      xp: 10,
      skillPoints: 1,
    });
    expect(result.events).toContainEqual({
      type: 'XpGained',
      amount: 20,
      xp: 10,
      level: 2,
    });
    expect(result.events).toContainEqual({
      type: 'LevelUp',
      level: 2,
      skillPoints: 1,
    });
  });

  it('handles multiple level-ups from one sale and zero-XP configuration', () => {
    const dataset = cloneDataset();
    dataset.balance.xpPerSuccessfulSale = 350;
    dataset.balance.xpPerLevel = 100;
    const multiContent = new ContentRegistry(dataset);
    const multi = advance(createTestState('candyland', multiContent), sell(), multiContent);
    expect(multi.error).toBeUndefined();
    expect(multi.state.player).toMatchObject({
      level: 3,
      xp: 50,
      skillPoints: 2,
    });
    expect(
      multi.events.filter((event) => event.type === 'LevelUp'),
    ).toEqual([
      { type: 'LevelUp', level: 2, skillPoints: 1 },
      { type: 'LevelUp', level: 3, skillPoints: 2 },
    ]);
    expect(multi.events.map((event) => event.type)).toEqual([
      'SaleCompleted',
      'InventoryChanged',
      'MoneyChanged',
      'HeatChanged',
      'XpGained',
      'LevelUp',
      'LevelUp',
      'ClockAdvanced',
    ]);

    const zeroDataset = cloneDataset();
    zeroDataset.balance.xpPerSuccessfulSale = 0;
    const zeroContent = new ContentRegistry(zeroDataset);
    const zero = advance(createTestState('candyland', zeroContent), sell(), zeroContent);
    expect(zero.error).toBeUndefined();
    expect(zero.state.player).toMatchObject({ level: 1, xp: 0, skillPoints: 0 });
    expect(zero.events.map((event) => event.type)).not.toContain('XpGained');
    expect(zero.events.map((event) => event.type)).not.toContain('LevelUp');
  });
});

describe('LEARN_SKILL', () => {
  it('spends a point, increments rank, advances time, and consumes no RNG', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('learn-valid', content), (draft) => {
      draft.player.level = 2;
      draft.player.skillPoints = 2;
    });
    const snapshot = JSON.parse(JSON.stringify(state));
    const nextRoll = nextRng(state);
    const result = advance(state, learn(smoothTalker), content);
    expect(result.error).toBeUndefined();
    const next = result.state;
    expect(next.player.skillPoints).toBe(1);
    expect(next.player.skills[smoothTalker]).toBe(1);
    expect(next.clock).toEqual({ day: 1, minutes: 495 });
    expect(next.rng).toEqual(state.rng);
    expect(nextRng(next)).toBe(nextRoll);
    expect(result.events).toEqual([
      {
        type: 'SkillLearned',
        skillId: smoothTalker,
        rank: 1,
        skillPoints: 1,
      },
      {
        type: 'ClockAdvanced',
        minutes: 15,
        clock: { day: 1, minutes: 495 },
      },
    ]);
    expect(state).toEqual(snapshot);
  });

  it('rejects unknown, maxed, zero-point, and non-playing learn commands without changes', () => {
    const content = createTestRegistry();
    const base = mutateState(createTestState('learn-invalid', content), (draft) => {
      draft.player.skillPoints = 1;
    });
    const cases: Array<{ state: typeof base; command: LearnSkillCommand; code: string }> = [
      {
        state: base,
        command: learn('ghost-skill' as SkillId),
        code: 'UNKNOWN_SKILL',
      },
      {
        state: mutateState(base, (draft) => {
          draft.player.skills[coldReader] = 3;
        }),
        command: learn(coldReader),
        code: 'SKILL_MAXED',
      },
      {
        state: mutateState(base, (draft) => {
          draft.player.skillPoints = 0;
        }),
        command: learn(smoothTalker),
        code: 'NO_SKILL_POINTS',
      },
      {
        state: mutateState(base, (draft) => {
          draft.status = 'policeEncounter';
          draft.police.encounterId = 'encounter-1';
          draft.police.nextEncounterSeq = 2;
        }),
        command: learn(smoothTalker),
        code: 'INVALID_STATUS',
      },
      {
        state: mutateState(base, (draft) => {
          draft.status = 'jailed';
          draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
        }),
        command: learn(smoothTalker),
        code: 'INVALID_STATUS',
      },
    ];

    for (const testCase of cases) {
      const snapshot = JSON.parse(JSON.stringify(testCase.state));
      const result = advance(testCase.state, testCase.command, content);
      expect(result.error?.code, testCase.code).toBe(testCase.code);
      expect(result.state).toEqual(snapshot);
      expect(result.state.clock).toEqual(snapshot.clock);
      expect(result.state.rng).toEqual(snapshot.rng);
      expect(result.events).toEqual([]);
    }

    for (const status of ['policeEncounter', 'jailed'] as const) {
      const nonPlaying = mutateState(base, (draft) => {
        draft.status = status;
        if (status === 'policeEncounter') {
          draft.police.encounterId = 'encounter-1';
        } else {
          draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
        }
      });
      const snapshot = JSON.parse(JSON.stringify(nonPlaying));
      const direct = learnSkillHandler(nonPlaying, learn(smoothTalker), content);
      expect(direct.error?.code).toBe('INVALID_STATUS');
      expect(direct.state).toEqual(snapshot);
      expect(direct.events).toEqual([]);
    }

    const malformed = advance(base, { type: 'LEARN_SKILL' } as never, content);
    expect(malformed.error?.code).toBe('UNKNOWN_SKILL');
    expect(malformed.state).toEqual(base);
  });

  it('rolls over days and qualifies for day-rollover autosave', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('learn-rollover', content), (draft) => {
      draft.player.level = 2;
      draft.player.skillPoints = 1;
      draft.clock = { day: 1, minutes: 1435 };
    });
    const command = learn(coldReader);
    const result = advance(state, command, content);
    expect(result.error).toBeUndefined();
    expect(result.state.clock).toEqual({ day: 2, minutes: 10 });
    expect(result.events).toEqual([
      {
        type: 'SkillLearned',
        skillId: coldReader,
        rank: 1,
        skillPoints: 0,
      },
      {
        type: 'ClockAdvanced',
        minutes: 15,
        clock: { day: 2, minutes: 10 },
      },
    ]);
    expect(shouldAutosave(state, result, command)).toBe(true);
  });

  it('increases skill bonus and sale preview success chance after learning', () => {
    const content = createTestRegistry();
    const base = createTestState('skill-preview', content);
    const before = computeSalePreview(
      base,
      { candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      content,
    );
    expect(before.skillBonus).toBe(0);
    expect(before.successChance).toBeCloseTo(0.7, 10);

    const ready = mutateState(base, (draft) => {
      draft.player.level = 2;
      draft.player.skillPoints = 1;
    });
    const learned = advance(ready, learn(smoothTalker), content);
    expect(learned.error).toBeUndefined();
    expect(calculateSkillSuccessBonus(learned.state.player.skills, content)).toBeCloseTo(
      0.03,
      10,
    );
    const after = computeSalePreview(
      learned.state,
      { candyId: candy, channelId: street, npcId: mara, quantity: 1 },
      content,
    );
    expect(after.skillBonus).toBeCloseTo(0.03, 10);
    expect(after.successChance).toBeCloseTo(0.73, 10);
    expect(after.successChance).toBeGreaterThan(before.successChance);
  });
});
