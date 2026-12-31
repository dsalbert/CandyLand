import {
  SEED_REJECT,
  SEED_SUCCESS,
  clickTitleButton,
  cloneState,
  expect,
  gotoGame,
  holdKeyFor,
  holdKeyUntil,
  moveNearMara,
  openMaraSale,
  pressKeys,
  readState,
  seedFixtureFromNewGame,
  snapshot,
  startNewGame,
  test,
  waitForState,
  waitForTitle,
  waitForUiText,
  waitForUiTextAbsent,
  waitForWorld,
  writeSave,
} from './helpers';

test.describe('gameplay browser flows', () => {
  test('title, new game, HUD, inventory, movement, facing, and blur clearing', async ({
    page,
  }) => {
    await gotoGame(page, { seed: SEED_SUCCESS });
    const title = await snapshot(page);
    expect(title.scenes).toContain('MainMenuScene');
    expect(title.uiText).toContain('CandyLand');
    expect(title.uiText).toContain('New Game');
    expect(title.uiText).toContain('Continue');
    expect(title.uiText).toContain('Load Game');
    expect(title.uiText).not.toContain('Dev seed:');
    expect(title.controls.some((control) => control.id === 'title-dev-seed')).toBe(false);

    await clickTitleButton(page, 'new-game');
    await waitForWorld(page);
    const initial = await readState(page);
    expect(initial.seed).toBe(SEED_SUCCESS);
    expect(initial.status).toBe('playing');
    expect(initial.money).toBe(30);
    expect(initial.heat).toBe(0);
    expect(initial.clock).toEqual({ day: 1, minutes: 480 });
    expect(initial.player).toMatchObject({ districtId: 'downtown', x: 80, y: 96, facing: 'down' });
    expect(initial.inventory).toEqual({ 'sour-strawberry': 10 });
    expect(initial.districts.downtown?.visited).toBe(true);
    expect(initial.districts.uptown?.visited).toBe(false);

    const hud = (await snapshot(page)).uiText;
    expect(hud).toContain('$30');
    expect(hud).toContain('Heat 0 Low');
    expect(hud).toContain('Day 1 08:00');
    expect(hud).toContain('Downtown');
    expect(hud).toContain('Rep 0');

    await page.keyboard.press('KeyI');
    await waitForUiText(page, 'Inventory');
    await waitForUiText(page, 'Sour Strawberry  x10');
    await holdKeyFor(page, 'KeyD', 180);
    await page.waitForTimeout(250);
    expect((await readState(page)).player.x).toBe(initial.player.x);
    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Sour Strawberry  x10');

    await holdKeyUntil(page, 'ArrowRight', (state) => state.player.x >= 92);
    const afterRight = await waitForState(page, (state) => state.player.x >= 92);
    expect(afterRight.player.x).toBeGreaterThanOrEqual(92);
    expect(afterRight.player.facing).toBe('right');

    const beforeDiagonal = afterRight.player;
    await page.keyboard.down('ArrowUp');
    await page.keyboard.down('ArrowRight');
    try {
      await expect
        .poll(async () => {
          const state = await readState(page);
          return (
            state.player.x > beforeDiagonal.x + 6 &&
            state.player.y < beforeDiagonal.y - 6
          );
        })
        .toBe(true);
    } finally {
      await page.keyboard.up('ArrowUp');
      await page.keyboard.up('ArrowRight');
    }
    const diagonal = await readState(page);
    expect(diagonal.player.facing).toBe('right');

    const beforeVertical = diagonal.player;
    await holdKeyUntil(page, 'KeyW', (state) => state.player.y <= beforeVertical.y - 4);
    const afterUp = await waitForState(page, (state) => state.player.y <= beforeVertical.y - 4);
    expect(afterUp.player.facing).toBe('up');
    await holdKeyUntil(page, 'KeyS', (state) => state.player.y >= beforeVertical.y);
    const afterDown = await waitForState(page, (state) => state.player.y >= beforeVertical.y);
    expect(afterDown.player.facing).toBe('down');

    const beforeBlur = afterDown.player.x;
    await page.keyboard.down('ArrowLeft');
    try {
      await expect
        .poll(async () => (await readState(page)).player.x)
        .toBeLessThan(beforeBlur - 2);
      await page.waitForTimeout(250);
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await page.waitForTimeout(450);
      const afterBlur = (await readState(page)).player.x;
      await page.waitForTimeout(450);
      const later = (await readState(page)).player.x;
      expect(afterBlur).toBeLessThan(beforeBlur - 2);
      expect(later).toBe(afterBlur);
    } finally {
      await page.keyboard.up('ArrowLeft').catch(() => undefined);
    }
  });

  test('blocks movement into a collision tile', async ({ page }) => {
    const seeded = await seedFixtureFromNewGame(page, SEED_SUCCESS, (state) => {
      state.player.x = 40;
      state.player.y = 24;
      state.player.facing = 'left';
    });
    expect(seeded.player).toMatchObject({ x: 40, y: 24 });
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);
    const loaded = await readState(page);
    expect(loaded.player).toMatchObject({ x: 40, y: 24, districtId: 'downtown' });

    await holdKeyFor(page, 'ArrowLeft', 600);
    await page.waitForTimeout(250);
    const blocked = await readState(page);
    expect(blocked.player.x).toBeGreaterThanOrEqual(32);
    expect(blocked.player.x).toBeLessThan(40);
    expect(blocked.player.y).toBe(24);
    expect(blocked.player.facing).toBe('left');
  });

  const saleScenarios = [
    {
      seed: SEED_SUCCESS,
      outcome: 'success' as const,
      money: 37,
      heat: 2,
      inventory: 9,
      eventType: 'SaleCompleted',
      oppositeEvent: 'SaleRejected',
      stats: { salesCompleted: 1, salesRejected: 0 },
    },
    {
      seed: SEED_REJECT,
      outcome: 'rejection' as const,
      money: 30,
      heat: 1,
      inventory: 10,
      eventType: 'SaleRejected',
      oppositeEvent: 'SaleCompleted',
      stats: { salesCompleted: 0, salesRejected: 1 },
    },
  ];

  for (const scenario of saleScenarios) {
    test(`NPC dialogue to sale shows deterministic ${scenario.outcome} with ?seed=${scenario.seed}`, async ({
      page,
    }) => {
      await startNewGame(page, scenario.seed);
      await moveNearMara(page);
      await page.keyboard.press('KeyE');
      await waitForUiText(page, 'Sell candy');
      const dialogue = (await snapshot(page)).uiText;
      expect(dialogue).toContain('Mara');
      expect(dialogue).toContain('Hey there! Looking to move some sweets?');
      expect(dialogue).toContain('Sell candy');
      expect(dialogue).toContain('Talk');
      expect(dialogue).toContain('Leave');

      const xBeforeBlocked = (await readState(page)).player.x;
      await holdKeyFor(page, 'KeyD', 180);
      await page.waitForTimeout(220);
      expect((await readState(page)).player.x).toBe(xBeforeBlocked);

      await page.keyboard.press('Enter');
      await waitForUiText(page, 'Street Sale');
      const sale = (await snapshot(page)).uiText;
      expect(sale).toContain('Unit price: $7');
      expect(sale).toContain('Total: $7');
      expect(sale).toContain('Success chance: 70%');
      expect(sale).toContain('Risk: +2 heat (success) / +1 (rejected)');
      expect(sale).toContain('Heat preview: 0 -> 2 success / 0 -> 1 rejected');
      expect(sale).not.toContain('E: Talk to Mara');

      await page.keyboard.press('Enter');
      await waitForUiTextAbsent(page, 'Street Sale');
      const state = await waitForState(
        page,
        (candidate) => candidate.clock.minutes === 490,
        'sale should advance ten minutes',
      );
      expect(state.money).toBe(scenario.money);
      expect(state.heat).toBe(scenario.heat);
      expect(state.reputation).toBe(0);
      expect(state.inventory['sour-strawberry']).toBe(scenario.inventory);
      expect(state.clock).toEqual({ day: 1, minutes: 490 });
      expect(state.stats).toMatchObject(scenario.stats);
      expect(state.npcs.mara).toMatchObject({ interactions: 1 });
      expect(state.flags.firstSaleCompleted).toBe(scenario.outcome === 'success');

      const snap = await snapshot(page);
      const types = snap.events.map((event) => event.type);
      expect(types).toContain(scenario.eventType);
      expect(types).not.toContain(scenario.oppositeEvent);

      const xBeforeMove = state.player.x;
      await holdKeyFor(page, 'ArrowRight', 160);
      await waitForState(page, (candidate) => candidate.player.x > xBeforeMove + 1);
    });
  }

  test('zero-stock sale screen is non-confirmable and changes nothing', async ({ page }) => {
    await startNewGame(page, SEED_SUCCESS);
    const state = cloneState(await readState(page));
    state.inventory = {};
    await writeSave(page, state);
    await page.reload();
    await waitForTitle(page);
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);
    expect((await readState(page)).inventory).toEqual({});

    await openMaraSale(page);
    const saleSnap = await snapshot(page);
    const saleUi = saleSnap.uiText;
    expect(saleUi).toContain('Out of stock - no candy available to sell.');
    expect(saleUi).toContain('Candy: Sour Strawberry    Owned: 0    Heat: 0');
    expect(saleUi).toContain('Sell');
    expect(saleSnap.controls).toEqual(
      expect.arrayContaining([
        { id: 'sale-quantity', enabled: false },
        { id: 'sale-confirm', enabled: false },
        { id: 'sale-cancel', enabled: true },
      ]),
    );
    const before = await readState(page);
    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Street Sale');
    expect(await readState(page)).toEqual(before);
  });

  test('buys candy from the Downtown supplier', async ({ page }) => {
    await startNewGame(page, SEED_SUCCESS);
    await holdKeyUntil(page, 'ArrowRight', (state) => state.player.x >= 146);
    await waitForUiText(page, 'E: Restock from Candy Wholesaler');
    await page.keyboard.press('KeyE');
    await waitForUiText(page, 'Unit cost: $2');
    const supplierUi = (await snapshot(page)).uiText;
    expect(supplierUi).toContain('Candy Wholesaler');
    expect(supplierUi).toContain('Candy: Sour Strawberry');
    expect(supplierUi).toContain('Unit cost: $2    Money: $30');
    expect(supplierUi).toContain('Owned: 10 / 30 cap');
    expect(supplierUi).toContain('Total cost: $2    (owned 10, cap 30)');

    await pressKeys(page, ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight']);
    await waitForUiText(page, 'Total cost: $10    (owned 10, cap 30)');
    await page.keyboard.press('Enter');
    await waitForUiTextAbsent(page, 'Buy Stock');

    const state = await waitForState(page, (candidate) => candidate.money === 20);
    expect(state.inventory['sour-strawberry']).toBe(15);
    expect(state.clock).toEqual({ day: 1, minutes: 485 });
    expect(state.flags.metSupplier).toBe(true);
    expect(state.stats.salesCompleted).toBe(0);
    expect((await snapshot(page)).events.map((event) => event.type)).toContain(
      'StockPurchased',
    );
    await waitForUiText(page, 'E: Restock from Candy Wholesaler');
  });

  test('donates to charity with preview, updates state, and rejects invalid amount', async ({
    page,
  }) => {
    await seedFixtureFromNewGame(page, SEED_SUCCESS, (state) => {
      state.money = 100;
      state.heat = 50;
    });
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);

    await holdKeyUntil(page, 'ArrowRight', (state) => state.player.x >= 195);
    await waitForUiText(page, 'E: Donate to City Charity');
    await page.keyboard.press('KeyE');
    await waitForUiText(page, 'Minimum donation: $5');
    const charityUi = (await snapshot(page)).uiText;
    expect(charityUi).toContain('City Charity');
    expect(charityUi).toContain('Money: $100    Heat: 50    Reputation: 0');
    expect(charityUi).toContain('Minimum donation: $5');

    await page.keyboard.type('25');
    await waitForUiText(page, 'Donate $25: Heat -25 -> 25, Rep +5 -> 5');
    await page.keyboard.press('Enter');
    await waitForUiTextAbsent(page, 'Minimum donation: $5');

    const donated = await waitForState(page, (state) => state.money === 75);
    expect(donated.heat).toBe(25);
    expect(donated.reputation).toBe(5);
    expect(donated.clock).toEqual({ day: 1, minutes: 485 });
    expect(donated.stats.totalDonated).toBe(25);
    expect((await snapshot(page)).events.map((event) => event.type)).toContain(
      'CharityDonated',
    );

    await page.waitForTimeout(220);
    await waitForUiText(page, 'E: Donate to City Charity');
    await page.keyboard.press('KeyE');
    await waitForUiText(page, 'Minimum donation: $5');
    await page.keyboard.type('0');
    await waitForUiText(page, 'Donation must be a positive amount.');
    await page.keyboard.press('Enter');
    await waitForUiText(page, 'Donation must be a positive amount.');
    const unchanged = await readState(page);
    expect(unchanged.money).toBe(75);
    expect(unchanged.heat).toBe(25);
    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Minimum donation: $5');
  });
});
