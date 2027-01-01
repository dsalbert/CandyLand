import {
  SEED_BRIBE_FAIL,
  SEED_BRIBE_SUCCESS,
  SEED_SUCCESS,
  clickSaveLoadButton,
  clickSaveSlotRow,
  clickTitleButton,
  expect,
  hasDisabledControl,
  hasEnabledControl,
  openMaraSale,
  pressKeys,
  readState,
  seedFixtureFromNewGame,
  snapshot,
  test,
  waitForState,
  waitForUiText,
  waitForUiTextAbsent,
  waitForWorld,
} from './helpers';

async function loadRiskFixture(
  page: Parameters<typeof seedFixtureFromNewGame>[0],
  seed: string,
  money: number,
) {
  await seedFixtureFromNewGame(page, seed, (state) => {
    state.heat = 99;
    state.money = money;
    state.inventory = { 'sour-strawberry': 4 };
  });
  await waitForUiText(page, 'Continue: Slot 1');
  await clickTitleButton(page, 'continue');
  await waitForWorld(page);
  const loaded = await readState(page);
  expect(loaded.heat).toBe(99);
  expect(loaded.money).toBe(money);
}

async function reachPoliceEncounter(page: Parameters<typeof seedFixtureFromNewGame>[0]) {
  await openMaraSale(page);
  await waitForUiText(page, 'Success chance: 50%');
  await page.keyboard.press('Enter');
  await waitForUiText(page, 'Police Encounter');
  const state = await waitForState(
    page,
    (candidate) => candidate.status === 'policeEncounter',
    'sale at heat 99 should trigger a police encounter',
  );
  expect(state.heat).toBe(100);
  expect(state.police.encounterId).toBe('encounter-1');
  expect(state.clock).toEqual({ day: 1, minutes: 490 });
  expect((await snapshot(page)).events.map((event) => event.type)).toContain(
    'PoliceEncounterStarted',
  );
  return state;
}

function expectOrderedEvents(types: string[], expected: string[]): void {
  let previousIndex = -1;
  for (const type of expected) {
    const index = types.indexOf(type, previousIndex + 1);
    expect(index, `${type} should appear after ${expected[Math.max(0, expected.indexOf(type) - 1)]}`).toBeGreaterThan(
      previousIndex,
    );
    previousIndex = index;
  }
}

