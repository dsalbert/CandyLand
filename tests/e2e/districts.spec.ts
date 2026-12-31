import {
  SEED_SUCCESS,
  clickPauseButton,
  expect,
  holdKeyUntil,
  openPause,
  pressKeys,
  readState,
  snapshot,
  startNewGame,
  test,
  waitForState,
  waitForUiText,
  waitForUiTextAbsent,
} from './helpers';

test.describe('City Map travel and second district', () => {
  test('pause City Map shows district state, closes back to pause, and travels both ways', async ({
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

    await clickPauseButton(page, 'city-map');
    await waitForUiText(page, 'Current district: Downtown');
    const before = await readState(page);
    const cityMapUi = (await snapshot(page)).uiText;
    expect(cityMapUi).toContain('City Map');
    expect(cityMapUi).toContain('Current district: Downtown');
    expect(cityMapUi).toContain('Travel time: 30 min');
    expect(cityMapUi).toContain('Downtown');
    expect(cityMapUi).toContain('CURRENT');
    expect(cityMapUi).toContain('Uptown');
    expect(cityMapUi).toContain('UNVISITED');
    expect(cityMapUi).toContain('Not visited');
    expect(cityMapUi).toContain('30 min');

    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Current district: Downtown');
    await waitForUiText(page, 'Paused');
    expect(await readState(page)).toEqual(before);

    await clickPauseButton(page, 'city-map');
    await waitForUiText(page, 'Current district: Downtown');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(180);
    expect((await snapshot(page)).uiText).toContain('Current district: Downtown');
    expect(await readState(page)).toEqual(before);

    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const traveled = await waitForState(
      page,
      (state) => state.player.districtId === 'uptown',
      'travel to uptown should complete',
    );
    await waitForUiTextAbsent(page, 'Current district:');
    await waitForUiTextAbsent(page, 'Paused');
    await waitForUiText(page, 'Uptown');
    expect(traveled.player).toMatchObject({
      districtId: 'uptown',
      x: 96,
      y: 112,
      facing: 'down',
    });
    expect(traveled.clock).toEqual({ day: 1, minutes: 510 });
    expect(traveled.districts).toMatchObject({
      downtown: { visited: true },
      uptown: { visited: true },
    });
    expect(traveled.rng).toEqual(before.rng);
    expect(traveled.money).toBe(before.money);
    expect(traveled.heat).toBe(before.heat);
    expect(traveled.inventory).toEqual(before.inventory);
    expect((await snapshot(page)).events.map((event) => event.type)).toContain(
      'DistrictTraveled',
    );

    await openPause(page);
    await clickPauseButton(page, 'city-map');
    await waitForUiText(page, 'Current district: Uptown');
    const uptownMapUi = (await snapshot(page)).uiText;
    expect(uptownMapUi).toContain('Current district: Uptown');
    expect(uptownMapUi).toContain('VISITED');
    await page.keyboard.press('Enter');
    const back = await waitForState(
      page,
      (state) => state.player.districtId === 'downtown',
      'travel back to downtown should complete',
    );
    await waitForUiTextAbsent(page, 'Current district:');
    await waitForUiTextAbsent(page, 'Paused');
    await waitForUiText(page, 'Downtown');
    expect(back.player).toMatchObject({
      districtId: 'downtown',
      x: 80,
      y: 96,
      facing: 'down',
    });
    expect(back.clock).toEqual({ day: 1, minutes: 540 });
    expect(back.districts.downtown?.visited).toBe(true);
    expect(back.districts.uptown?.visited).toBe(true);
    expect(back.rng).toEqual(before.rng);
  });

  test('Uptown supplier, Jules sale, and Uptown charity work after travel', async ({ page }) => {
    await startNewGame(page, SEED_SUCCESS);
    await openPause(page);
    await clickPauseButton(page, 'city-map');
    await waitForUiText(page, 'Current district: Downtown');
    await page.keyboard.press('Enter');
    await waitForState(
      page,
      (state) => state.player.districtId === 'uptown',
      'travel to uptown should complete',
    );
    await waitForUiTextAbsent(page, 'Current district:');

    await holdKeyUntil(page, 'ArrowRight', (state) => state.player.x >= 156);
    await waitForUiText(page, 'E: Restock from Uptown Supplier');
    await page.keyboard.press('KeyE');
    await waitForUiText(page, 'Buy Stock');
    const supplierUi = (await snapshot(page)).uiText;
    expect(supplierUi).toContain('Uptown Supplier');
    expect(supplierUi).toContain('Candy: Salted Caramel');
    expect(supplierUi).toContain('Unit cost: $3    Money: $30');
    expect(supplierUi).toContain('Owned: 0 / 30 cap');
    await page.keyboard.press('Enter');
    await waitForUiTextAbsent(page, 'Buy Stock');
    const afterBuy = await waitForState(page, (state) => state.money === 27);
    expect(afterBuy.inventory).toEqual({
      'sour-strawberry': 10,
      'salted-caramel': 1,
    });
    expect(afterBuy.clock).toEqual({ day: 1, minutes: 515 });

    await holdKeyUntil(page, 'ArrowLeft', (state) => state.player.x <= 145);
    await waitForUiText(page, 'E: Talk to Jules');
    await page.keyboard.press('KeyE');
    await waitForUiText(page, 'Sell candy');
    const julesDialogue = (await snapshot(page)).uiText;
    expect(julesDialogue).toContain('Jules');
    expect(julesDialogue).toContain('Well, look who wandered uptown.');
    await page.keyboard.press('Enter');
    await waitForUiText(page, 'Street Sale');
    const saleUi = (await snapshot(page)).uiText;
    expect(saleUi).toContain('Candy: Salted Caramel');
    expect(saleUi).toContain('Owned: 1');
    expect(saleUi).toContain('Unit price: $11');
    expect(saleUi).toContain('Total: $11');
    expect(saleUi).toContain('Success chance: 75%');
    expect(saleUi).toContain('Risk: +3 heat (success) / +2 (rejected)');
    expect(saleUi).toContain('Heat preview: 0 -> 3 success / 0 -> 2 rejected');

    await page.keyboard.press('Enter');
    await waitForUiTextAbsent(page, 'Street Sale');
    const afterSale = await waitForState(page, (state) => state.money === 38);
    expect(afterSale.inventory).toEqual({ 'sour-strawberry': 10 });
    expect(afterSale.heat).toBe(3);
    expect(afterSale.clock).toEqual({ day: 1, minutes: 525 });
    expect(afterSale.stats.salesCompleted).toBe(1);
    expect(afterSale.npcs.jules).toMatchObject({ interactions: 1, relationship: 1 });

    await page.waitForTimeout(220);
    await holdKeyUntil(page, 'ArrowRight', (state) => state.player.x >= 204);
    await waitForUiText(page, 'E: Donate to Uptown Charity');
    await page.keyboard.press('KeyE');
    await waitForUiText(page, 'Minimum donation: $5');
    const charityUi = (await snapshot(page)).uiText;
    expect(charityUi).toContain('Uptown Charity');
    expect(charityUi).toContain('Money: $38    Heat: 3    Reputation: 0');
    const beforeCharityClose = await readState(page);
    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Minimum donation: $5');
    expect(await readState(page)).toEqual(beforeCharityClose);
  });

  test('travel rejects blocked status paths through keyboard input', async ({ page }) => {
    await startNewGame(page, SEED_SUCCESS);
    await openPause(page);
    await clickPauseButton(page, 'city-map');
    await waitForUiText(page, 'Current district: Downtown');
    await pressKeys(page, ['KeyP', 'KeyI', 'Tab']);
    const mapUi = (await snapshot(page)).uiText;
    expect(mapUi).toContain('Current district: Downtown');
    expect(mapUi).not.toContain('Inventory');
    await page.keyboard.press('Escape');
    await waitForUiText(page, 'Paused');
    await waitForUiTextAbsent(page, 'Current district:');
    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Paused');
  });
});
