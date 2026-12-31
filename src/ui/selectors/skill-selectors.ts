import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import type { SkillId } from '@core/types/ids';
import { getXpToNextLevel } from '@core/systems/progression-system';

export interface SkillRowView {
  id: SkillId;
  name: string;
  rank: number;
  maxRank: number;
  maxed: boolean;
  saleSuccessBonusPerRank: number;
  currentBonus: number;
  nextBonus: number;
  canLearn: boolean;
  unavailableReason?: string;
}

export interface SkillsView {
  level: number;
  xp: number;
  xpToNextLevel: number;
  xpPercent: number;
  skillPoints: number;
  learnTimeCostMinutes: number;
  skills: SkillRowView[];
}

export function formatSkillBonusPercent(bonus: number): number {
  return Number((bonus * 100).toFixed(2));
}

export function selectSkillRow(
  view: SkillsView,
  skillId: SkillId,
): SkillRowView | undefined {
  return view.skills.find((row) => row.id === skillId);
}

export function isSkillLearnable(row: SkillRowView | undefined): boolean {
  return row?.canLearn === true;
}

export function selectSkillsView(
  state: Pick<GameState, 'player'>,
  content: ContentRegistry,
): SkillsView {
  const { level, xp, skillPoints, skills } = state.player;
  const balance = content.balance;
  const xpToNextLevel = getXpToNextLevel(level, balance.xpPerLevel);
  const xpPercent =
    xpToNextLevel > 0
      ? Math.min(1, Math.max(0, xp / xpToNextLevel))
      : 0;

  const rows: SkillRowView[] = content.listSkills().map((skill) => {
    const rank = Math.max(
      0,
      Math.min(skills[skill.id] ?? 0, skill.maxRank),
    );
    const maxed = rank >= skill.maxRank;
    const currentBonus = rank * skill.saleSuccessBonusPerRank;
    const nextBonus = maxed
      ? currentBonus
      : (rank + 1) * skill.saleSuccessBonusPerRank;
    let unavailableReason: string | undefined;
    if (maxed) {
      unavailableReason = 'Max rank reached.';
    } else if (skillPoints < 1) {
      unavailableReason = 'No skill points available.';
    }
    return {
      id: skill.id,
      name: skill.name,
      rank,
      maxRank: skill.maxRank,
      maxed,
      saleSuccessBonusPerRank: skill.saleSuccessBonusPerRank,
      currentBonus,
      nextBonus,
      canLearn: unavailableReason === undefined,
      ...(unavailableReason ? { unavailableReason } : {}),
    };
  });

  return {
    level,
    xp,
    xpToNextLevel,
    xpPercent,
    skillPoints,
    learnTimeCostMinutes: balance.learnSkillTimeCostMinutes,
    skills: rows,
  };
}

export function selectInitialSkillIndex(view: SkillsView): number {
  if (view.skills.length === 0) return -1;
  const firstLearnable = view.skills.findIndex((row) => row.canLearn);
  return firstLearnable >= 0 ? firstLearnable : 0;
}

export function describeSkillLearnAvailability(row: SkillRowView): string {
  if (row.canLearn) return 'Ready to learn.';
  return row.unavailableReason ?? 'Cannot learn this skill.';
}

export interface SkillSelectionOptions {
  preferredSkillId?: SkillId;
  currentIndex?: number;
}

/**
 * Chooses the selected skill row after initial render or refresh: prefer an
 * explicit skill ID, otherwise keep an in-range current selection, otherwise
 * pick the initial learnable row (or first row when none are learnable).
 */
export function resolveSkillSelectionIndex(
  view: SkillsView,
  options: SkillSelectionOptions = {},
): number {
  if (view.skills.length === 0) return -1;
  const { preferredSkillId, currentIndex = -1 } = options;
  if (preferredSkillId) {
    const preferredIndex = view.skills.findIndex(
      (row) => row.id === preferredSkillId,
    );
    if (preferredIndex >= 0) return preferredIndex;
  }
  if (
    Number.isInteger(currentIndex) &&
    currentIndex >= 0 &&
    currentIndex < view.skills.length
  ) {
    return currentIndex;
  }
  return selectInitialSkillIndex(view);
}

export type SkillsInlineMessageTone = 'muted' | 'warning' | 'danger';

export interface SkillsInlineMessage {
  text: string;
  tone: SkillsInlineMessageTone;
}

/**
 * Computes the inline message for the selected skill row. Submit errors take
 * priority so a refresh or selection update never overwrites them silently.
 */
export function selectSkillsInlineMessage(
  row: SkillRowView | undefined,
  submitError?: string,
): SkillsInlineMessage | undefined {
  if (submitError) return { text: submitError, tone: 'danger' };
  if (!row) return undefined;
  if (!row.canLearn) {
    return {
      text: row.unavailableReason ?? 'Cannot learn this skill.',
      tone: 'muted',
    };
  }
  return undefined;
}