test.describe('police threshold and resolution flows', () => {
  test('successful bribe resolves encounter; Escape and P do not dismiss it', async ({ page }) => {
    await loadRiskFixture(page, SEED_BRIBE_SUCCESS, 30);
    const encounter = await reachPoliceEncounter(page);
    expect(encounter.money).toBe(37);

    const policeUi = (await snapshot(page)).uiText;
    expect(policeUi).toContain('Heat: 100 (Bust)');
    expect(policeUi).toContain('Money: $37');
    expect(policeUi).toContain('Bribe cost: $25');
    expect(policeUi).toContain('50% success');
    expect(policeUi).toContain('Bribe is available.');

    await page.keyboard.press('Escape');
    await page.waitForTimeout(180);
    expect((await snapshot(page)).uiText).toContain('Police Encounter');
    expect((await snapshot(page)).uiText).not.toContain('Paused');
    expect(await readState(page)).toEqual(encounter);

    await pressKeys(page, ['KeyP']);
    await page.waitForTimeout(120);
    expect((await snapshot(page)).uiText).toContain('Police Encounter');
    expect(await readState(page)).toEqual(encounter);

    await page.keyboard.press('Enter');
    await waitForUiTextAbsent(page, 'Police Encounter');
    const resolved = await waitForState(
      page,
      (state) => state.status === 'playing' && state.heat === 40,
      'successful bribe should return to playing',
    );
    expect(resolved.money).toBe(12);
    expect(resolved.heat).toBe(40);
    expect(resolved.police.encounterId).toBeUndefined();
    expect(resolved.stats.bribesAttempted).toBe(1);
    expect(resolved.clock).toEqual({ day: 1, minutes: 495 });
    expect((await snapshot(page)).events.map((event) => event.type)).toContain(
      'BribeAccepted',
    );
    await waitForUiText(page, '$12');
    await waitForUiText(page, 'Heat 40 Watch');
  });

  test('failed encounter bribe books jail with confiscation, blocks Escape, and Load Game recovers', async ({
    page,
  }) => {
    await loadRiskFixture(page, SEED_BRIBE_FAIL, 30);
    const encounter = await reachPoliceEncounter(page);
    expect(encounter.money).toBe(37);

    await page.keyboard.press('Enter');
    await waitForUiText(page, 'Pay Bail');
    const jailed = await waitForState(
      page,
      (state) => state.status === 'jailed',
      'failed encounter bribe should book jail',
    );
    expect(jailed.money).toBe(28);
    expect(jailed.heat).toBe(25);
    expect(jailed.inventory).toEqual({ 'sour-strawberry': 2 });
    expect(jailed.jail).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: false });
    expect(jailed.police.encounterId).toBeUndefined();
    expect(jailed.stats.bribesAttempted).toBe(1);
    expect(jailed.clock).toEqual({ day: 1, minutes: 495 });
    expect(jailed.rng).not.toEqual(encounter.rng);

    const jailSnap = await snapshot(page);
    const jailUi = jailSnap.uiText;
    expect(jailUi).toContain('Pay Bail');
    expect(jailUi).toContain('Serve Time');
    expect(jailUi).toContain('Load Game');
    expect(jailUi).toContain('New Game');
    expect(jailUi).toContain('$100');
    expect(jailUi).toContain('Day 2');
    expect(hasDisabledControl(jailSnap, /pay.?bail/i)).toBe(true);
    expect(hasEnabledControl(jailSnap, /serve.?time/i)).toBe(true);
    const events = jailSnap.events.map((event) => event.type);
    expectOrderedEvents(events, [
      'BribeRejected',
      'PlayerArrested',
      'JailBooked',
      'MoneyChanged',
      'InventoryChanged',
      'HeatChanged',
      'ClockAdvanced',
    ]);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(180);
    expect((await snapshot(page)).uiText).toContain('Pay Bail');
    expect(await readState(page)).toEqual(jailed);

    await pressKeys(page, ['KeyP', 'KeyI', 'Tab']);
    expect((await snapshot(page)).uiText).toContain('Pay Bail');
    expect((await snapshot(page)).uiText).not.toContain('Inventory');
    expect(await readState(page)).toEqual(jailed);

    // With Pay Bail unaffordable, focus starts on Serve Time; move down to Load Game.
    await pressKeys(page, ['ArrowDown', 'ArrowDown']);
    await page.keyboard.press('Enter');
    await waitForUiText(page, 'Save / Load');
    await clickSaveSlotRow(page, 0);
    await clickSaveLoadButton(page, 'load');
    await waitForUiTextAbsent(page, 'Save / Load');
    await waitForWorld(page);
    const restored = await waitForState(
      page,
      (state) => state.status === 'playing' && state.heat === 99,
      'Load Game should restore the pre-sale save',
    );
    expect(restored.money).toBe(30);
    expect(restored.jail).toBeUndefined();
    expect(restored.clock).toEqual({ day: 1, minutes: 480 });
    expect(restored.inventory).toEqual({ 'sour-strawberry': 4 });
    await waitForUiTextAbsent(page, 'Pay Bail');
  });

  test('insufficient funds disables bribe; Accept Arrest books jail with confiscation and New Game recovers', async ({
    page,
  }) => {
    await loadRiskFixture(page, SEED_SUCCESS, 10);
    const encounter = await reachPoliceEncounter(page);
    expect(encounter.money).toBe(17);
    const policeUi = (await snapshot(page)).uiText;
    expect(policeUi).toContain('Money: $17');
    expect(policeUi).toContain('Bribe unavailable: need $25, have $17.');
    expect(hasDisabledControl(await snapshot(page), /police-bribe/i)).toBe(true);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(160);
    expect((await snapshot(page)).uiText).toContain('Police Encounter');

    const beforeArrest = await readState(page);
    await page.keyboard.press('Enter');
    await waitForUiText(page, 'Pay Bail');
    const jailed = await waitForState(
      page,
      (state) => state.status === 'jailed',
      'Accept Arrest should book jail',
    );
    expect(jailed.money).toBe(13);
    expect(jailed.heat).toBe(25);
    expect(jailed.inventory).toEqual({ 'sour-strawberry': 2 });
    expect(jailed.jail).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: false });
    expect(jailed.police.encounterId).toBeUndefined();
    expect(jailed.rng).toEqual(beforeArrest.rng);
    expect(jailed.clock).toEqual(beforeArrest.clock);
    expect(jailed.stats.bribesAttempted).toBe(0);
    const jailSnap = await snapshot(page);
    expect(jailSnap.uiText).toContain('Pay Bail');
    expect(jailSnap.uiText).toContain('Serve Time');
    expect(hasDisabledControl(jailSnap, /pay.?bail/i)).toBe(true);
    expect(hasEnabledControl(jailSnap, /serve.?time/i)).toBe(true);
    const events = jailSnap.events.map((event) => event.type);
    expect(events).toContain('PlayerArrested');
    expect(events).toContain('JailBooked');
    expect(events).not.toContain('BribeRejected');

    // With Pay Bail unaffordable, focus starts on Serve Time; move to Load Game then New Game.
    await pressKeys(page, ['ArrowDown', 'ArrowDown', 'ArrowDown']);
    await page.keyboard.press('Enter');
    const restarted = await waitForState(
      page,
      (state) => state.status === 'playing' && state.money === 30 && state.heat === 0,
      'New Game from jail should restart in a playable state',
    );
    expect(restarted.jail).toBeUndefined();
    expect(restarted.clock).toEqual({ day: 1, minutes: 480 });
    expect(restarted.player.districtId).toBe('downtown');
    expect(restarted.inventory).toEqual({ 'sour-strawberry': 10 });
    await waitForUiTextAbsent(page, 'Pay Bail');
    await waitForUiText(page, 'Day 1 08:00');
  });
});
