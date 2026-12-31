import {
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

const SKILLS_LEARN_POINT = { x: 171, y: 280 } as const;

test.describe('Skills screen browser flows', () => {
  test('new game Skills shows locked rows and inline reason, ignores P/I/Tab, and Escape returns to pause unchanged', async ({
    page,
  }) => {
    await startNewGame(page, SEED_SUCCESS);
    await openPause(page);
    await clickPauseButton(page, 'skills');
    await waitForUiText(page, 'Learning a skill costs 15 min.');
    const before = await readState(page);
    expect(before.clock).toEqual({ day: 1, minutes: 480 });

    const initial = await snapshot(page);
    const ui = initial.uiText;
    expect(ui).toContain('Skills');
    expect(ui).toContain('Esc: Back');
    expect(ui).toContain('Level 1    XP 0/100    Skill Points 0');
    expect(ui).toContain('Learning a skill costs 15 min.');
    expect(ui).toContain('Smooth Talker  Rank 0/5');
    expect(ui).toContain('Sale bonus +0%  Next +3%');
    expect(ui).toContain('Cold Reader  Rank 0/3');
    expect(ui).toContain('Sale bonus +0%  Next +5%');
    expect(ui).toContain('LOCKED');
    expect(ui).toContain('No skill points available.');
    expect(ui).toContain('Learn Skill');
    expect(ui).toContain('Cancel');
    expect(initial.controls).toEqual(
      expect.arrayContaining([
        { id: 'skills-list', enabled: true },
        { id: 'skills-learn', enabled: false },
        { id: 'skills-cancel', enabled: true },
      ]),
    );

    await pressKeys(page, ['KeyP', 'KeyI', 'Tab']);
    const afterKeys = await snapshot(page);
    expect(afterKeys.uiText).toContain('Level 1    XP 0/100    Skill Points 0');
    expect(afterKeys.uiText).toContain('Smooth Talker  Rank 0/5');
    expect(afterKeys.uiText).not.toContain('Inventory');
    expect(await readState(page)).toEqual(before);

    await page.keyboard.press('Escape');
    await waitForUiText(page, 'Paused');
    await waitForUiTextAbsent(page, 'Learning a skill costs 15 min.');
    await waitForUiTextAbsent(page, 'Smooth Talker  Rank 0/5');
    const afterClose = await readState(page);
    expect(afterClose).toEqual(before);
    expect(afterClose.clock).toEqual({ day: 1, minutes: 480 });
    expect(afterClose.rng).toEqual(before.rng);

    await page.keyboard.press('Escape');
    await waitForUiTextAbsent(page, 'Paused');
    expect(await readState(page)).toEqual(before);
  });

  test('learning Smooth Talker spends a skill point, advances time, and refreshes in place', async ({
    page,
  }) => {
    await seedFixtureFromNewGame(page, SEED_SUCCESS, (state) => {
      state.player.level = 2;
      state.player.xp = 0;
      state.player.skillPoints = 1;
    });
    await waitForUiText(page, 'Continue: Slot 1');
    await clickTitleButton(page, 'continue');
    await waitForWorld(page);

    await openPause(page);
    await clickPauseButton(page, 'skills');
    await waitForUiText(page, 'Learning a skill costs 15 min.');

    const before = await readState(page);
    expect(before.player).toMatchObject({ level: 2, xp: 0, skillPoints: 1 });
    const ready = await snapshot(page);
    expect(ready.uiText).toContain('Level 2    XP 0/200    Skill Points 1');
    expect(ready.uiText).toContain('Smooth Talker  Rank 0/5');
    expect(ready.uiText).toContain('Sale bonus +0%  Next +3%');
    expect(ready.uiText).toContain('Cold Reader  Rank 0/3');
    expect(ready.uiText).toContain('Sale bonus +0%  Next +5%');
    expect(ready.uiText).toContain('READY');
    expect(ready.uiText).not.toContain('No skill points available.');
    expect(ready.controls).toEqual(
      expect.arrayContaining([
        { id: 'skills-learn', enabled: true },
        { id: 'skills-cancel', enabled: true },
      ]),
    );

    // Select Cold Reader, then move back to Smooth Talker before learning.
    await pressKeys(page, ['ArrowDown', 'ArrowUp']);
    expect((await snapshot(page)).uiText).toContain('Smooth Talker  Rank 0/5');

    await clickCanvas(page, SKILLS_LEARN_POINT.x, SKILLS_LEARN_POINT.y);
    const after = await waitForState(
      page,
      (state) => state.player.skills['smooth-talker'] === 1,
      'Smooth Talker should reach rank 1',
    );
    expect(after.player.skillPoints).toBe(0);
    expect(after.player.skills['smooth-talker']).toBe(1);
    expect(after.player.skills['cold-reader'] ?? 0).toBe(0);
    expect(after.player.level).toBe(2);
    expect(after.player.xp).toBe(0);
    expect(after.clock).toEqual({ day: 1, minutes: before.clock.minutes + 15 });
    expect(after.rng).toEqual(before.rng);
    expect(after.money).toBe(before.money);
    expect(after.heat).toBe(before.heat);
    expect(after.inventory).toEqual(before.inventory);

    const afterSnap = await snapshot(page);
    const types = eventTypes(afterSnap);
    expect(types).toContain('SkillLearned');
    expect(types).toContain('ClockAdvanced');
    expect(
      afterSnap.events
        .filter((event) => event.type === 'SkillLearned')
        .at(-1),
    ).toMatchObject({
      type: 'SkillLearned',
      skillId: 'smooth-talker',
      rank: 1,
      skillPoints: 0,
    });

    await waitForUiText(page, 'Sale bonus +3%  Next +6%');
    const refreshed = await snapshot(page);
    expect(refreshed.uiText).toContain('Skills');
    expect(refreshed.uiText).toContain('Level 2    XP 0/200    Skill Points 0');
    expect(refreshed.uiText).toContain('Smooth Talker  Rank 1/5');
    expect(refreshed.uiText).toContain('Sale bonus +3%  Next +6%');
    expect(refreshed.uiText).toContain('Learning a skill costs 15 min.');
    expect(refreshed.uiText).toContain('No skill points available.');
    expect(refreshed.uiText).not.toContain('Street Sale');
    expect(refreshed.controls).toEqual(
      expect.arrayContaining([
        { id: 'skills-learn', enabled: false },
        { id: 'skills-list', enabled: true },
        { id: 'skills-cancel', enabled: true },
      ]),
    );
  });
});
