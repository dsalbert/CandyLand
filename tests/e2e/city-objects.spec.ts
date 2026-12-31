import {
  CONTENT_VERSION,
  CURRENT_SCHEMA_VERSION,
  SEED_SUCCESS,
  clickCanvas,
  clickTitleButton,
  eventTypes,
  expect,
  pressKeys,
  readState,
  readStoredSave,
  seedFixtureFromNewGame,
  snapshot,
  test,
  waitForState,
  waitForStoredSave,
  waitForUiText,
  waitForUiTextAbsent,
  waitForWorld,
} from './helpers';

const CITY_OBJECT_REST_POINT = { x: 199, y: 285 } as const;

test.describe('Interactive city objects', () => {
  test('inspect landmark opens a close-only modal that ignores shortcuts and closes to the world', async ({
    page,
  }) => {
    await seedFixtureFromNewGame(page, SEED_SUCCESS, (state) => {
      state.player.districtId = 'downtown';
      state.player.x = 360;
      state.player.y = 200;
      state.player.facing = 'right';
    });
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);
    await waitForUiText(page, 'E: Inspect Candy Plaza Fountain');

    await page.keyboard.press('KeyE');
    await waitForUiText(page, 'Coins glint beneath the fountain water.');
    const opened = await snapshot(page);
    expect(opened.uiText).toContain('Candy Plaza Fountain');
    expect(opened.uiText).toContain('Esc: Close');
    expect(opened.uiText).toContain(
      'Enter / E / Space: Close    Esc: Close',
    );
    expect(opened.controls).toEqual(
      expect.arrayContaining([
        { id: 'city-object-close', enabled: true },
      ]),
    );
    expect(
      opened.controls.some((control) => control.id === 'city-object-rest'),
    ).toBe(false);

    const before = await readState(page);
    expect(before.clock).toEqual({ day: 1, minutes: 480 });
    await pressKeys(page, ['KeyP', 'KeyI', 'Tab']);
    expect((await snapshot(page)).uiText).toContain('Candy Plaza Fountain');
    expect(await readState(page)).toEqual(before);

    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Coins glint beneath the fountain water.');
    await waitForUiText(page, 'E: Inspect Candy Plaza Fountain');
    const after = await readState(page);
    expect(after).toEqual(before);
    expect(after.rng).toEqual(before.rng);
  });

  test('resting on Plaza Bench previews 60 minutes, decays heat across the hour, autosaves, and closes', async ({
    page,
  }) => {
    await seedFixtureFromNewGame(page, SEED_SUCCESS, (state) => {
      state.player.districtId = 'downtown';
      state.player.x = 312;
      state.player.y = 232;
      state.player.facing = 'left';
      state.heat = 40;
      state.clock = { day: 1, minutes: 1425 };
    });
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);
    await waitForUiText(page, 'E: Sit on Plaza Bench');

    await page.keyboard.press('KeyE');
    await waitForUiText(
      page,
      'Time: Day 1 23:45 -> Day 2 00:45 (60 min)',
    );
    const opened = await snapshot(page);
    expect(opened.uiText).toContain('Plaza Bench');
    expect(opened.uiText).toContain('Rest for 60 min');
    expect(opened.uiText).toContain('Esc: Close');
    expect(opened.controls).toEqual(
      expect.arrayContaining([
        { id: 'city-object-rest', enabled: true },
        { id: 'city-object-close', enabled: true },
      ]),
    );
    const before = await readState(page);
    expect(before.clock).toEqual({ day: 1, minutes: 1425 });
    expect(before.heat).toBe(40);

    await pressKeys(page, ['KeyP', 'KeyI', 'Tab']);
    expect(await readState(page)).toEqual(before);
    expect((await snapshot(page)).uiText).toContain('Rest for 60 min');

    await clickCanvas(page, CITY_OBJECT_REST_POINT.x, CITY_OBJECT_REST_POINT.y);
    await waitForUiTextAbsent(page, 'Rest for 60 min');
    const restResult = await waitForState(
      page,
      (state) => state.clock.day === 2 && state.clock.minutes === 45,
      'rest should advance the clock by 60 minutes across midnight',
    );
    expect(restResult.clock).toEqual({ day: 2, minutes: 45 });
    expect(restResult.heat).toBe(39);
    expect(restResult.money).toBe(before.money);
    expect(restResult.inventory).toEqual(before.inventory);
    expect(restResult.rng).toEqual(before.rng);

    const events = await snapshot(page);
    const types = eventTypes(events);
    expect(types).toEqual(
      expect.arrayContaining([
        'ClockAdvanced',
        'HeatDecayed',
        'HeatChanged',
      ]),
    );
    expect(
      events.events.find((event) => event.type === 'HeatDecayed'),
    ).toMatchObject({ type: 'HeatDecayed', amount: 1, heat: 39 });

    const autosave = await waitForStoredSave(page, 'autosave');
    expect(autosave.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(autosave.contentVersion).toBe(CONTENT_VERSION);
    expect(CONTENT_VERSION).toBe('1.6.0');
    expect(autosave.state.clock).toEqual({ day: 2, minutes: 45 });
    expect(autosave.state.heat).toBe(39);
    expect(autosave.state.rng).toEqual(before.rng);
    const manual = await readStoredSave(page, 'slot-1');
    expect(manual?.state.clock).toEqual({ day: 1, minutes: 1425 });
    await waitForUiText(page, 'E: Sit on Plaza Bench');
  });
});
