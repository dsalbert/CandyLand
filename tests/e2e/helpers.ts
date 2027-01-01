import { test as base, expect, type Page } from '@playwright/test';
import { CONTENT_VERSION as APP_CONTENT_VERSION } from '../../src/content/content-version';
import { getPauseMenuButtonRect } from '../../src/ui/theme/layout';

export { expect };

export const BASE_PATH = '/candyland/';
export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;

export const SEED_SUCCESS = 'candyland';
export const SEED_REJECT = 'lucky';
export const SEED_BRIBE_SUCCESS = 'e2e-sale-success-bribe-success-5';
export const SEED_BRIBE_FAIL = 'e2e-sale-success-bribe-fail-13';

export const CONTENT_VERSION = APP_CONTENT_VERSION;
export const CURRENT_SCHEMA_VERSION = 6;

export type Facing = 'up' | 'down' | 'left' | 'right';

export interface GameStateSnapshot {
  gameId: string;
  seed: string;
  rng: { s: number };
  status: string;
  clock: { day: number; minutes: number };
  player: {
    districtId: string;
    interiorId?: string;
    x: number;
    y: number;
    facing: Facing;
    level: number;
    xp: number;
    skillPoints: number;
    stats: { charisma: number; streetwise: number; haggling: number };
    skills: Record<string, number>;
  };
  money: number;
  heat: number;
  reputation: number;
  inventory: Record<string, number>;
  districts: Record<string, { visited: boolean }>;
  npcs: Record<string, { relationship: number; interactions: number }>;
  channels: Record<string, { unlocked: boolean; salesCompleted: number }>;
  police: { encounterId?: string; nextEncounterSeq: number };
  jail?: { releaseDay: number; bailAmount: number; trialUsed: boolean };
  trial?: {
    round: number;
    persuasion: number;
    usedApproachIds: string[];
    releaseDay: number;
    bailAmount: number;
  };
  flags: { firstSaleCompleted: boolean; metSupplier: boolean };
  stats: {
    salesCompleted: number;
    salesRejected: number;
    totalEarned: number;
    totalDonated: number;
    bribesAttempted: number;
  };
}

export interface GameEventSnapshot {
  type: string;
  [key: string]: unknown;
}

export interface QaAudioSnapshot {
  unlocked: boolean;
  muted: boolean;
  available: boolean;
  hasContext: boolean;
}

export interface QaControlSnapshot {
  id: string;
  enabled: boolean;
}

export interface QaSnapshot {
  version: 1;
  ready: boolean;
  scenes: string[];
  texts: string[];
  uiText: string;
  controls: QaControlSnapshot[];
  state: GameStateSnapshot | null;
  events: GameEventSnapshot[];
  audio: QaAudioSnapshot;
}

export interface SaveEnvelopeSnapshot {
  format: 'candyland-save';
  schemaVersion: number;
  contentVersion: string;
  saveId: string;
  slotId: string;
  savedAt: string;
  playtimeMs: number;
  state: GameStateSnapshot;
}

export interface PageMonitor {
  errors: string[];
  responses: Array<{ url: string; status: number }>;
}

export const test = base.extend<{ pageMonitor: PageMonitor }>({
  pageMonitor: [
    async ({ page }, use) => {
      const errors: string[] = [];
      const responses: Array<{ url: string; status: number }> = [];
      page.on('console', (message) => {
        if (message.type() === 'error') {
          errors.push(`console.error: ${message.text()}`);
        }
      });
      page.on('pageerror', (error) => {
        errors.push(`pageerror: ${error.message}`);
      });
      page.on('requestfailed', (request) => {
        const reason = request.failure()?.errorText ?? 'unknown error';
        errors.push(`requestfailed: ${request.url()} (${reason})`);
      });
      page.on('response', (response) => {
        const status = response.status();
        responses.push({ url: response.url(), status });
        if (status >= 400) {
          errors.push(`HTTP ${status}: ${response.url()}`);
        }
      });
      const monitor: PageMonitor = { errors, responses };
      await use(monitor);
      expect(errors, `Unexpected browser errors:\n${errors.join('\n')}`).toEqual([]);
    },
    { auto: true },
  ],
});

