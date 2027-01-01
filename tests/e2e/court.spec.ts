import type { Page } from '@playwright/test';
import { createRngState, nextRandom } from '../../src/core/rng/seeded-rng';
import { JAIL_SCREEN_BUTTON_RECTS } from '../../src/ui/theme/layout';
import {
  CONTENT_VERSION,
  CURRENT_SCHEMA_VERSION,
  clickCanvas,
  clickTitleButton,
  eventTypes,
  expect,
  hasDisabledControl,
  hasEnabledControl,
  pressKeys,
  readState,
  readStoredSave,
  seedFixtureFromNewGame,
  snapshot,
  test,
  waitForState,
  waitForUiText,
  waitForUiTextAbsent,
  waitForWorld,
  type GameStateSnapshot,
} from './helpers';

// First three RNG rolls for these seeds:
// court-dismiss-7: 0.4478, 0.4172, 0.1385 (all three shipped approaches succeed)
// court-reduced-1: 0.6745, 0.3159, 0.6654 (calm + witness succeed, motion fails)
const COURT_DISMISS_SEED = 'court-dismiss-7';
const COURT_REDUCED_SEED = 'court-reduced-1';

function rngAfterDraws(seed: string, count: number): { s: number } {
  const rng = createRngState(seed);
  for (let draw = 0; draw < count; draw += 1) nextRandom(rng);
  return rng;
}

async function loadJailedFixture(
  page: Page,
  seed: string,
  mutate: (state: GameStateSnapshot) => void = () => undefined,
) {
  await seedFixtureFromNewGame(page, seed, (state) => {
    state.status = 'jailed';
    state.clock = { day: 1, minutes: 480 };
    state.heat = 25;
    state.money = 150;
    state.reputation = 25;
    state.jail = { releaseDay: 2, bailAmount: 100, trialUsed: false };
    delete state.police.encounterId;
    mutate(state);
  });
  await waitForUiText(page, 'Continue: Slot 1');
  await clickTitleButton(page, 'continue');
  await waitForWorld(page);
  await waitForUiText(page, 'Pay Bail');
  return readState(page);
}

async function requestTrialFromJail(page: Page): Promise<void> {
  // Initial focus is Pay Bail; Request Trial is the third action.
  await pressKeys(page, ['ArrowDown', 'ArrowDown', 'Enter']);
  await waitForUiText(page, 'Present Argument');
}

