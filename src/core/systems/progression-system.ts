import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { SkillId } from '@core/types/ids';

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
