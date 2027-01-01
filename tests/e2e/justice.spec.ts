import type { Page } from '@playwright/test';
import {
  CONTENT_VERSION,
  CURRENT_SCHEMA_VERSION,
  SEED_REJECT,
  SEED_SUCCESS,
  clickPauseButton,
  clickTitleButton,
  eventTypes,
  expect,
  hasDisabledControl,
  hasEnabledControl,
  openPause,
  pressKeys,
  readState,
  seedFixtureFromNewGame,
  snapshot,
  startNewGame,
  test,
  waitForState,
  waitForStoredSave,
  waitForUiText,
  waitForUiTextAbsent,
  waitForWorld,
  type GameStateSnapshot,
} from './helpers';

async function openBribeScreen(page: Page) {
  await openPause(page);
  await clickPauseButton(page, 'bribe');
  await waitForUiText(page, 'Offer Bribe');
}

async function loadJailedFixture(
  page: Page,
  mutate: (state: GameStateSnapshot) => void,
) {
  await seedFixtureFromNewGame(page, SEED_SUCCESS, (state) => {
    state.status = 'jailed';
    state.clock = { day: 1, minutes: 480 };
    state.heat = 25;
    state.money = 150;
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

function expectOrderedEvents(types: string[], expected: string[]): void {
  let previousIndex = -1;
  for (const type of expected) {
    const index = types.indexOf(type, previousIndex + 1);
    expect(index, `${type} should appear after the previous event`).toBeGreaterThan(
      previousIndex,
    );
    previousIndex = index;
  }
}

test.describe('Bribe screen and proactive bribery flows', () => {
  test('new game Bribe shows defaults and unavailable reason, ignores P/I/Tab, and Escape returns to pause unchanged', async ({
    page,
  }) => {
    await startNewGame(page, SEED_SUCCESS);
    await openPause(page);
    const pauseUi = (await snapshot(page)).uiText;
    expect(pauseUi).toContain('Resume');
    expect(pauseUi).toContain('City Map');
    expect(pauseUi).toContain('Skills');
    expect(pauseUi).toContain('Channels');
    expect(pauseUi).toContain('Bribe');
    expect(pauseUi).toContain('Save Game');
    expect(pauseUi).toContain('Load Game');
    expect(pauseUi).toContain('Sound: On');
    expect(pauseUi).toContain('Return to Title');

    await clickPauseButton(page, 'bribe');
    await waitForUiText(page, 'Offer Bribe');
    const before = await readState(page);
    expect(before.clock).toEqual({ day: 1, minutes: 480 });
    expect(before.heat).toBe(0);
    expect(before.money).toBe(30);

    const snap = await snapshot(page);
    const ui = snap.uiText;
    expect(ui).toContain('Bribe');
    expect(ui).toContain('Offer Bribe');
    expect(ui).toContain('$30');
    expect(ui).toContain('60%');
    expect(ui).toContain('25');
    expect(ui).toContain('20');
    expect(ui).toMatch(/Back|Cancel/);
    expect(hasDisabledControl(snap, /offer/i)).toBe(true);
    expect(hasEnabledControl(snap, /back|cancel/i)).toBe(true);

    await pressKeys(page, ['KeyP', 'KeyI', 'Tab']);
    const afterKeys = await snapshot(page);
    expect(afterKeys.uiText).toContain('Offer Bribe');
    expect(afterKeys.uiText).not.toContain('Inventory');
    expect(await readState(page)).toEqual(before);

    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Offer Bribe');
    await waitForUiText(page, 'Paused');
    expect(await readState(page)).toEqual(before);

    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Paused');
    expect(await readState(page)).toEqual(before);
  });

  test('proactive bribe success updates money/heat/time/stats and refreshes Bribe in place', async ({
    page,
  }) => {
    await seedFixtureFromNewGame(page, SEED_SUCCESS, (state) => {
      state.heat = 40;
      state.money = 100;
    });
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);
    await openBribeScreen(page);

    const before = await readState(page);
    expect(before.heat).toBe(40);
    expect(before.money).toBe(100);
    const ready = await snapshot(page);
    expect(ready.uiText).toContain('$30');
    expect(ready.uiText).toContain('60%');
    expect(hasEnabledControl(ready, /offer/i)).toBe(true);

    await page.keyboard.press('Enter');
    const after = await waitForState(
      page,
      (state) => state.money === 70 && state.heat === 15,
      'proactive bribe success should deduct $30 and reduce heat by 25',
    );
    expect(after.status).toBe('playing');
    expect(after.clock).toEqual({ day: 1, minutes: 485 });
    expect(after.stats.bribesAttempted).toBe(1);
    expect(after.rng).not.toEqual(before.rng);

    const afterSnap = await snapshot(page);
    const types = eventTypes(afterSnap);
    expect(types).toContain('ProactiveBribeAccepted');
    expect(types).toContain('MoneyChanged');
    expect(types).toContain('HeatChanged');
    expect(types).toContain('ClockAdvanced');
    expect(types).not.toContain('HeatDecayed');
    expect(
      afterSnap.events
        .filter((event) => event.type === 'ProactiveBribeAccepted')
        .at(-1),
    ).toMatchObject({
      type: 'ProactiveBribeAccepted',
      cost: 30,
      heatReduction: 25,
      heat: 15,
      money: 70,
    });
    expectOrderedEvents(types, [
      'ProactiveBribeAccepted',
      'MoneyChanged',
      'HeatChanged',
      'ClockAdvanced',
    ]);
    expect(afterSnap.uiText).toContain('Offer Bribe');
    expect(afterSnap.uiText).toContain('$70');

    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Offer Bribe');
    await waitForUiText(page, 'Paused');
    expect(await readState(page)).toEqual(after);
  });

  test('failed proactive bribe keeps money, adds heat, and stays open', async ({ page }) => {
    await seedFixtureFromNewGame(page, SEED_REJECT, (state) => {
      state.heat = 40;
      state.money = 100;
    });
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);
    await openBribeScreen(page);

    const before = await readState(page);
    await page.keyboard.press('Enter');
    const after = await waitForState(
      page,
      (state) => state.heat === 60 && state.money === 100,
      'failed proactive bribe should keep money and add 20 heat',
    );
    expect(after.status).toBe('playing');
    expect(after.clock).toEqual({ day: 1, minutes: 485 });
    expect(after.stats.bribesAttempted).toBe(1);
    expect(after.rng).not.toEqual(before.rng);

    const afterSnap = await snapshot(page);
    const types = eventTypes(afterSnap);
    expect(types).toContain('ProactiveBribeRejected');
    expect(types).not.toContain('ProactiveBribeAccepted');
    expect(types).not.toContain('MoneyChanged');
    expect(types).toContain('HeatChanged');
    expect(types).toContain('ClockAdvanced');
    expectOrderedEvents(types, [
      'ProactiveBribeRejected',
      'HeatChanged',
      'ClockAdvanced',
    ]);
    expect(afterSnap.uiText).toContain('Offer Bribe');
    expect(afterSnap.uiText).toContain('$100');

    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Offer Bribe');
    await waitForUiText(page, 'Paused');
    expect(await readState(page)).toEqual(after);
  });

  test('failed proactive bribe at high heat replaces modals with the police encounter', async ({
    page,
  }) => {
    await seedFixtureFromNewGame(page, SEED_REJECT, (state) => {
      state.heat = 90;
      state.money = 100;
    });
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);
    await openBribeScreen(page);

    await page.keyboard.press('Enter');
    await waitForUiText(page, 'Police Encounter');
    const after = await waitForState(
      page,
      (state) => state.status === 'policeEncounter' && state.heat === 100,
      'failed proactive bribe at heat 90 should trigger a police encounter',
    );
    expect(after.money).toBe(100);
    expect(after.clock).toEqual({ day: 1, minutes: 485 });
    expect(after.stats.bribesAttempted).toBe(1);
    expect(after.police.encounterId).toBe('encounter-1');

    const afterSnap = await snapshot(page);
    const types = eventTypes(afterSnap);
    expect(types).toContain('ProactiveBribeRejected');
    expect(types).toContain('HeatChanged');
    expect(types).toContain('ClockAdvanced');
    expect(types).toContain('PoliceEncounterStarted');
    expect(types).not.toContain('HeatDecayed');
    expectOrderedEvents(types, [
      'ProactiveBribeRejected',
      'HeatChanged',
      'ClockAdvanced',
      'PoliceEncounterStarted',
    ]);
    expect(afterSnap.uiText).toContain('Police Encounter');
    expect(afterSnap.uiText).not.toContain('Offer Bribe');

    await page.keyboard.press('Escape');
    await page.waitForTimeout(180);
    expect((await snapshot(page)).uiText).toContain('Police Encounter');
    expect(await readState(page)).toEqual(after);
  });
});

