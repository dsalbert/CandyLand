import {
  SEED_REJECT,
  SEED_SUCCESS,
  clickCanvas,
  clickPauseButton,
  clickTitleButton,
  eventTypes,
  expect,
  openPause,
  pressKeys,
  readState,
  seedFixtureFromNewGame,
  snapshot,
  startNewGame,
  test,
  waitForState,
  waitForUiText,
  waitForUiTextAbsent,
  waitForWorld,
} from './helpers';

const CHANNELS_ACTION_POINT = { x: 155, y: 314 } as const;

test.describe('Channels screen browser flows', () => {
  test('new game Channels shows active and locked channels, ignores P/I/Tab, and Escape returns to pause unchanged', async ({
    page,
  }) => {
    await startNewGame(page, SEED_SUCCESS);
    await openPause(page);
    await clickPauseButton(page, 'channels');
    await waitForUiText(page, 'Orders cost 20 min');
    const before = await readState(page);
    expect(before.clock).toEqual({ day: 1, minutes: 480 });

    const initial = await snapshot(page);
    const ui = initial.uiText;
    expect(ui).toContain('Channels');
    expect(ui).toContain('Esc: Back');
    expect(ui).toContain(
      'Money: $30    Inventory cap: 30/item    Orders cost 20 min',
    );
    expect(ui).toContain('Street');
    expect(ui).toContain('Active sales channel');
    expect(ui).toContain('ACTIVE');
    expect(ui).toContain('Internet');
    expect(ui).toContain('Unlock: $80');
    expect(ui).toContain('Home');
    expect(ui).toContain('Unlock: $120');
    expect(ui).toContain('Car');
    expect(ui).toContain('Unlock: $200');
    expect(ui).toContain('LOCKED');
    expect(ui).toContain('Price x1 | Risk x1 | Success +0% | Sales 0');
    expect(ui).toContain('Active channels are used from the world.');
    expect(initial.controls).toEqual(
      expect.arrayContaining([
        { id: 'channels-list', enabled: true },
        { id: 'channels-action', enabled: false },
        { id: 'channels-change-candy', enabled: false },
        { id: 'channels-quantity', enabled: false },
        { id: 'channels-cancel', enabled: true },
      ]),
    );

    await pressKeys(page, ['ArrowDown']);
    await waitForUiText(page, 'Requires $80 (have $30).');
    const internet = await snapshot(page);
    expect(internet.uiText).toContain(
      'Unlock: $80 | Price x0.9 | Risk x0.5 | Success +10% | No upkeep',
    );
    expect(internet.uiText).toContain('Unlock requirements: $80');
    expect(internet.uiText).toContain('Requires $80 (have $30).');
    expect(internet.controls).toEqual(
      expect.arrayContaining([{ id: 'channels-action', enabled: false }]),
    );

    await pressKeys(page, ['ArrowDown']);
    await waitForUiText(page, 'Requires $120 (have $30).');
    const home = await snapshot(page);
    expect(home.uiText).toContain(
      'Unlock: $120 | Price x1 | Risk x0.5 | Success +5%',
    );
    expect(home.uiText).toContain('Upkeep $10/day');
    expect(home.uiText).toContain('Capacity +10');
    expect(home.uiText).toContain('Unlock requirements: $120');
    expect(home.controls).toEqual(
      expect.arrayContaining([{ id: 'channels-action', enabled: false }]),
    );

    await pressKeys(page, ['ArrowDown']);
    await waitForUiText(page, 'Requires $200 (have $30).');
    const car = await snapshot(page);
    expect(car.uiText).toContain(
      'Unlock: $200 | Price x1.1 | Risk x0.75 | Success +0%',
    );
    expect(car.uiText).toContain('Upkeep $5/day');
    expect(car.uiText).toContain('Capacity +20');
    expect(car.uiText).toContain('Unlock requirements: $200');
    expect(car.uiText).toContain('LOCKED');
    expect(car.controls).toEqual(
      expect.arrayContaining([{ id: 'channels-action', enabled: false }]),
    );

    await pressKeys(page, ['KeyP', 'KeyI', 'Tab']);
    const afterKeys = await snapshot(page);
    expect(afterKeys.uiText).toContain('Orders cost 20 min');
    expect(afterKeys.uiText).toContain(
      'Unlock: $200 | Price x1.1 | Risk x0.75 | Success +0%',
    );
    expect(afterKeys.uiText).toContain('Upkeep $5/day');
    expect(afterKeys.uiText).toContain('Capacity +20');
    expect(afterKeys.uiText).not.toContain('Sour Strawberry  x10');
    expect(await readState(page)).toEqual(before);

    await page.keyboard.press('Escape');
    await waitForUiText(page, 'Paused');
    await waitForUiTextAbsent(page, 'Orders cost 20 min');
    const afterClose = await readState(page);
    expect(afterClose).toEqual(before);
    expect(afterClose.clock).toEqual({ day: 1, minutes: 480 });
    expect(afterClose.rng).toEqual(before.rng);

    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Paused');
    expect(await readState(page)).toEqual(before);
  });

  test('unlocking Internet and running a successful one-candy order updates state and refreshes Channels in place', async ({
    page,
  }) => {
    await seedFixtureFromNewGame(page, SEED_SUCCESS, (state) => {
      state.money = 300;
    });
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);

    await openPause(page);
    await clickPauseButton(page, 'channels');
    await waitForUiText(
      page,
      'Money: $300    Inventory cap: 30/item    Orders cost 20 min',
    );
    const beforeUnlock = await readState(page);
    expect(beforeUnlock.money).toBe(300);
    expect(beforeUnlock.channels.internet?.unlocked).toBe(false);
    expect(beforeUnlock.clock).toEqual({ day: 1, minutes: 480 });

    await pressKeys(page, ['ArrowDown']);
    await waitForUiText(page, 'Unlock requirements: $80');
    const readyToUnlock = await snapshot(page);
    expect(readyToUnlock.uiText).toContain(
      'Unlock: $80 | Price x0.9 | Risk x0.5 | Success +10% | No upkeep',
    );
    expect(readyToUnlock.controls).toEqual(
      expect.arrayContaining([{ id: 'channels-action', enabled: true }]),
    );

    await clickCanvas(page, CHANNELS_ACTION_POINT.x, CHANNELS_ACTION_POINT.y);
    const afterUnlock = await waitForState(
      page,
      (state) =>
        state.channels.internet?.unlocked === true && state.money === 220,
      'unlocking Internet should deduct $80',
    );
    expect(afterUnlock.money).toBe(220);
    expect(afterUnlock.inventory).toEqual(beforeUnlock.inventory);
    expect(afterUnlock.clock).toEqual(beforeUnlock.clock);
    expect(afterUnlock.rng).toEqual(beforeUnlock.rng);
    expect(afterUnlock.heat).toBe(beforeUnlock.heat);
    expect(afterUnlock.player).toEqual(beforeUnlock.player);
    expect(afterUnlock.channels.internet).toEqual({
      unlocked: true,
      salesCompleted: 0,
    });

    const unlockSnap = await snapshot(page);
    const unlockTypes = eventTypes(unlockSnap);
    expect(unlockTypes).toContain('ChannelUnlocked');
    expect(unlockTypes).toContain('MoneyChanged');
    expect(
      unlockSnap.events
        .filter((event) => event.type === 'ChannelUnlocked')
        .at(-1),
    ).toMatchObject({ type: 'ChannelUnlocked', channelId: 'internet' });
    expect(
      unlockSnap.events
        .filter((event) => event.type === 'MoneyChanged')
        .at(-1),
    ).toMatchObject({ type: 'MoneyChanged', money: 220, delta: -80 });

    await waitForUiText(
      page,
      'Money: $220    Inventory cap: 30/item    Orders cost 20 min',
    );
    const ownedSnap = await snapshot(page);
    expect(ownedSnap.uiText).toContain('OWNED');
    expect(ownedSnap.uiText).toContain('Run Order');
    expect(ownedSnap.uiText).toContain(
      'Price x0.9 | Risk x0.5 | Success +10% | No upkeep | Sales 0',
    );
    expect(ownedSnap.uiText).toContain('Unit price: $6    Total: $6');
    expect(ownedSnap.uiText).toContain(
      'Success: 75%    Risk: +2 (success) / +1 (rejected)',
    );
    expect(ownedSnap.uiText).toContain(
      'Order candy: Sour Strawberry    Owned: 10',
    );
    expect(ownedSnap.controls).toEqual(
      expect.arrayContaining([{ id: 'channels-action', enabled: true }]),
    );

    const beforeOrder = await readState(page);
    await clickCanvas(page, CHANNELS_ACTION_POINT.x, CHANNELS_ACTION_POINT.y);
    const afterOrder = await waitForState(
      page,
      (state) =>
        state.channels.internet?.salesCompleted === 1 && state.money === 226,
      'Internet order should complete',
    );
    expect(afterOrder.inventory).toEqual({ 'sour-strawberry': 9 });
    expect(afterOrder.money).toBe(226);
    expect(afterOrder.heat).toBe(2);
    expect(afterOrder.clock).toEqual({ day: 1, minutes: 500 });
    expect(afterOrder.rng).not.toEqual(beforeOrder.rng);
    expect(afterOrder.stats).toMatchObject({
      salesCompleted: 1,
      salesRejected: 0,
      totalEarned: 6,
    });
    expect(afterOrder.flags.firstSaleCompleted).toBe(true);
    expect(afterOrder.player).toMatchObject({
      level: 1,
      xp: 20,
      skillPoints: 0,
    });
    expect(afterOrder.channels.internet).toEqual({
      unlocked: true,
      salesCompleted: 1,
    });

    const orderSnap = await snapshot(page);
    const orderTypes = eventTypes(orderSnap);
    expect(orderTypes).toContain('PassiveSaleCompleted');
    expect(orderTypes).not.toContain('PassiveSaleRejected');
    expect(
      orderSnap.events
        .filter((event) => event.type === 'PassiveSaleCompleted')
        .at(-1),
    ).toMatchObject({
      type: 'PassiveSaleCompleted',
      channelId: 'internet',
      candyId: 'sour-strawberry',
      quantity: 1,
      unitPrice: 6,
      totalProceeds: 6,
      riskAdded: 2,
      heat: 2,
    });

    await waitForUiText(
      page,
      'Money: $226    Inventory cap: 30/item    Orders cost 20 min',
    );
    const refreshed = await snapshot(page);
    expect(refreshed.uiText).toContain('Channels');
    expect(refreshed.uiText).toContain(
      'Price x0.9 | Risk x0.5 | Success +10% | No upkeep | Sales 1',
    );
    expect(refreshed.uiText).toContain(
      'Order candy: Sour Strawberry    Owned: 9',
    );
    expect(refreshed.uiText).toContain('Unit price: $6    Total: $6');
    expect(refreshed.uiText).toContain(
      'Success: 75%    Risk: +2 (success) / +1 (rejected)',
    );
    expect(refreshed.controls).toEqual(
      expect.arrayContaining([{ id: 'channels-action', enabled: true }]),
    );
  });

  test('rejected Internet order with ?seed=lucky keeps stock, money, and XP while advancing heat and time', async ({
    page,
  }) => {
    await seedFixtureFromNewGame(page, SEED_REJECT, (state) => {
      state.money = 300;
    });
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);

    await openPause(page);
    await clickPauseButton(page, 'channels');
    await waitForUiText(
      page,
      'Money: $300    Inventory cap: 30/item    Orders cost 20 min',
    );
    await pressKeys(page, ['ArrowDown']);
    await waitForUiText(page, 'Unlock requirements: $80');
    await clickCanvas(page, CHANNELS_ACTION_POINT.x, CHANNELS_ACTION_POINT.y);
    await waitForState(
      page,
      (state) =>
        state.channels.internet?.unlocked === true && state.money === 220,
      'unlocking Internet should deduct $80',
    );
    await waitForUiText(
      page,
      'Money: $220    Inventory cap: 30/item    Orders cost 20 min',
    );

    const beforeOrder = await readState(page);
    await clickCanvas(page, CHANNELS_ACTION_POINT.x, CHANNELS_ACTION_POINT.y);
    const afterOrder = await waitForState(
      page,
      (state) =>
        state.stats.salesRejected === 1 && state.clock.minutes === 500,
      'lucky Internet order should be rejected',
    );
    expect(afterOrder.money).toBe(220);
    expect(afterOrder.inventory).toEqual({ 'sour-strawberry': 10 });
    expect(afterOrder.heat).toBe(1);
    expect(afterOrder.clock).toEqual({ day: 1, minutes: 500 });
    expect(afterOrder.rng).not.toEqual(beforeOrder.rng);
    expect(afterOrder.player).toMatchObject({
      level: 1,
      xp: 0,
      skillPoints: 0,
    });
    expect(afterOrder.stats).toMatchObject({
      salesCompleted: 0,
      salesRejected: 1,
      totalEarned: 0,
    });
    expect(afterOrder.channels.internet).toEqual({
      unlocked: true,
      salesCompleted: 0,
    });

    const rejectedSnap = await snapshot(page);
    const rejectedTypes = eventTypes(rejectedSnap);
    expect(rejectedTypes).toContain('PassiveSaleRejected');
    expect(rejectedTypes).not.toContain('PassiveSaleCompleted');
    expect(
      rejectedSnap.events
        .filter((event) => event.type === 'PassiveSaleRejected')
        .at(-1),
    ).toMatchObject({
      type: 'PassiveSaleRejected',
      channelId: 'internet',
      candyId: 'sour-strawberry',
      quantity: 1,
      riskAdded: 1,
      heat: 1,
    });
    expect(
      rejectedSnap.events
        .filter((event) => event.type === 'NotificationRaised')
        .at(-1),
    ).toMatchObject({
      type: 'NotificationRaised',
      code: 'PASSIVE_SALE_REJECTED',
      message: 'The order was turned down.',
    });

    await waitForUiText(
      page,
      'Money: $220    Inventory cap: 30/item    Orders cost 20 min',
    );
    await waitForUiText(
      page,
      'Order via Internet rejected. Heat +1; time advanced.',
    );
    const refreshed = await snapshot(page);
    expect(refreshed.uiText).toContain(
      'Price x0.9 | Risk x0.5 | Success +10% | No upkeep | Sales 0',
    );
    expect(refreshed.uiText).toContain(
      'Order candy: Sour Strawberry    Owned: 10',
    );
    expect(refreshed.uiText).toContain(
      'Success: 75%    Risk: +2 (success) / +1 (rejected)',
    );
  });
});