export async function snapshotMaybe(page: Page): Promise<QaSnapshot | null> {
  try {
    return await page.evaluate(() => {
      const globalWindow = window as unknown as {
        __CANDYLAND_QA__?: { snapshot(): QaSnapshot };
      };
      const bridge = globalWindow.__CANDYLAND_QA__;
      return bridge ? bridge.snapshot() : null;
    });
  } catch {
    return null;
  }
}

export async function snapshot(page: Page): Promise<QaSnapshot> {
  const value = await snapshotMaybe(page);
  if (!value) {
    throw new Error('CandyLand QA bridge is not installed. Open the page with ?qa=1.');
  }
  return value;
}

export async function uiText(page: Page): Promise<string> {
  return (await snapshotMaybe(page))?.uiText ?? '';
}

export async function waitForTitle(page: Page, timeout = 20_000): Promise<void> {
  await expect
    .poll(
      async () => {
        const snap = await snapshotMaybe(page);
        return Boolean(
          snap &&
            snap.scenes.includes('MainMenuScene') &&
            snap.uiText.includes('CandyLand') &&
            snap.uiText.includes('New Game') &&
            snap.uiText.includes('Load Game'),
        );
      },
      { timeout, message: 'title screen should be ready' },
    )
    .toBe(true);
}

export async function waitForWorld(page: Page, timeout = 15_000): Promise<void> {
  await expect
    .poll(
      async () => {
        const snap = await snapshotMaybe(page);
        return Boolean(
          snap &&
            snap.state &&
            snap.scenes.includes('WorldScene') &&
            snap.scenes.includes('UIScene'),
        );
      },
      { timeout, message: 'world scene and HUD should be active' },
    )
    .toBe(true);
}

export async function waitForUiText(
  page: Page,
  text: string,
  timeout = 10_000,
): Promise<void> {
  await expect
    .poll(async () => uiText(page), { timeout, message: `UI text should include ${JSON.stringify(text)}` })
    .toContain(text);
}

export async function waitForUiTextAbsent(
  page: Page,
  text: string,
  timeout = 10_000,
): Promise<void> {
  await expect
    .poll(async () => uiText(page), { timeout, message: `UI text should not include ${JSON.stringify(text)}` })
    .not.toContain(text);
}

export async function readState(page: Page): Promise<GameStateSnapshot> {
  const snap = await snapshot(page);
  if (!snap.state) {
    throw new Error('No active game session state is available.');
  }
  return snap.state;
}

export async function waitForState(
  page: Page,
  check: (state: GameStateSnapshot) => boolean,
  message = 'state condition',
  timeout = 15_000,
): Promise<GameStateSnapshot> {
  await expect
    .poll(
      async () => {
        const snap = await snapshotMaybe(page);
        return snap?.state ? check(snap.state) : false;
      },
      { timeout, message },
    )
    .toBe(true);
  return readState(page);
}

export async function gotoGame(
  page: Page,
  options: { seed?: string; qa?: boolean } = {},
): Promise<void> {
  const params = new URLSearchParams();
  if (options.seed) params.set('seed', options.seed);
  if (options.qa !== false) params.set('qa', '1');
  const query = params.toString();
  await page.goto(`${BASE_PATH}${query ? `?${query}` : ''}`);
  if (options.qa !== false) {
    await waitForTitle(page);
  }
}

export async function startNewGame(page: Page, seed: string): Promise<GameStateSnapshot> {
  await gotoGame(page, { seed });
  await page.keyboard.press('Enter');
  await waitForWorld(page);
  return readState(page);
}

export function cloneState(state: GameStateSnapshot): GameStateSnapshot {
  return JSON.parse(JSON.stringify(state)) as GameStateSnapshot;
}

