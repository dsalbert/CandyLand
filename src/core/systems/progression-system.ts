import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { LearnSkillCommand } from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type { SkillLearnedEvent } from '@core/events/GameEvent';
import type { GameState, PlayerState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import type { SkillId } from '@core/types/ids';
import {
  advanceStateClock,
  getActionTimeCostMinutes,
} from '@core/systems/time-system';

export function calculateSkillSuccessBonus(
  skills: Partial<Record<SkillId, number>>,
  content: ContentRegistry,
): number {
  let bonus = 0;
  for (const [skillId, rank] of Object.entries(skills)) {
    if (typeof rank !== 'number' || !Number.isFinite(rank) || rank <= 0) continue;
    const skill = content.getSkill(skillId as SkillId);
    bonus += rank * skill.saleSuccessBonusPerRank;
  }
  return bonus;
}

/** XP needed to advance from `level` to `level + 1`. */
export function getXpToNextLevel(level: number, xpPerLevel: number): number {
  if (!Number.isInteger(level) || level < 1) {
    throw new RangeError('Player level must be an integer >= 1.');
  }
  if (!Number.isInteger(xpPerLevel) || xpPerLevel < 1) {
    throw new RangeError('xpPerLevel must be a positive integer.');
  }
  return xpPerLevel * level;
}

export interface XpGainOutcome {
  level: number;
  xp: number;
  skillPoints: number;
  levelsGained: number;
}

/**
 * Applies an integer XP award, carrying current-level remainder and granting
 * one skill point per level crossed. Deterministic and free of side effects.
 */
export function applyXpGain(
  player: Pick<PlayerState, 'level' | 'xp' | 'skillPoints'>,
  amount: number,
  xpPerLevel: number,
): XpGainOutcome {
  if (!Number.isInteger(amount) || amount < 0) {
    throw new RangeError('XP amount must be a nonnegative integer.');
  }
  if (!Number.isInteger(xpPerLevel) || xpPerLevel < 1) {
    throw new RangeError('xpPerLevel must be a positive integer.');
  }
  if (!Number.isInteger(player.level) || player.level < 1) {
    throw new RangeError('Player level must be an integer >= 1.');
  }
  if (!Number.isInteger(player.xp) || player.xp < 0) {
    throw new RangeError('Player xp must be a nonnegative integer.');
  }
  if (!Number.isInteger(player.skillPoints) || player.skillPoints < 0) {
    throw new RangeError('Player skillPoints must be a nonnegative integer.');
  }

  let level = player.level;
  let xp = player.xp + amount;
  let skillPoints = player.skillPoints;
  let levelsGained = 0;

  while (xp >= getXpToNextLevel(level, xpPerLevel)) {
    xp -= getXpToNextLevel(level, xpPerLevel);
    level += 1;
    skillPoints += 1;
    levelsGained += 1;
  }

  return { level, xp, skillPoints, levelsGained };
}

export function learnSkillHandler(
  state: GameState,
  command: LearnSkillCommand,
  content: ContentRegistry,
): CommandResult {
  if (state.status !== 'playing') {
    return commandError(
      state,
      'INVALID_STATUS',
      'Skills can only be learned while playing.',
    );
  }
  const rawSkillId = (command as { skillId?: unknown }).skillId;
  if (typeof rawSkillId !== 'string' || !content.hasSkill(rawSkillId)) {
    return commandError(
      state,
      'UNKNOWN_SKILL',
      `Unknown skill '${String(rawSkillId ?? '')}'.`,
    );
  }
  const skill = content.getSkill(rawSkillId as SkillId);
  const currentRank = state.player.skills[skill.id] ?? 0;
  if (currentRank >= skill.maxRank) {
    return commandError(
      state,
      'SKILL_MAXED',
      `Skill '${skill.name}' is already at max rank.`,
    );
  }
  if (state.player.skillPoints < 1) {
    return commandError(
      state,
      'NO_SKILL_POINTS',
      'No skill points available to learn a skill.',
    );
  }

  const next = cloneGameState(state);
  next.player.skillPoints -= 1;
  next.player.skills[skill.id] = currentRank + 1;
  const clockEvent = advanceStateClock(
    next,
    getActionTimeCostMinutes('LEARN_SKILL', content.balance),
  );
  const learned: SkillLearnedEvent = {
    type: 'SkillLearned',
    skillId: skill.id,
    rank: currentRank + 1,
    skillPoints: next.player.skillPoints,
  };
  return { state: next, events: [learned, clockEvent] };
}
