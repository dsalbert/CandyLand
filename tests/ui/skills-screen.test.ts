import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatSkillBonusPercent,
  resolveSkillSelectionIndex,
  selectInitialSkillIndex,
  selectSkillsInlineMessage,
  selectSkillsView,
  type SkillRowView,
  type SkillsView,
} from '@ui/index';
import {
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

describe('SkillsScreen state helpers', () => {
  it('selects the first learnable row on initial render even when row 0 is maxed', () => {
    const content = createTestRegistry();
    const state = mutateState(createTestState('skills-screen-initial', content), (draft) => {
      draft.player.level = 2;
      draft.player.skillPoints = 1;
      draft.player.skills['smooth-talker' as never] = 5;
    });
    const view = selectSkillsView(state, content);
    expect(view.skills[0]).toMatchObject({
      maxed: true,
      canLearn: false,
      unavailableReason: 'Max rank reached.',
    });
    expect(view.skills[1]).toMatchObject({ canLearn: true });
    expect(selectInitialSkillIndex(view)).toBe(1);
    expect(resolveSkillSelectionIndex(view, { currentIndex: -1 })).toBe(1);
    expect(resolveSkillSelectionIndex(view, { currentIndex: 0 })).toBe(0);
    expect(
      resolveSkillSelectionIndex(view, {
        preferredSkillId: 'cold-reader' as never,
        currentIndex: 0,
      }),
    ).toBe(1);
  });

  it('falls back to row 0 with no learnable rows and handles empty lists', () => {
    const content = createTestRegistry();
    const noPoints = createTestState('skills-screen-no-points', content);
    const view = selectSkillsView(noPoints, content);
    expect(resolveSkillSelectionIndex(view, { currentIndex: -1 })).toBe(0);
    const empty: SkillsView = { ...view, skills: [] };
    expect(resolveSkillSelectionIndex(empty, { currentIndex: 0 })).toBe(-1);
    expect(selectSkillsInlineMessage(undefined)).toBeUndefined();
    expect(formatSkillBonusPercent(0.03)).toBe(3);
    expect(formatSkillBonusPercent(0.002)).toBe(0.2);
    expect(formatSkillBonusPercent(0.025)).toBe(2.5);
  });

  it('shows blocked-row reasons on refresh and preserves submit errors', () => {
    const content = createTestRegistry();
    const blockedView = selectSkillsView(
      createTestState('skills-screen-blocked', content),
      content,
    );
    const blockedRow = blockedView.skills[0]!;
    expect(selectSkillsInlineMessage(blockedRow)).toEqual({
      text: 'No skill points available.',
      tone: 'muted',
    });
    expect(
      selectSkillsInlineMessage(blockedRow, 'No skill points available to learn a skill.'),
    ).toEqual({
      text: 'No skill points available to learn a skill.',
      tone: 'danger',
    });

    const learnableView = selectSkillsView(
      mutateState(createTestState('skills-screen-learnable', content), (draft) => {
        draft.player.level = 2;
        draft.player.skillPoints = 1;
      }),
      content,
    );
    const learnableRow: SkillRowView | undefined = learnableView.skills[0];
    expect(learnableRow?.canLearn).toBe(true);
    expect(selectSkillsInlineMessage(learnableRow)).toBeUndefined();
    expect(selectSkillsInlineMessage(learnableRow, 'Skill point spend failed.')).toEqual({
      text: 'Skill point spend failed.',
      tone: 'danger',
    });
  });

  it('wires SkillsScreen to the pure selection/message helpers and bounded wrapping', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/ui/screens/SkillsScreen.ts'),
      'utf8',
    );
    expect(source).toContain('private selectedIndex = -1;');
    expect(source).toContain('resolveSkillSelectionIndex(this.view, {');
    expect(source).toContain('selectSkillsInlineMessage(');
    expect(source).toContain('wrapTextLimited(text, 72, 2)');
    expect(source).not.toContain('wrapText(text, 86)');
    expect(source).toContain('this.selectedIndex = this.skillList.getSelectedIndex();');
  });
});