export async function writeSave(
  page: Page,
  state: GameStateSnapshot,
  options: {
    slotId?: 'slot-1' | 'slot-2' | 'slot-3' | 'autosave';
    saveId?: string;
    savedAt?: string;
    schemaVersion?: number;
    contentVersion?: string;
    playtimeMs?: number;
  } = {},
): Promise<SaveEnvelopeSnapshot> {
  const slotId = options.slotId ?? 'slot-1';
  const envelope: SaveEnvelopeSnapshot = {
    format: 'candyland-save',
    schemaVersion: options.schemaVersion ?? CURRENT_SCHEMA_VERSION,
    contentVersion: options.contentVersion ?? CONTENT_VERSION,
    saveId: options.saveId ?? `save-e2e-${slotId}`,
    slotId,
    savedAt: options.savedAt ?? '2026-12-31T12:00:00.000Z',
    playtimeMs: options.playtimeMs ?? 0,
    state,
  };
  await page.evaluate(
    ({ key, value }) => {
      window.localStorage.setItem(key, value);
    },
    { key: `candyland:save:${slotId}`, value: JSON.stringify(envelope) },
  );
  return envelope;
}

export async function readStoredSave(
  page: Page,
  slotId: 'slot-1' | 'slot-2' | 'slot-3' | 'autosave' = 'slot-1',
): Promise<SaveEnvelopeSnapshot | null> {
  const raw = await page.evaluate(
    (key) => window.localStorage.getItem(key),
    `candyland:save:${slotId}`,
  );
  if (raw === null) return null;
  return JSON.parse(raw) as SaveEnvelopeSnapshot;
}

export async function waitForStoredSave(
  page: Page,
  slotId: 'slot-1' | 'slot-2' | 'slot-3' | 'autosave' = 'slot-1',
  timeout = 10_000,
): Promise<SaveEnvelopeSnapshot> {
  await expect
    .poll(
      async () => {
        try {
          return (await readStoredSave(page, slotId)) !== null;
        } catch {
          return false;
        }
      },
      { timeout, message: `localStorage save slot ${slotId} should exist` },
    )
    .toBe(true);
  const stored = await readStoredSave(page, slotId);
  if (!stored) throw new Error(`Missing stored save in ${slotId}`);
  return stored;
}

export async function seedFixtureFromNewGame(
  page: Page,
  seed: string,
  mutate: (state: GameStateSnapshot) => void,
  options: {
    slotId?: 'slot-1' | 'slot-2' | 'slot-3' | 'autosave';
    saveId?: string;
    savedAt?: string;
  } = {},
): Promise<GameStateSnapshot> {
  const initial = await startNewGame(page, seed);
  const state = cloneState(initial);
  mutate(state);
  await writeSave(page, state, options);
  await page.reload();
  await waitForTitle(page);
  return state;
}

async function waitForAnimationFrames(page: Page, count: number): Promise<void> {
  await page.evaluate(
    (frames) =>
      new Promise<void>((resolve) => {
        const step = (remaining: number): void => {
          if (remaining <= 0) {
            resolve();
            return;
          }
          requestAnimationFrame(() => step(remaining - 1));
        };
        step(frames);
      }),
    count,
  );
}

export async function clickCanvas(page: Page, x: number, y: number): Promise<void> {
  const canvas = page.locator('#game-root canvas');
  await waitForAnimationFrames(page, 2);
  const box = await canvas.boundingBox();
  if (!box) {
    throw new Error('Game canvas is not visible.');
  }
  const clientX = box.x + (x / GAME_WIDTH) * box.width;
  const clientY = box.y + (y / GAME_HEIGHT) * box.height;
  await page.mouse.click(clientX, clientY);
  await waitForAnimationFrames(page, 1);
}

export async function holdKeyUntil(
  page: Page,
  key: string,
  check: (state: GameStateSnapshot) => boolean,
  timeout = 10_000,
): Promise<void> {
  await page.keyboard.down(key);
  try {
    await expect
      .poll(
        async () => {
          const snap = await snapshotMaybe(page);
          return snap?.state ? check(snap.state) : false;
        },
        { timeout, intervals: [25, 40, 60, 100], message: `hold ${key} until state condition` },
      )
      .toBe(true);
  } finally {
    await page.keyboard.up(key);
  }
}

