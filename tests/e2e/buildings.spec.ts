import {
  CONTENT_VERSION,
  SEED_SUCCESS,
  clickTitleButton,
  eventTypes,
  expect,
  holdKeyUntil,
  openPause,
  readState,
  seedFixtureFromNewGame,
  snapshot,
  test,
  waitForState,
  waitForUiText,
  waitForUiTextAbsent,
  waitForWorld,
} from './helpers';

test.describe('Enterable buildings browser flows', () => {
  test('entering Sweet Spot Candy Shop switches to the interior and exiting returns to the exterior unchanged', async ({
    page,
  }) => {
    await seedFixtureFromNewGame(page, SEED_SUCCESS, (state) => {
      state.player.districtId = 'downtown';
      state.player.x = 104;
      state.player.y = 88;
      state.player.facing = 'up';
    });
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);
    await waitForUiText(page, 'E: Enter Sweet Spot Candy Shop');

    const before = await readState(page);
    expect(before.clock).toEqual({ day: 1, minutes: 480 });
    await page.keyboard.press('KeyE');
    const entered = await waitForState(
      page,
      (state) =>
        'interiorId' in state.player &&
        state.player.interiorId === 'downtown-sweet-spot',
      'entering Sweet Spot should set player.interiorId',
    );
    expect(entered.player).toMatchObject({
      districtId: 'downtown',
      interiorId: 'downtown-sweet-spot',
      x: 88,
      y: 56,
      facing: 'up',
    });
    expect(entered.clock).toEqual(before.clock);
    expect(entered.rng).toEqual(before.rng);
    expect(entered.money).toBe(before.money);
    expect(entered.inventory).toEqual(before.inventory);
    expect(entered.heat).toBe(before.heat);

    const enteredSnap = await snapshot(page);
    expect(eventTypes(enteredSnap)).toContain('BuildingEntered');
    expect(enteredSnap.uiText).toContain('Entered Sweet Spot Candy Shop.');
    await waitForUiText(page, 'Sweet Spot Candy Shop');

    // The spawn is two tiles from the exit; approach the exit tile inside.
    await holdKeyUntil(page, 'ArrowDown', (state) => state.player.y >= 70);
    await waitForUiText(page, 'E: Exit to Downtown');

    const beforeExit = await readState(page);
    await page.keyboard.press('KeyE');
    const exited = await waitForState(
      page,
      (state) => !('interiorId' in state.player),
      'exiting Sweet Spot should clear player.interiorId',
    );
    expect(exited.player).toMatchObject({
      districtId: 'downtown',
      x: 104,
      y: 88,
      facing: 'down',
    });
    expect(exited.clock).toEqual(beforeExit.clock);
    expect(exited.rng).toEqual(beforeExit.rng);
    expect(exited.money).toBe(beforeExit.money);
    expect(exited.inventory).toEqual(beforeExit.inventory);
    expect(exited.heat).toBe(beforeExit.heat);
    await waitForUiText(page, 'E: Enter Sweet Spot Candy Shop');
    const exitedSnap = await snapshot(page);
    expect(eventTypes(exitedSnap)).toContain('BuildingExited');
    expect(exitedSnap.uiText).toContain('Left Sweet Spot Candy Shop.');
  });

  test('loading a save inside a building restores the interior, HUD name, pause, and exit flow', async ({
    page,
  }) => {
    await seedFixtureFromNewGame(page, SEED_SUCCESS, (state) => {
      state.player.districtId = 'downtown';
      state.player.interiorId = 'downtown-sweet-spot';
      state.player.x = 88;
      state.player.y = 56;
      state.player.facing = 'up';
    });
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);
    await waitForUiText(page, 'Sweet Spot Candy Shop');

    const loaded = await readState(page);
    expect(loaded.player).toMatchObject({
      districtId: 'downtown',
      interiorId: 'downtown-sweet-spot',
      x: 88,
      y: 56,
      facing: 'up',
    });
    expect(CONTENT_VERSION).toBe('1.6.0');

    // Existing pause/modal input behavior remains active inside buildings.
    await openPause(page);
    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Paused');

    await holdKeyUntil(page, 'ArrowDown', (state) => state.player.y >= 70);
    await waitForUiText(page, 'E: Exit to Downtown');
    await page.keyboard.press('KeyE');
    const exited = await waitForState(
      page,
      (state) => !('interiorId' in state.player),
      'loaded interior save should exit to the exterior',
    );
    expect(exited.player).toMatchObject({
      districtId: 'downtown',
      x: 104,
      y: 88,
      facing: 'down',
    });
    expect(exited.clock).toEqual({ day: 1, minutes: 480 });
    expect(exited.rng).toEqual(loaded.rng);
    await waitForUiText(page, 'E: Enter Sweet Spot Candy Shop');
  });
});