test.describe('Court trial flows', () => {
  test('Request Trial opens the non-dismissible Court screen, blocks shortcuts, and dismisses after three successful arguments', async ({
    page,
  }) => {
    const jailed = await loadJailedFixture(page, COURT_DISMISS_SEED, (state) => {
      // Start at 08:35 so the final argument crosses a 60-minute decay boundary.
      state.clock = { day: 1, minutes: 515 };
    });
    expect(jailed.jail).toEqual({
      releaseDay: 2,
      bailAmount: 100,
      trialUsed: false,
    });
    const jailSnap = await snapshot(page);
    expect(jailSnap.uiText).toContain('Request Trial');
    expect(hasEnabledControl(jailSnap, /request.?trial/i)).toBe(true);

    await requestTrialFromJail(page);
    const started = await readState(page);
    expect(started.status).toBe('court');
    expect(started.jail).toBeUndefined();
    expect(started.trial).toEqual({
      round: 1,
      persuasion: 0,
      usedApproachIds: [],
      releaseDay: 2,
      bailAmount: 100,
    });
    expect(started.clock).toEqual({ day: 1, minutes: 515 });
    expect(started.rng).toEqual(jailed.rng);
    expect(started.money).toBe(150);

    const courtSnap = await snapshot(page);
    const ui = courtSnap.uiText;
    expect(ui).toContain('Court');
    expect(ui).toContain('Round 1 / 3');
    expect(ui).toContain('Persuasion: 0');
    expect(ui).toContain('Reputation: 25');
    expect(ui).toContain('Dismiss at 4+');
    expect(ui).toContain('Reduced bail at 2+');
    expect(ui).toContain('Upheld at 1+');
    expect(ui).toContain('Contempt at 0');
    expect(ui).toContain('Bail: $100');
    expect(ui).toContain('Release: Day 2');
    expect(ui).toContain('Argument time: 10 min');
    expect(ui).toContain('Calm Testimony');
    expect(ui).toContain('75%');
    expect(ui).toContain('Character Witness');
    expect(ui).toContain('55%');
    expect(ui).toContain('Procedural Motion');
    expect(ui).toContain('38%');
    expect(ui).toContain('Present Argument');
    expect(ui).toContain('Escape: disabled');
    expect(ui).toContain('Saving disabled');
    expect(hasEnabledControl(courtSnap, /court-approach-calm-testimony/)).toBe(true);
    expect(hasEnabledControl(courtSnap, /court-approach-character-witness/)).toBe(true);
    expect(hasEnabledControl(courtSnap, /court-approach-procedural-motion/)).toBe(true);
    expect(hasEnabledControl(courtSnap, /court-present-argument/)).toBe(true);
    expect(eventTypes(courtSnap)).toContain('TrialRequested');

    const beforeBlocked = await snapshot(page);
    await pressKeys(page, ['Escape', 'KeyP', 'KeyI', 'Tab']);
    await page.waitForTimeout(180);
    const blocked = await snapshot(page);
    expect(blocked.uiText).toContain('Round 1 / 3');
    expect(blocked.uiText).not.toContain('Paused');
    expect(blocked.uiText).not.toContain('Inventory');
    expect(await readState(page)).toEqual(started);
    expect(blocked.events).toEqual(beforeBlocked.events);

    // Initial focus is Calm Testimony; move past the approaches to Present Argument,
    // then press Enter again for each auto-selected remaining approach.
    await pressKeys(page, ['ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter']);
    const round2 = await waitForState(
      page,
      (state) =>
        state.trial?.round === 2 &&
        state.trial.persuasion === 1 &&
        state.trial.usedApproachIds.join(',') === 'calm-testimony',
      'calm testimony should advance to round 2 with 1 persuasion',
    );
    expect(round2.clock).toEqual({ day: 1, minutes: 525 });
    await waitForUiText(page, 'Round 2 / 3');
    await waitForUiText(page, 'Persuasion: 1');
    const round2Snap = await snapshot(page);
    expect(hasDisabledControl(round2Snap, /court-approach-calm-testimony/)).toBe(true);
    expect(hasEnabledControl(round2Snap, /court-approach-character-witness/)).toBe(true);
    expect(hasEnabledControl(round2Snap, /court-present-argument/)).toBe(true);

    await page.keyboard.press('Enter');
    const round3 = await waitForState(
      page,
      (state) =>
        state.trial?.round === 3 &&
        state.trial.persuasion === 2 &&
        state.trial.usedApproachIds.join(',') ===
          'calm-testimony,character-witness',
      'character witness should advance to round 3 with 2 persuasion',
    );
    expect(round3.clock).toEqual({ day: 1, minutes: 535 });
    await waitForUiText(page, 'Round 3 / 3');
    await waitForUiText(page, 'Persuasion: 2');

    await page.keyboard.press('Enter');
    const dismissed = await waitForState(
      page,
      (state) => state.status === 'playing' && !('trial' in state),
      'procedural motion should reach 4 persuasion and dismiss the case',
    );
    expect(dismissed.jail).toBeUndefined();
    expect(dismissed.clock).toEqual({ day: 1, minutes: 545 });
    expect(dismissed.money).toBe(150);
    expect(dismissed.heat).toBe(25);
    expect(dismissed.rng).toEqual(rngAfterDraws(COURT_DISMISS_SEED, 3));

    await waitForUiTextAbsent(page, 'Present Argument');
    await waitForUiText(page, 'Day 1 09:05');
    const after = await snapshot(page);
    const types = eventTypes(after).filter((type) =>
      [
        'TrialRequested',
        'TrialArgumentPresented',
        'TrialVerdictReached',
        'ClockAdvanced',
      ].includes(type),
    );
    expect(types).toEqual([
      'TrialRequested',
      'TrialArgumentPresented',
      'ClockAdvanced',
      'TrialArgumentPresented',
      'ClockAdvanced',
      'TrialArgumentPresented',
      'TrialVerdictReached',
      'ClockAdvanced',
    ]);
    expect(
      after.events.filter((event) => event.type === 'TrialArgumentPresented'),
    ).toMatchObject([
      { approachId: 'calm-testimony', success: true, persuasionGained: 1 },
      { approachId: 'character-witness', success: true, persuasionGained: 1 },
      { approachId: 'procedural-motion', success: true, persuasionGained: 2 },
    ]);
    expect(
      after.events.filter((event) => event.type === 'TrialVerdictReached').at(-1),
    ).toMatchObject({
      type: 'TrialVerdictReached',
      verdict: 'dismissed',
      persuasion: 4,
    });
    expect(eventTypes(after)).not.toContain('HeatDecayed');
    expect(await readStoredSave(page, 'autosave')).toBeNull();
  });

  test('Jailed verdict returns to Jail with reduced bail and trialUsed, disables Request Trial, and pays the reduced bail', async ({
    page,
  }) => {
    await loadJailedFixture(page, COURT_REDUCED_SEED);
    await requestTrialFromJail(page);

    await pressKeys(page, ['ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter']);
    await waitForState(
      page,
      (state) => state.trial?.round === 2 && state.trial.persuasion === 1,
      'calm testimony should succeed',
    );
    await waitForUiText(page, 'Round 2 / 3');
    await page.keyboard.press('Enter');
    await waitForState(
      page,
      (state) => state.trial?.round === 3 && state.trial.persuasion === 2,
      'character witness should succeed',
    );
    await waitForUiText(page, 'Round 3 / 3');
    await page.keyboard.press('Enter');
    const jailed = await waitForState(
      page,
      (state) => state.status === 'jailed' && state.jail?.bailAmount === 50,
      'procedural motion failure should reduce bail and return to jail',
    );
    expect(jailed.trial).toBeUndefined();
    expect(jailed.jail).toEqual({
      releaseDay: 2,
      bailAmount: 50,
      trialUsed: true,
    });
    expect(jailed.clock).toEqual({ day: 1, minutes: 510 });
    expect(jailed.money).toBe(150);
    expect(jailed.heat).toBe(25);
    expect(jailed.rng).toEqual(rngAfterDraws(COURT_REDUCED_SEED, 3));

    await waitForUiTextAbsent(page, 'Present Argument');
    await waitForUiText(page, 'Pay Bail');
    await waitForUiText(page, 'already used');
    await expect
      .poll(async () => {
        const snap = await snapshot(page);
        return hasDisabledControl(snap, /jail-request-trial/);
      })
      .toBe(true);

    const jailSnap = await snapshot(page);
    expect(jailSnap.uiText).toContain('Trial:');
    expect(jailSnap.uiText).toContain('Bail: $50');
    expect(jailSnap.uiText).toContain('Request Trial');
    expect(hasEnabledControl(jailSnap, /jail-pay-bail/)).toBe(true);
    expect(hasEnabledControl(jailSnap, /jail-serve-time/)).toBe(true);
    const verdictEvent = jailSnap.events
      .filter((event) => event.type === 'TrialVerdictReached')
      .at(-1);
    expect(verdictEvent).toMatchObject({
      type: 'TrialVerdictReached',
      verdict: 'reduced',
      persuasion: 2,
      releaseDay: 2,
      bailAmount: 50,
    });
    expect(
      jailSnap.events
        .filter((event) => event.type === 'TrialArgumentPresented')
        .slice(-3)
        .map((event) => event.success),
    ).toEqual([true, true, false]);
    expect(await readStoredSave(page, 'autosave')).toBeNull();

    const requestRect = JAIL_SCREEN_BUTTON_RECTS.requestTrial;
    await clickCanvas(
      page,
      requestRect.x + requestRect.width / 2,
      requestRect.y + requestRect.height / 2,
    );
    await pressKeys(page, ['Escape', 'KeyP', 'KeyI', 'Tab']);
    await page.waitForTimeout(180);
    expect(await readState(page)).toEqual(jailed);
    expect((await snapshot(page)).uiText).toContain('Pay Bail');

    await page.keyboard.press('Enter');
    const paid = await waitForState(
      page,
      (state) => state.status === 'playing' && state.money === 100,
      'Pay Bail should deduct the reduced $50 bail',
    );
    expect(paid.jail).toBeUndefined();
    expect(paid.clock).toEqual({ day: 1, minutes: 520 });
    await waitForUiTextAbsent(page, 'Pay Bail');
    await waitForUiText(page, 'Day 1 08:40');
    const after = await snapshot(page);
    expect(
      after.events.filter((event) => event.type === 'BailPaid').at(-1),
    ).toMatchObject({ type: 'BailPaid', amount: 50, money: 100 });
    expect(CURRENT_SCHEMA_VERSION).toBe(6);
    expect(CONTENT_VERSION).toBe('1.7.0');
  });
});