export async function holdKeyFor(page: Page, key: string, ms: number): Promise<void> {
  await page.keyboard.down(key);
  try {
    await page.waitForTimeout(ms);
  } finally {
    await page.keyboard.up(key);
  }
}

export async function pressKeys(page: Page, keys: string[]): Promise<void> {
  for (const key of keys) {
    await page.keyboard.press(key);
    await page.waitForTimeout(25);
  }
}

export async function waitForSuppression(page: Page): Promise<void> {
  await page.waitForTimeout(220);
}

export async function openPause(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await waitForUiText(page, 'Paused');
}

export async function closePause(page: Page): Promise<void> {
  await page.keyboard.press('Escape');
  await waitForUiTextAbsent(page, 'Paused');
}

const PAUSE_BUTTON_INDEX = {
  resume: 0,
  'city-map': 1,
  skills: 2,
  channels: 3,
  bribe: 4,
  save: 5,
  load: 6,
  mute: 7,
  title: 8,
} as const;

export function hasEnabledControl(snap: QaSnapshot, pattern: RegExp): boolean {
  return snap.controls.some((control) => pattern.test(control.id) && control.enabled);
}

export function hasDisabledControl(snap: QaSnapshot, pattern: RegExp): boolean {
  return snap.controls.some((control) => pattern.test(control.id) && !control.enabled);
}

export async function clickPauseButton(
  page: Page,
  button: keyof typeof PAUSE_BUTTON_INDEX,
): Promise<void> {
  const rect = getPauseMenuButtonRect(PAUSE_BUTTON_INDEX[button]);
  await clickCanvas(page, rect.x + rect.width / 2, rect.y + rect.height / 2);
}

export const SAVE_LOAD_BUTTONS = {
  save: { x: 78, y: 222 },
  load: { x: 198, y: 222 },
  delete: { x: 318, y: 222 },
  export: { x: 438, y: 222 },
  import: { x: 558, y: 222 },
  exportActive: { x: 119, y: 256 },
  continueLatest: { x: 301, y: 256 },
  close: { x: 444, y: 256 },
} as const;

export function saveSlotRowY(index: number): number {
  return 59 + index * 34;
}

export async function clickSaveLoadButton(
  page: Page,
  button: keyof typeof SAVE_LOAD_BUTTONS,
): Promise<void> {
  const point = SAVE_LOAD_BUTTONS[button];
  await clickCanvas(page, point.x, point.y);
}

export async function clickSaveSlotRow(page: Page, index: number): Promise<void> {
  await clickCanvas(page, 300, saveSlotRowY(index));
}

export async function openSaveLoadFromPause(page: Page): Promise<void> {
  await openPause(page);
  await clickPauseButton(page, 'save');
  await waitForUiText(page, 'Save / Load');
}

export async function openLoadFromTitle(page: Page): Promise<void> {
  await clickCanvas(page, 320, 194);
  await waitForUiText(page, 'Save / Load');
}

export async function clickTitleButton(
  page: Page,
  button: 'new-game' | 'continue' | 'load-game',
): Promise<void> {
  const yByButton: Record<typeof button, number> = {
    'new-game': 134,
    continue: 164,
    'load-game': 194,
  };
  await clickCanvas(page, 320, yByButton[button]);
}

export async function moveNearMara(page: Page): Promise<void> {
  await holdKeyUntil(page, 'ArrowRight', (state) => state.player.x >= 92);
  await waitForUiText(page, 'E: Talk to Mara');
}

export async function openMaraSale(page: Page): Promise<void> {
  await moveNearMara(page);
  await page.keyboard.press('KeyE');
  await waitForUiText(page, 'Sell candy');
  await page.keyboard.press('Enter');
  await waitForUiText(page, 'Street Sale');
}

export async function sellOneToMara(page: Page): Promise<void> {
  await openMaraSale(page);
  await page.keyboard.press('Enter');
  await waitForUiTextAbsent(page, 'Street Sale');
}

export function eventTypes(snap: QaSnapshot): string[] {
  return snap.events.map((event) => event.type);
}