test.describe('Jail screen flows', () => {
  test('Pay Bail releases to playing, closes the Jail screen, and blocks Escape/P/I/Tab beforehand', async ({
    page,
  }) => {
    const jailed = await loadJailedFixture(page, () => undefined);
    expect(jailed.status).toBe('jailed');
    expect(jailed.jail).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: false });

    const jailSnap = await snapshot(page);
    const ui = jailSnap.uiText;
    expect(ui).toContain('Pay Bail');
    expect(ui).toContain('Serve Time');
    expect(ui).toContain('Request Trial');
    expect(ui).toContain('Load Game');
    expect(ui).toContain('New Game');
    expect(ui).toContain('$100');
    expect(ui).toContain('Day 2');
    expect(hasEnabledControl(jailSnap, /pay.?bail/i)).toBe(true);
    expect(hasEnabledControl(jailSnap, /serve.?time/i)).toBe(true);
    expect(hasEnabledControl(jailSnap, /request.?trial/i)).toBe(true);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(180);
    expect((await snapshot(page)).uiText).toContain('Pay Bail');
    expect(await readState(page)).toEqual(jailed);

    await pressKeys(page, ['KeyP', 'KeyI', 'Tab']);
    const afterKeys = await snapshot(page);
    expect(afterKeys.uiText).toContain('Pay Bail');
    expect(afterKeys.uiText).not.toContain('Inventory');
    expect(await readState(page)).toEqual(jailed);

    await page.keyboard.press('Enter');
    const released = await waitForState(
      page,
      (state) => state.status === 'playing',
      'Pay Bail should release the player back to playing',
    );
    expect(released.money).toBe(50);
    expect(released.clock).toEqual({ day: 1, minutes: 490 });
    expect(released.jail).toBeUndefined();
    expect(released.rng).toEqual(jailed.rng);

    const afterSnap = await snapshot(page);
    const types = eventTypes(afterSnap);
    expect(types).toContain('BailPaid');
    expect(types).toContain('MoneyChanged');
    expect(types).toContain('ClockAdvanced');
    expect(types).not.toContain('HeatDecayed');
    expectOrderedEvents(types, ['BailPaid', 'MoneyChanged', 'ClockAdvanced']);
    expect(
      afterSnap.events.filter((event) => event.type === 'BailPaid').at(-1),
    ).toMatchObject({ type: 'BailPaid', amount: 100, money: 50 });
    await waitForUiTextAbsent(page, 'Pay Bail');
    await waitForUiText(page, 'Day 1 08:10');
  });

  test('Serve Time releases at the release day, applies upkeep, autosaves, and preserves RNG', async ({
    page,
  }) => {
    const jailed = await loadJailedFixture(page, (state) => {
      state.channels.home = { unlocked: true, salesCompleted: 0 };
    });
    expect(jailed.channels.home?.unlocked).toBe(true);

    // Initial focus is Pay Bail; move down to Serve Time.
    await pressKeys(page, ['ArrowDown']);
    await page.keyboard.press('Enter');
    const released = await waitForState(
      page,
      (state) => state.status === 'playing' && state.clock.day === 2,
      'Serve Time should advance to day 2 and return to playing',
    );
    expect(released.clock).toEqual({ day: 2, minutes: 480 });
    expect(released.money).toBe(140);
    expect(released.jail).toBeUndefined();
    expect(released.rng).toEqual(jailed.rng);

    const afterSnap = await snapshot(page);
    const types = eventTypes(afterSnap);
    expect(types).toContain('JailTimeServed');
    expect(types).toContain('ClockAdvanced');
    expect(types).toContain('UpkeepCharged');
    expect(types).toContain('MoneyChanged');
    expect(types).not.toContain('HeatDecayed');
    expectOrderedEvents(types, [
      'JailTimeServed',
      'ClockAdvanced',
      'UpkeepCharged',
      'MoneyChanged',
    ]);
    expect(
      afterSnap.events.filter((event) => event.type === 'JailTimeServed').at(-1),
    ).toMatchObject({
      type: 'JailTimeServed',
      daysServed: 1,
      releaseDay: 2,
    });
    expect(
      afterSnap.events.filter((event) => event.type === 'UpkeepCharged').at(-1),
    ).toMatchObject({
      type: 'UpkeepCharged',
      channelId: 'home',
      amount: 10,
      money: 140,
    });
    await waitForUiTextAbsent(page, 'Pay Bail');
    await waitForUiText(page, 'Day 2 08:00');

    const autosave = await waitForStoredSave(page, 'autosave');
    expect(autosave.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(autosave.contentVersion).toBe(CONTENT_VERSION);
    expect(autosave.state.status).toBe('playing');
    expect(autosave.state.jail).toBeUndefined();
    expect(autosave.state.clock).toEqual({ day: 2, minutes: 480 });
    expect(autosave.state.money).toBe(140);
  });
});
