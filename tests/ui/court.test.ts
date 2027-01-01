import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  COURT_SCREEN_PANEL,
  ModalStack,
  JAIL_SCREEN_BUTTON_RECTS,
  JAIL_SCREEN_PANEL,
  isWithinCanvas,
  selectCourtView,
} from '@ui/index';
import {
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

function makeCourt(
  seed: string,
  options: {
    round?: number;
    persuasion?: number;
    usedApproachIds?: string[];
    reputation?: number;
    releaseDay?: number;
    bailAmount?: number;
  } = {},
) {
  const content = createTestRegistry();
  const state = mutateState(createTestState(seed, content), (draft) => {
    draft.status = 'court';
    draft.clock = { day: 1, minutes: 480 };
    draft.reputation = options.reputation ?? 0;
    draft.trial = {
      round: options.round ?? 1,
      persuasion: options.persuasion ?? 0,
      usedApproachIds: options.usedApproachIds ?? [],
      releaseDay: options.releaseDay ?? 2,
      bailAmount: options.bailAmount ?? 100,
    };
    delete draft.jail;
  });
  return { content, state };
}

describe('court selector', () => {
  it('exposes round, thresholds, reputation-scaled chances, approaches, and defaults to the first available argument', () => {
    const { content, state } = makeCourt('court-view', { reputation: 25 });
    const view = selectCourtView(state, content);
    expect(view).toMatchObject({
      round: 1,
      maxRounds: 3,
      roundText: 'Round 1 / 3',
      persuasion: 0,
      persuasionToDismiss: 4,
      persuasionToReduce: 2,
      reputation: 25,
      maxReputation: 100,
      argumentTimeCostMinutes: 10,
      releaseDay: 2,
      bailAmount: 100,
      selectedApproachId: 'calm-testimony',
      canPresentArgument: true,
      hasValidTrialState: true,
    });
    expect(view.validationError).toBeUndefined();
    expect(view.actionUnavailableReason).toBeUndefined();
    expect(view.approaches).toEqual([
      {
        id: 'calm-testimony',
        name: 'Calm Testimony',
        description: expect.stringContaining('measured'),
        successChance: 0.75,
        successPercent: 75,
        persuasionPoints: 1,
        used: false,
        available: true,
      },
      {
        id: 'character-witness',
        name: 'Character Witness',
        description: expect.stringContaining('standing'),
        successChance: 0.55,
        successPercent: 55,
        persuasionPoints: 1,
        used: false,
        available: true,
      },
      {
        id: 'procedural-motion',
        name: 'Procedural Motion',
        description: expect.stringContaining('paperwork'),
        successChance: 0.375,
        successPercent: 38,
        persuasionPoints: 2,
        used: false,
        available: true,
      },
    ]);

    const zeroRep = makeCourt('court-zero-rep', { reputation: 0 });
    const zeroView = selectCourtView(zeroRep.state, zeroRep.content);
    expect(
      zeroView.approaches.find((approach) => approach.id === 'character-witness'),
    ).toMatchObject({ successChance: 0.45, successPercent: 45 });
  });

  it('marks used approaches unavailable, selects the next available argument, and enforces explicit selection', () => {
    const { content, state } = makeCourt('court-used', {
      round: 2,
      usedApproachIds: ['calm-testimony'],
    });
    const view = selectCourtView(state, content);
    expect(view.selectedApproachId).toBe('character-witness');
    expect(view.canPresentArgument).toBe(true);
    expect(view.approaches[0]).toMatchObject({
      id: 'calm-testimony',
      used: true,
      available: false,
      unavailableReason: 'This argument has already been presented.',
    });

    const usedSelection = selectCourtView(state, content, 'calm-testimony');
    expect(usedSelection.selectedApproachId).toBe('calm-testimony');
    expect(usedSelection.canPresentArgument).toBe(false);
    expect(usedSelection.actionUnavailableReason).toBe(
      'This argument has already been presented.',
    );

    const unknownSelection = selectCourtView(state, content, 'ghost-approach');
    expect(unknownSelection.canPresentArgument).toBe(false);
    expect(unknownSelection.actionUnavailableReason).toBe(
      'Select an available argument.',
    );
  });

  it('returns safe validation errors for non-court, missing, or malformed trial states', () => {
    const { content, state } = makeCourt('court-invalid');
    const playing = createTestState('court-playing', content);
    const nonCourt = selectCourtView(playing, content);
    expect(nonCourt.hasValidTrialState).toBe(false);
    expect(nonCourt.validationError).toBe('Court state is missing.');
    expect(nonCourt.canPresentArgument).toBe(false);
    expect(nonCourt.approaches.every((approach) => !approach.available)).toBe(true);
    expect(nonCourt.approaches[0]?.unavailableReason).toBe('Court state is missing.');

    const missing = mutateState(state, (draft) => {
      delete draft.trial;
    });
    expect(selectCourtView(missing, content)).toMatchObject({
      hasValidTrialState: false,
      validationError: 'Court state is missing.',
      canPresentArgument: false,
      roundText: 'Round 1 / 3',
    });

    const strayTrial = mutateState(state, (draft) => {
      draft.status = 'playing';
    });
    const strayView = selectCourtView(strayTrial, content);
    expect(strayView).toMatchObject({
      hasValidTrialState: false,
      validationError: 'Court state is invalid.',
      canPresentArgument: false,
    });
    expect(strayView.approaches.every((approach) => !approach.available)).toBe(true);

    const courtWithJail = mutateState(state, (draft) => {
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
    });
    expect(selectCourtView(courtWithJail, content)).toMatchObject({
      hasValidTrialState: false,
      validationError: 'Court state is invalid.',
      canPresentArgument: false,
    });

    const malformedCases: Array<[string, (draft: ReturnType<typeof makeCourt>['state']) => void]> = [
      ['duplicate used approach', (draft) => {
        draft.trial!.round = 3;
        draft.trial!.usedApproachIds = ['calm-testimony', 'calm-testimony'];
      }],
      ['wrong used count', (draft) => {
        draft.trial!.round = 3;
        draft.trial!.usedApproachIds = ['calm-testimony'];
      }],
      ['unknown used approach', (draft) => {
        draft.trial!.usedApproachIds = ['ghost-approach'];
      }],
      ['round out of bounds', (draft) => {
        draft.trial!.round = 4;
      }],
      ['negative persuasion', (draft) => {
        draft.trial!.persuasion = -1;
      }],
      ['fractional bail', (draft) => {
        draft.trial!.bailAmount = 1.5;
      }],
    ];
    for (const [label, mutate] of malformedCases) {
      const malformed = mutateState(state, mutate);
      const view = selectCourtView(malformed, content);
      expect(view.hasValidTrialState, label).toBe(false);
      expect(view.validationError, label).toBe('Court state is invalid.');
      expect(view.canPresentArgument, label).toBe(false);
      expect(
        view.approaches.every((approach) => !approach.available),
        label,
      ).toBe(true);
    }
  });
});

describe('CourtScreen, modal stack, and layout wiring', () => {
  const read = (relativePath: string): string =>
    readFileSync(resolve(process.cwd(), relativePath), 'utf8');

  it('renders all approaches and a Present Argument action on a non-dismissible screen', () => {
    const source = read('src/ui/screens/CourtScreen.ts');
    expect(source).toContain('selectCourtView(');
    expect(source).toContain("id: 'court-present-argument'");
    expect(source).toContain("label: 'Present Argument'");
    expect(source).toContain('id: `court-approach-${approach.id}`');
    expect(source).toContain('approaches.forEach(');
    expect(source).not.toContain('slice(0, 3)');
    expect(source).toContain('wrapTextLimited(');
    expect(source).toContain('Escape: disabled');
    expect(source).toContain('Saving disabled');
    expect(source).toContain('handleBack(): void');
    expect(source).not.toContain('this.requestClose()');
    expect(source).toContain('this.view.canPresentArgument');
    expect(source).toContain('this.options.onPresentArgument(approachId)');
  });

  it('ignores pointer activation on disabled buttons', () => {
    const source = read('src/ui/widgets/Button.ts');
    expect(source).toMatch(
      /pointerdown[\s\S]*if \(!this\.enabled\) return;[\s\S]*this\.requestFocus\(\);/,
    );
  });

  it('wires court modal blocking and status synchronization in UIScene', () => {
    const ui = read('src/game/scenes/UIScene.ts');
    expect(ui).toContain("if (topKind === 'court') return 'court';");
    expect(ui).toContain("if (state.status === 'court') return 'court';");
    expect(ui).toContain("kind !== 'policeEncounter' && kind !== 'jail' && kind !== 'court'");
    expect(ui).toContain("} else if (state.status === 'court') {");
    expect(ui).toContain("this.openCourtScreen();");
    expect(ui).toContain("this.pushModal('court', 'court', screen);");
    expect(ui).toContain('this.confirmRequestTrial()');
    expect(ui).toContain('this.confirmPresentArgument(approachId)');
    expect(ui).toContain('this.syncStatusScreens();');
    expect(ui).toContain("type: 'PRESENT_ARGUMENT'");

    const stack = new ModalStack();
    stack.push({ id: 'pause', kind: 'pause', dismissible: true });
    stack.push({ id: 'jail', kind: 'jail', dismissible: false });
    stack.push({ id: 'court', kind: 'court', dismissible: false });
    expect(stack.topKind()).toBe('court');
    expect(stack.top()?.dismissible).toBe(false);
    expect(stack.hasKind('jail')).toBe(true);
  });

  it('fits the Court panel and all five Jail actions inside 640x360 without overlap', () => {
    expect(COURT_SCREEN_PANEL).toEqual({
      x: 44,
      y: 8,
      width: 552,
      height: 344,
    });
    expect(isWithinCanvas(COURT_SCREEN_PANEL)).toBe(true);
    expect(JAIL_SCREEN_PANEL).toEqual({
      x: 64,
      y: 12,
      width: 512,
      height: 336,
    });
    expect(isWithinCanvas(JAIL_SCREEN_PANEL)).toBe(true);

    const rects = Object.values(JAIL_SCREEN_BUTTON_RECTS);
    expect(rects).toHaveLength(5);
    for (const rect of rects) {
      expect(isWithinCanvas(rect)).toBe(true);
      expect(rect.x).toBeGreaterThanOrEqual(JAIL_SCREEN_PANEL.x);
      expect(rect.y).toBeGreaterThanOrEqual(JAIL_SCREEN_PANEL.y);
      expect(rect.x + rect.width).toBeLessThanOrEqual(
        JAIL_SCREEN_PANEL.x + JAIL_SCREEN_PANEL.width,
      );
      expect(rect.y + rect.height).toBeLessThanOrEqual(
        JAIL_SCREEN_PANEL.y + JAIL_SCREEN_PANEL.height,
      );
    }
    for (let first = 0; first < rects.length; first += 1) {
      for (let second = first + 1; second < rects.length; second += 1) {
        const a = rects[first]!;
        const b = rects[second]!;
        const overlaps =
          a.x < b.x + b.width &&
          a.x + a.width > b.x &&
          a.y < b.y + b.height &&
          a.y + a.height > b.y;
        expect(overlaps, `rect ${first} should not overlap rect ${second}`).toBe(false);
      }
    }
  });
});
