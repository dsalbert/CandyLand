import {
  SEED_BRIBE_FAIL,
  SEED_BRIBE_SUCCESS,
  SEED_SUCCESS,
  clickCanvas,
  clickSaveLoadButton,
  clickSaveSlotRow,
  clickTitleButton,
  expect,
  openMaraSale,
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
    state.inventory = { 'sour-strawberry': 2 };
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

    await page.keyboard.press('KeyP');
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

  test('failed bribe arrests, blocks Escape, and Load Game recovers', async ({ page }) => {
    await loadRiskFixture(page, SEED_BRIBE_FAIL, 30);
    const encounter = await reachPoliceEncounter(page);
    expect(encounter.money).toBe(37);

    await page.keyboard.press('Enter');
    await waitForUiText(page, 'Arrested');
    const arrested = await waitForState(
      page,
      (state) => state.status === 'arrested',
      'failed bribe should arrest the player',
    );
    expect(arrested.money).toBe(37);
    expect(arrested.heat).toBe(100);
    expect(arrested.police.encounterId).toBeUndefined();
    expect(arrested.stats.bribesAttempted).toBe(1);
    expect(arrested.clock).toEqual({ day: 1, minutes: 495 });
    const arrestUi = (await snapshot(page)).uiText;
    expect(arrestUi).toContain('This run is over.');
    expect(arrestUi).toContain('Load Game');
    expect(arrestUi).toContain('New Game');
    const events = (await snapshot(page)).events.map((event) => event.type);
    expect(events).toContain('BribeRejected');
    expect(events).toContain('PlayerArrested');

    await page.keyboard.press('Escape');
    await page.waitForTimeout(180);
    expect((await snapshot(page)).uiText).toContain('Arrested');
    expect(await readState(page)).toEqual(arrested);

    await clickCanvas(page, 181, 220);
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
    expect(restored.clock).toEqual({ day: 1, minutes: 480 });
    expect(restored.inventory).toEqual({ 'sour-strawberry': 2 });
    expect((await snapshot(page)).uiText).not.toContain('Arrested');
  });

  test('insufficient funds disables bribe; Accept Arrest preserves money/RNG and New Game recovers', async ({
    page,
  }) => {
    await loadRiskFixture(page, SEED_SUCCESS, 10);
    const encounter = await reachPoliceEncounter(page);
    expect(encounter.money).toBe(17);
    const policeUi = (await snapshot(page)).uiText;
    expect(policeUi).toContain('Money: $17');
    expect(policeUi).toContain('Bribe unavailable: need $25, have $17.');

    await page.keyboard.press('Escape');
    await page.waitForTimeout(160);
    expect((await snapshot(page)).uiText).toContain('Police Encounter');

    const beforeArrest = await readState(page);
    await page.keyboard.press('Enter');
    await waitForUiText(page, 'Arrested');
    const arrested = await waitForState(
      page,
      (state) => state.status === 'arrested',
      'Accept Arrest should transition to arrested',
    );
    expect(arrested.money).toBe(beforeArrest.money);
    expect(arrested.heat).toBe(100);
    expect(arrested.rng).toEqual(beforeArrest.rng);
    expect(arrested.clock).toEqual(beforeArrest.clock);
    expect(arrested.stats.bribesAttempted).toBe(0);
    expect(arrested.police.encounterId).toBeUndefined();

    await clickCanvas(page, 387, 220);
    const restarted = await waitForState(
      page,
      (state) => state.status === 'playing' && state.money === 30 && state.heat === 0,
      'New Game from arrest should restart in a playable state',
    );
    expect(restarted.clock).toEqual({ day: 1, minutes: 480 });
    expect(restarted.player.districtId).toBe('downtown');
    expect(restarted.inventory).toEqual({ 'sour-strawberry': 10 });
    await waitForUiTextAbsent(page, 'Arrested');
    await waitForUiText(page, 'Day 1 08:00');
  });
});
