import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ModalStack, selectJailView, selectProactiveBribeView } from '@ui/index';
import {
  createTestRegistry,
  createTestState,
  mutateState,
} from '../helpers/fixtures';

describe('justice selectors', () => {
  it('computes proactive bribe terms, eligibility, and readable reasons', () => {
    const content = createTestRegistry();
    const base = mutateState(createTestState('bribe-view', content), (draft) => {
      draft.heat = 40;
      draft.money = 100;
    });
    const view = selectProactiveBribeView(base, content);
    expect(view).toMatchObject({
      heat: 40,
      heatLabel: 'Watch',
      money: 100,
      cost: 30,
      successPercent: 60,
      heatReduction: 25,
      failureHeatIncrease: 20,
      minHeat: 1,
      timeCostMinutes: 5,
      bribeAffordable: true,
      heatEligible: true,
      canBribe: true,
    });
    expect(view.unavailableReason).toBeUndefined();

    const lowHeat = mutateState(base, (draft) => {
      draft.heat = 0;
    });
    const lowHeatView = selectProactiveBribeView(lowHeat, content);
    expect(lowHeatView).toMatchObject({
      heat: 0,
      heatLabel: 'Low',
      bribeAffordable: true,
      heatEligible: false,
      canBribe: false,
    });
    expect(lowHeatView.unavailableReason).toMatch(/heat/i);

    const poor = mutateState(base, (draft) => {
      draft.money = 10;
    });
    const poorView = selectProactiveBribeView(poor, content);
    expect(poorView).toMatchObject({
      money: 10,
      bribeAffordable: false,
      heatEligible: true,
      canBribe: false,
    });
    expect(poorView.unavailableReason).toMatch(/money/i);
    expect(poorView.unavailableReason).toMatch(/\$30/);

    const encounter = mutateState(base, (draft) => {
      draft.status = 'policeEncounter';
    });
    const encounterView = selectProactiveBribeView(encounter, content);
    expect(encounterView.canBribe).toBe(false);
    expect(encounterView.unavailableReason).toMatch(/playing/i);
  });

  it('builds jail terms, run summary, affordability, and release-day text', () => {
    const content = createTestRegistry();
    const jailed = mutateState(createTestState('jail-view', content), (draft) => {
      draft.status = 'jailed';
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
      draft.money = 150;
      draft.heat = 25;
      draft.reputation = 5;
      draft.stats.salesCompleted = 2;
      draft.stats.salesRejected = 1;
      draft.stats.totalEarned = 21;
      draft.stats.totalDonated = 5;
    });
    const view = selectJailView(jailed, content);
    expect(view).toMatchObject({
      clockText: 'Day 1 08:00',
      money: 150,
      heat: 25,
      reputation: 5,
      salesCompleted: 2,
      salesRejected: 1,
      totalEarned: 21,
      totalDonated: 5,
      candyCount: 10,
      bailAmount: 100,
      releaseDay: 2,
      daysRemaining: 1,
      bailAffordable: true,
      canPayBail: true,
      canServeTime: true,
      canRequestTrial: true,
      trialUsed: false,
      releaseDayText: 'Day 2',
      hasValidJailState: true,
    });
    expect(view.releaseDayDescription).toContain('Day 2');
    expect(view.bailUnavailableReason).toBeUndefined();
    expect(view.trialUnavailableReason).toBeUndefined();
    expect(view.validationError).toBeUndefined();

    const trialUsed = mutateState(jailed, (draft) => {
      draft.jail!.trialUsed = true;
    });
    const trialUsedView = selectJailView(trialUsed, content);
    expect(trialUsedView).toMatchObject({
      canRequestTrial: false,
      trialUsed: true,
      canServeTime: true,
    });
    expect(trialUsedView.trialUnavailableReason).toMatch(/already used/i);

    const poor = mutateState(jailed, (draft) => {
      draft.money = 50;
    });
    const poorView = selectJailView(poor, content);
    expect(poorView).toMatchObject({
      bailAmount: 100,
      bailAffordable: false,
      canPayBail: false,
      canServeTime: true,
    });
    expect(poorView.bailUnavailableReason).toMatch(/money/i);
    expect(poorView.bailUnavailableReason).toMatch(/\$100/);
    expect(poorView.bailUnavailableReason).toMatch(/50/);

    const releaseReached = mutateState(jailed, (draft) => {
      draft.clock.day = 2;
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
    });
    const releaseReachedView = selectJailView(releaseReached, content);
    expect(releaseReachedView.daysRemaining).toBe(0);
    expect(releaseReachedView.canServeTime).toBe(true);
    expect(releaseReachedView.releaseDayText).toBe('Day 2');
    expect(releaseReachedView.releaseDayDescription).toContain('Day 2');
  });

  it('falls back safely when jail state is missing or not jailed', () => {
    const content = createTestRegistry();
    const jailed = mutateState(createTestState('jail-fallback', content), (draft) => {
      draft.status = 'jailed';
      draft.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
      draft.money = 150;
    });
    const missingJail = mutateState(jailed, (draft) => {
      delete draft.jail;
    });
    const fallback = selectJailView(missingJail, content);
    expect(fallback).toMatchObject({
      bailAmount: 100,
      releaseDay: 2,
      releaseDayText: 'Day 2',
      hasValidJailState: false,
      canPayBail: false,
      canServeTime: false,
      canRequestTrial: false,
      trialUsed: false,
      validationError: 'Jail state is missing.',
      bailUnavailableReason: 'Jail state is missing.',
      trialUnavailableReason: 'Jail state is missing.',
    });
    expect(fallback.releaseDayDescription).toMatch(/valid/i);

    const notJailed = mutateState(jailed, (draft) => {
      draft.status = 'playing';
      delete draft.jail;
    });
    const notJailedView = selectJailView(notJailed, content);
    expect(notJailedView.canPayBail).toBe(false);
    expect(notJailedView.canServeTime).toBe(false);
    expect(notJailedView.canRequestTrial).toBe(false);
    expect(notJailedView.trialUnavailableReason).toMatch(/jailed/i);
  });
});

