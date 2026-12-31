import {
  BASE_PATH,
  SEED_SUCCESS,
  clickCanvas,
  clickPauseButton,
  expect,
  gotoGame,
  openPause,
  readState,
  snapshot,
  startNewGame,
  test,
  waitForTitle,
  waitForUiText,
  waitForUiTextAbsent,
  waitForWorld,
} from './helpers';

test.describe('production build browser harness', () => {
  test('omits the QA bridge when ?qa=1 is absent', async ({ page }) => {
    await page.goto(`${BASE_PATH}?seed=${SEED_SUCCESS}`);
    await expect(page.locator('#game-root canvas')).toBeVisible();
    const bridgeType = await page.evaluate(
      () => typeof (window as unknown as { __CANDYLAND_QA__?: unknown }).__CANDYLAND_QA__,
    );
    expect(bridgeType).toBe('undefined');
    await page.keyboard.press('Enter');
    await expect(page.locator('#game-root canvas')).toBeVisible();
  });

  test('serves the production build under /candyland with relative assets and both maps', async ({
    page,
    pageMonitor,
  }) => {
    await gotoGame(page, { seed: SEED_SUCCESS });
    await expect(page.locator('#game-root canvas')).toBeVisible();

    const assetResponses = pageMonitor.responses.filter((entry) =>
      entry.url.includes('/assets/'),
    );
    expect(assetResponses.length).toBeGreaterThan(0);
    for (const entry of assetResponses) {
      expect(entry.status, `${entry.url} should return 200`).toBe(200);
      expect(new URL(entry.url).pathname.startsWith('/candyland/assets/')).toBe(true);
    }

    const mapPaths = pageMonitor.responses
      .map((entry) => new URL(entry.url).pathname)
      .filter((pathname) => pathname.endsWith('.tmj'));
    expect(mapPaths).toEqual(
      expect.arrayContaining([
        '/candyland/assets/maps/downtown.tmj',
        '/candyland/assets/maps/uptown.tmj',
      ]),
    );

    const fontPaths = pageMonitor.responses
      .map((entry) => new URL(entry.url).pathname)
      .filter((pathname) => pathname.includes('/assets/fonts/'));
    expect(fontPaths).toEqual(
      expect.arrayContaining([
        '/candyland/assets/fonts/candyland.fnt',
        '/candyland/assets/fonts/candyland.png',
      ]),
    );

    const origin = new URL(page.url()).origin;
    for (const entry of pageMonitor.responses) {
      if (!entry.url.startsWith('http://') && !entry.url.startsWith('https://')) {
        continue;
      }
      const parsed = new URL(entry.url);
      if (parsed.origin === origin) {
        expect(
          parsed.pathname.startsWith('/candyland/'),
          `${entry.url} should stay under /candyland/`,
        ).toBe(true);
      }
    }
  });

  test('redirects /candyland to the base path while preserving query parameters', async ({
    page,
  }) => {
    await page.goto('/candyland?seed=lucky&qa=1');
    await waitForTitle(page);
    expect(page.url()).toContain('/candyland/?seed=lucky&qa=1');
    await page.keyboard.press('Enter');
    await waitForWorld(page);
    expect((await readState(page)).seed).toBe('lucky');
  });

  test('QA bridge snapshot is read-only for state, events, and storage', async ({ page }) => {
    await startNewGame(page, SEED_SUCCESS);

    const first = await snapshot(page);
    expect(first.state).not.toBeNull();
    expect(first.events.map((event) => event.type)).toContain('GameStarted');
    expect(first.scenes).toEqual(expect.arrayContaining(['WorldScene', 'UIScene']));
    expect(first.uiText).toContain('$30');
    expect(first.uiText).toContain('Heat 0 Low');
    expect(first.uiText).toContain('Day 1 08:00');
    expect(first.uiText).toContain('Downtown');

    await page.waitForTimeout(150);
    const second = await snapshot(page);
    expect(second.state).toEqual(first.state);
    expect(second.events).toEqual(first.events);
    const storageKeys = await page.evaluate(() => Object.keys(window.localStorage));
    expect(storageKeys).toEqual([]);
  });

  test('fits the canvas and HUD at 1920x1080', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await gotoGame(page, { seed: SEED_SUCCESS });
    await page.keyboard.press('Enter');
    await waitForWorld(page);

    const box = await page.locator('#game-root canvas').boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    expect(box.width).toBeLessThanOrEqual(1920);
    expect(box.height).toBeLessThanOrEqual(1080);
    expect(box.width).toBeGreaterThanOrEqual(1900);
    expect(box.height).toBeGreaterThanOrEqual(1060);
    expect(Math.abs(box.width / box.height - 16 / 9)).toBeLessThan(0.02);

    const state = await readState(page);
    expect(state.status).toBe('playing');
    const ui = (await snapshot(page)).uiText;
    expect(ui).toContain('Downtown');
    expect(ui).toContain('$30');
    expect(ui).toContain('Day 1 08:00');
  });

  test('shows the accessible WebGL fallback and starts no game when WebGL is unavailable', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function patchedGetContext(
        this: HTMLCanvasElement,
        contextId: string,
        ...args: unknown[]
      ) {
        if (contextId === 'webgl' || contextId === 'webgl2' || contextId === 'experimental-webgl') {
          return null;
        }
        return (original as (...params: unknown[]) => unknown).call(
          this,
          contextId,
          ...args,
        );
      } as typeof HTMLCanvasElement.prototype.getContext;
    });

    await page.goto(`${BASE_PATH}?seed=${SEED_SUCCESS}`);
    const fallback = page.locator('section.fallback[role="alert"]');
    await expect(fallback).toBeVisible();
    await expect(fallback.getByRole('heading', { level: 1 })).toHaveText(
      'CandyLand requires WebGL',
    );
    await expect(fallback).toContainText('This game needs a browser with WebGL enabled.');
    await expect(page.locator('#game-root canvas')).toHaveCount(0);
    const bridgeType = await page.evaluate(
      () => typeof (window as unknown as { __CANDYLAND_QA__?: unknown }).__CANDYLAND_QA__,
    );
    expect(bridgeType).toBe('undefined');
  });

  test('unlocks audio only after the title gesture and toggles mute in pause', async ({
    page,
  }) => {
    await gotoGame(page, { seed: SEED_SUCCESS });
    const before = await snapshot(page);
    expect(before.audio).toMatchObject({
      unlocked: false,
      muted: false,
      hasContext: false,
    });

    await page.keyboard.press('Enter');
    await waitForWorld(page);
    const afterStart = await snapshot(page);
    expect(afterStart.audio.unlocked).toBe(true);
    expect(afterStart.audio.hasContext).toBe(true);
    expect(afterStart.audio.muted).toBe(false);

    await openPause(page);
    await waitForUiText(page, 'Sound: On');
    await clickPauseButton(page, 'mute');
    await expect
      .poll(async () => (await snapshot(page)).audio.muted)
      .toBe(true);
    await waitForUiText(page, 'Sound: Off (Mute)');

    await clickPauseButton(page, 'mute');
    await expect
      .poll(async () => (await snapshot(page)).audio.muted)
      .toBe(false);
    await waitForUiText(page, 'Sound: On');

    await clickCanvas(page, 320, 108);
    await waitForUiTextAbsent(page, 'Paused');
    await expect(page.locator('#game-root canvas')).toBeVisible();
  });
});
