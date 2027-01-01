import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  CONTENT_VERSION,
  CURRENT_SCHEMA_VERSION,
  SEED_SUCCESS,
  clickPauseButton,
  clickSaveLoadButton,
  clickSaveSlotRow,
  clickTitleButton,
  cloneState,
  expect,
  gotoGame,
  openPause,
  openSaveLoadFromPause,
  readState,
  readStoredSave,
  sellOneToMara,
  snapshot,
  startNewGame,
  test,
  waitForState,
  waitForStoredSave,
  waitForTitle,
  waitForUiText,
  waitForUiTextAbsent,
  waitForWorld,
  writeSave,
} from './helpers';

test.describe('browser saves, export/import, and migration', () => {
  test('saves through pause, reloads, continues, and exports JSON downloads', async ({
    page,
  }) => {
    await startNewGame(page, SEED_SUCCESS);
    await sellOneToMara(page);
    const played = await waitForState(page, (state) => state.money === 37);
    expect(played.clock).toEqual({ day: 1, minutes: 490 });

    await openPause(page);
    await clickPauseButton(page, 'save');
    await waitForUiText(page, 'Save / Load');
    await clickSaveSlotRow(page, 0);
    await clickSaveLoadButton(page, 'save');
    const stored = await waitForStoredSave(page, 'slot-1');
    await waitForUiText(page, 'Saved to Slot 1.');
    expect(stored.format).toBe('candyland-save');
    expect(CURRENT_SCHEMA_VERSION).toBe(6);
    expect(stored.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(stored.contentVersion).toBe(CONTENT_VERSION);
    expect(stored.slotId).toBe('slot-1');
    expect(stored.saveId.length).toBeGreaterThan(0);
    expect(stored.state.money).toBe(37);
    expect(stored.state.heat).toBe(2);
    expect(stored.state.clock).toEqual({ day: 1, minutes: 490 });
    expect(stored.state.inventory['sour-strawberry']).toBe(9);

    await page.keyboard.press('Escape');
    await waitForUiText(page, 'Paused');
    await page.waitForTimeout(200);
    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Paused');

    await page.reload();
    await waitForTitle(page);
    await waitForUiText(page, 'Continue: Slot 1 - Day 1, $37');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);
    const restored = await waitForState(page, (state) => state.money === 37);
    expect(restored.seed).toBe(SEED_SUCCESS);
    expect(restored.heat).toBe(2);
    expect(restored.clock).toEqual({ day: 1, minutes: 490 });
    expect(restored.inventory['sour-strawberry']).toBe(9);
    expect(restored.stats.salesCompleted).toBe(1);
    expect((await snapshot(page)).events.map((event) => event.type)).toContain(
      'GameLoaded',
    );

    await openPause(page);
    await clickPauseButton(page, 'save');
    await waitForUiText(page, 'Save / Load');
    await clickSaveSlotRow(page, 0);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      clickSaveLoadButton(page, 'export'),
    ]);
    expect(download.suggestedFilename()).toBe('candyland-slot-1.json');
    const downloadPath = await download.path();
    expect(downloadPath).not.toBeNull();
    if (!downloadPath) return;
    const exported = JSON.parse(readFileSync(downloadPath, 'utf8')) as unknown;
    expect(exported).toEqual(stored);
    await waitForUiText(page, 'Exported Slot 1.');

    const [activeDownload] = await Promise.all([
      page.waitForEvent('download'),
      clickSaveLoadButton(page, 'exportActive'),
    ]);
    expect(activeDownload.suggestedFilename()).toBe('candyland-active-session.json');
    const activePath = await activeDownload.path();
    expect(activePath).not.toBeNull();
    if (!activePath) return;
    const active = JSON.parse(readFileSync(activePath, 'utf8')) as {
      format: string;
      schemaVersion: number;
      contentVersion: string;
      slotId: string;
      state: { money: number; seed: string };
    };
    expect(active.format).toBe('candyland-save');
    expect(active.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(active.contentVersion).toBe(CONTENT_VERSION);
    expect(active.slotId).toBe('slot-1');
    expect(active.state.money).toBe(37);
    expect(active.state.seed).toBe(SEED_SUCCESS);
  });

  test('imports through file chooser with target-slot override and rejects malformed/overwrite imports', async ({
    page,
  }, testInfo) => {
    await startNewGame(page, SEED_SUCCESS);
    await sellOneToMara(page);
    await waitForState(page, (state) => state.money === 37);
    await openSaveLoadFromPause(page);
    await clickSaveSlotRow(page, 0);
    await clickSaveLoadButton(page, 'save');
    const storedSlot1 = await waitForStoredSave(page, 'slot-1');
    const validPath = testInfo.outputPath('candyland-slot-1.json');
    writeFileSync(validPath, JSON.stringify(storedSlot1), 'utf8');
    const malformedPath = testInfo.outputPath('malformed.json');
    writeFileSync(malformedPath, '{not valid json', 'utf8');

    await clickSaveSlotRow(page, 1);
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      clickSaveLoadButton(page, 'import'),
    ]);
    await chooser.setFiles(validPath);
    const importedSlot2 = await waitForStoredSave(page, 'slot-2');
    await waitForUiText(page, 'Imported into Slot 2.');
    expect(importedSlot2.slotId).toBe('slot-2');
    expect(importedSlot2.saveId).toBe(storedSlot1.saveId);
    expect(importedSlot2.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(importedSlot2.state).toEqual(storedSlot1.state);
    const importedSlot2Raw = JSON.stringify(importedSlot2);

    await clickSaveSlotRow(page, 2);
    const [malformedChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      clickSaveLoadButton(page, 'import'),
    ]);
    await malformedChooser.setFiles(malformedPath);
    await waitForUiText(page, 'Import failed');
    expect(await readStoredSave(page, 'slot-3')).toBeNull();
    const stateAfterMalformed = await readState(page);
    expect(stateAfterMalformed.money).toBe(37);

    await clickSaveSlotRow(page, 1);
    await clickSaveLoadButton(page, 'import');
    await waitForUiText(page, 'Overwrite with import?');
    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Overwrite with import?');
    expect(JSON.stringify(await readStoredSave(page, 'slot-2'))).toBe(importedSlot2Raw);

    await clickSaveLoadButton(page, 'import');
    await waitForUiText(page, 'Overwrite with import?');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(50);
    const [overwriteChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.keyboard.press('Enter'),
    ]);
    await overwriteChooser.setFiles(malformedPath);
    await waitForUiText(page, 'Import failed');
    expect(JSON.stringify(await readStoredSave(page, 'slot-2'))).toBe(importedSlot2Raw);

    await clickSaveSlotRow(page, 0);
    await clickSaveLoadButton(page, 'delete');
    await waitForUiText(page, 'Delete save?');
    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Delete save?');
    expect(await readStoredSave(page, 'slot-1')).not.toBeNull();
    await clickSaveLoadButton(page, 'delete');
    await waitForUiText(page, 'Delete save?');
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(50);
    await page.keyboard.press('Enter');
    await waitForUiText(page, 'Deleted Slot 1.');
    await expect
      .poll(async () => (await readStoredSave(page, 'slot-1')) === null)
      .toBe(true);
    expect(await readStoredSave(page, 'slot-2')).not.toBeNull();
  });

  test('imports and loads a legacy schema v1 save through v2/v3/v4/v5 to v6', async ({ page }) => {
    await gotoGame(page, { seed: SEED_SUCCESS });
    await clickTitleButton(page, 'load-game');
    await waitForUiText(page, 'Save / Load');
    await clickSaveSlotRow(page, 2);
    const fixturePath = resolve(process.cwd(), 'tests/fixtures/saves/v1-downtown.json');
    const legacySource = readFileSync(fixturePath, 'utf8');
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      clickSaveLoadButton(page, 'import'),
    ]);
    await chooser.setFiles(fixturePath);
    const migrated = await waitForStoredSave(page, 'slot-3');
    await waitForUiText(page, 'Imported into Slot 3.');
    expect(migrated.format).toBe('candyland-save');
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(migrated.contentVersion).toBe('1.0.0');
    expect(migrated.slotId).toBe('slot-3');
    expect(migrated.saveId).toBe('save-legacy-v1');
    expect(migrated.savedAt).toBe('2026-06-01T10:00:00.000Z');
    expect(migrated.playtimeMs).toBe(12345);
    expect(migrated.state.money).toBe(42);
    expect(migrated.state.heat).toBe(7);
    expect(migrated.state.reputation).toBe(3);
    expect(migrated.state.status).toBe('playing');
    expect(migrated.state.jail).toBeUndefined();
    expect(migrated.state.clock).toEqual({ day: 2, minutes: 600 });
    expect(migrated.state.player).toMatchObject({
      districtId: 'downtown',
      x: 112,
      y: 96,
      facing: 'left',
    });
    expect(migrated.state.inventory).toEqual({ 'sour-strawberry': 4 });
    expect(migrated.state.districts).toEqual({
      downtown: { visited: true },
      uptown: { visited: false },
    });
    expect(migrated.state.npcs).toEqual({
      mara: { relationship: 4, interactions: 9 },
      jules: { relationship: 0, interactions: 0 },
    });
    expect(migrated.state.channels).toEqual({
      street: { unlocked: true, salesCompleted: 3 },
      internet: { unlocked: false, salesCompleted: 0 },
      home: { unlocked: false, salesCompleted: 0 },
      car: { unlocked: false, salesCompleted: 0 },
    });
    const archivedSource = JSON.parse(legacySource) as { schemaVersion: number };
    expect(archivedSource.schemaVersion).toBe(1);

    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Save / Load');
    await waitForTitle(page);
    await waitForUiText(page, 'Continue: Slot 3 - Day 2, $42');
    await clickTitleButton(page, 'load-game');
    await waitForUiText(page, 'Save / Load');
    await clickSaveSlotRow(page, 2);
    await clickSaveLoadButton(page, 'load');
    await waitForUiTextAbsent(page, 'Save / Load');
    await waitForWorld(page);
    const loaded = await waitForState(
      page,
      (state) => state.clock.day === 2 && state.money === 42,
      'migrated save should load',
    );
    expect(loaded.heat).toBe(7);
    expect(loaded.reputation).toBe(3);
    expect(loaded.status).toBe('playing');
    expect(loaded.jail).toBeUndefined();
    expect(loaded.clock).toEqual({ day: 2, minutes: 600 });
    expect(loaded.player).toMatchObject({
      districtId: 'downtown',
      x: 112,
      y: 96,
      facing: 'left',
    });
    expect(loaded.inventory).toEqual({ 'sour-strawberry': 4 });
    expect(loaded.districts.uptown?.visited).toBe(false);
    expect(loaded.npcs.jules).toEqual({ relationship: 0, interactions: 0 });
    expect(loaded.channels.internet).toEqual({ unlocked: false, salesCompleted: 0 });
    expect((await snapshot(page)).events.map((event) => event.type)).toContain(
      'GameLoaded',
    );
  });

  test('migrates a legacy schema v3 arrested save to jailed schema v6 with terms and confiscation', async ({
    page,
  }) => {
    await startNewGame(page, SEED_SUCCESS);
    const legacy = cloneState(await readState(page));
    legacy.status = 'arrested';
    legacy.clock = { day: 1, minutes: 480 };
    legacy.money = 100;
    legacy.heat = 100;
    legacy.inventory = { 'sour-strawberry': 10 };
    delete legacy.jail;
    delete legacy.police.encounterId;
    await writeSave(page, legacy, {
      slotId: 'slot-1',
      schemaVersion: 3,
      contentVersion: '1.3.0',
      saveId: 'save-legacy-v3-arrested',
      savedAt: '2026-12-31T12:00:00.000Z',
    });
    await page.reload();
    await waitForTitle(page);
    await waitForUiText(page, 'Continue: Slot 1 - Day 1, $100');
    const beforeLoad = await readStoredSave(page, 'slot-1');
    expect(beforeLoad?.schemaVersion).toBe(3);
    expect(beforeLoad?.contentVersion).toBe('1.3.0');

    await clickTitleButton(page, 'continue');
    await waitForWorld(page);
    await waitForUiText(page, 'Pay Bail');
    const loaded = await waitForState(
      page,
      (state) => state.status === 'jailed',
      'legacy arrested save should migrate to jailed state',
    );
    expect(loaded.jail).toEqual({ releaseDay: 2, bailAmount: 100, trialUsed: false });
    expect(loaded.money).toBe(75);
    expect(loaded.inventory).toEqual({ 'sour-strawberry': 5 });
    expect(loaded.heat).toBe(25);
    expect(loaded.clock).toEqual({ day: 1, minutes: 480 });
    expect(loaded.rng).toEqual(legacy.rng);
    const jailUi = (await snapshot(page)).uiText;
    expect(jailUi).toContain('Pay Bail');
    expect(jailUi).toContain('Serve Time');
    expect(jailUi).toContain('Load Game');
    expect(jailUi).toContain('New Game');
    expect(jailUi).toContain('$100');
    expect((await snapshot(page)).events.map((event) => event.type)).toContain(
      'GameLoaded',
    );

    // Stored raw data remains schema 3/content 1.3.0 until a new save is written.
    const afterLoad = await readStoredSave(page, 'slot-1');
    expect(afterLoad?.schemaVersion).toBe(3);
    expect(afterLoad?.contentVersion).toBe('1.3.0');
    expect(afterLoad?.state.status).toBe('arrested');
  });

  test('isolates corrupt slots and still loads valid slots', async ({ page }) => {
    await startNewGame(page, SEED_SUCCESS);
    const state = await readState(page);
    await writeSave(page, state, { slotId: 'slot-1', saveId: 'save-valid' });
    await page.evaluate(() => {
      window.localStorage.setItem('candyland:save:slot-2', '{bad json');
    });
    await page.reload();
    await waitForTitle(page);
    await clickTitleButton(page, 'load-game');
    await waitForUiText(page, 'Save / Load');
    await waitForUiText(page, 'CORRUPT');
    expect((await snapshot(page)).uiText).toContain('Corrupt save data');
    expect((await snapshot(page)).uiText).toContain('Day 1');
    await clickSaveSlotRow(page, 0);
    await clickSaveLoadButton(page, 'load');
    await waitForUiTextAbsent(page, 'Save / Load');
    await waitForWorld(page);
    const loaded = await waitForState(page, (candidate) => candidate.money === 30);
    expect(loaded.seed).toBe(SEED_SUCCESS);
    expect((await snapshot(page)).uiText).toContain('Day 1 08:00');
  });
});