describe('Bribe and Jail screen wiring', () => {
  const read = (relativePath: string): string =>
    readFileSync(resolve(process.cwd(), relativePath), 'utf8');

  it('wires BribeScreen to selector, bounded messages, actions, and Escape back', () => {
    const source = read('src/ui/screens/BribeScreen.ts');
    expect(source).toContain('new Panel(scene, x, y, width, height');
    expect(source).toContain("id: 'bribe-offer'");
    expect(source).toContain("label: 'Offer Bribe'");
    expect(source).toContain("id: 'bribe-back'");
    expect(source).toContain("label: 'Back'");
    expect(source).toContain('selectProactiveBribeView(');
    expect(source).toContain('setRequestClose(options.onClose)');
    expect(source).toContain('wrapTextLimited(');
    expect(source).toContain('this.options.onOfferBribe()');
    expect(source).toContain('this.refreshView()');
    expect(source).toContain('Esc: Back');
  });

  it('wires JailScreen to selector, bail/serve/recovery actions, and disabled Escape', () => {
    const source = read('src/ui/screens/JailScreen.ts');
    expect(source).toContain('new Panel(scene, x, y, width, height');
    expect(source).toContain("id: 'jail-pay-bail'");
    expect(source).toContain("label: 'Pay Bail'");
    expect(source).toContain("id: 'jail-serve-time'");
    expect(source).toContain("label: 'Serve Time'");
    expect(source).toContain("id: 'jail-request-trial'");
    expect(source).toContain("label: 'Request Trial'");
    expect(source).toContain("id: 'jail-load-game'");
    expect(source).toContain("label: 'Load Game'");
    expect(source).toContain("id: 'jail-new-game'");
    expect(source).toContain("label: 'New Game'");
    expect(source).toContain('selectJailView(');
    expect(source).toContain('this.view.canPayBail');
    expect(source).toContain('this.view.canServeTime');
    expect(source).toContain('this.view.canRequestTrial');
    expect(source).toContain('this.options.onPayBail()');
    expect(source).toContain('this.options.onServeTime()');
    expect(source).toContain('this.options.onRequestTrial()');
    expect(source).toContain('wrapTextLimited(');
    expect(source).toContain('Escape: disabled');
    expect(source).toContain('handleBack(): void');
    expect(
      existsSync(resolve(process.cwd(), 'src/ui/screens/ArrestScreen.ts')),
    ).toBe(false);
  });

  it('adds the Bribe pause button, modal kinds, and UIScene justice wiring', () => {
    const pauseSource = read('src/ui/screens/PauseMenuScreen.ts');
    expect(pauseSource).toContain('onBribe');
    expect(pauseSource).toContain('getPauseMenuButtonRect(4)');
    expect(pauseSource).toContain("id: 'pause-bribe'");
    expect(pauseSource).toContain("label: 'Bribe'");

    const uiSource = read('src/game/scenes/UIScene.ts');
    expect(uiSource).toContain('new BribeScreen(');
    expect(uiSource).toContain('new JailScreen(');
    expect(uiSource).toContain('new CourtScreen(');
    expect(uiSource).toContain("type: 'BRIBE_POLICE'");
    expect(uiSource).toContain("type: 'PAY_BAIL'");
    expect(uiSource).toContain("type: 'SERVE_JAIL_TIME'");
    expect(uiSource).toContain("type: 'REQUEST_TRIAL'");
    expect(uiSource).toContain("type: 'PRESENT_ARGUMENT'");
    expect(uiSource).toContain("status === 'jailed'");
    expect(uiSource).toContain("topKind === 'jail'");
    expect(uiSource).toContain("kind !== 'jail'");
    expect(uiSource).toContain("'HeatDecayed'");
    expect(uiSource).toContain("'ProactiveBribeAccepted'");
    expect(uiSource).toContain("'ProactiveBribeRejected'");
    expect(uiSource).toContain("'JailBooked'");
    expect(uiSource).toContain("'BailPaid'");
    expect(uiSource).toContain("'JailTimeServed'");
    expect(uiSource).toContain("'TrialRequested'");
    expect(uiSource).toContain("'TrialArgumentPresented'");
    expect(uiSource).toContain("'TrialVerdictReached'");
    expect(uiSource).not.toContain('ArrestScreen');

    const modalSource = read('src/ui/ModalStack.ts');
    expect(modalSource).not.toContain("'arrest'");
    expect(modalSource).toContain("'bribe'");
    expect(modalSource).toContain("'jail'");
    expect(modalSource).toContain("'court'");

    const precedenceSource = read('src/game/input/InputPrecedence.ts');
    expect(precedenceSource).not.toContain("'arrested'");
    expect(precedenceSource).toContain("'jailed'");
    expect(precedenceSource).toContain("'court'");

    const stack = new ModalStack();
    stack.push({ id: 'pause', kind: 'pause', dismissible: true });
    stack.push({ id: 'bribe', kind: 'bribe', dismissible: true });
    expect(stack.hasKind('bribe')).toBe(true);
    expect(stack.topKind()).toBe('bribe');
  });
});
