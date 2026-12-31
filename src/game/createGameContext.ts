import type { ContentRegistry } from '@core/content/ContentRegistry';
import { GameSession } from '@core/session/GameSession';
import { createGameContentRegistry } from '@content/index';
import type { SaveStorage } from '@core/ports/SaveStorage';
import type { Clock } from '@core/ports/Clock';
import type { IdGenerator } from '@core/ports/IdGenerator';
import { LocalStorageSaveStorage } from '@platform/storage/LocalStorageSaveStorage';
import { createBrowserClock } from '@platform/browser/browser-clock';
import { createBrowserIdGenerator } from '@platform/browser/id-generator';
import { BrowserFilePicker } from '@platform/browser/read-file';
import { GameStore } from './GameStore';
import type { GameContext } from './gameContext';
import { InputMap } from './input/InputMap';
import { WorldInputState } from './WorldInputState';
import { AudioManager } from './audio/AudioManager';

export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;
export const GAME_BACKGROUND = '#120b1c';
export const DEFAULT_SEED = 'candyland';

export interface CreateGameContextOptions {
  seed?: string;
  content?: ContentRegistry;
  /** Lazy content factory used by startup validation/tests. */
  contentFactory?: () => ContentRegistry;
  storage?: SaveStorage;
  clock?: Clock;
  idGenerator?: IdGenerator;
}

export function createGameContext(
  options: CreateGameContextOptions = {},
): GameContext {
  const content =
    options.content ??
    (options.contentFactory ?? createGameContentRegistry)();
  const storage = options.storage ?? new LocalStorageSaveStorage();
  const session = new GameSession({
    content,
    storage,
    clock: options.clock ?? createBrowserClock(),
    idGenerator: options.idGenerator ?? createBrowserIdGenerator(),
  });
  const store = new GameStore({ session, content });
  const inputMap = new InputMap();
  const worldInput = new WorldInputState();
  const audio = new AudioManager();
  const filePicker = new BrowserFilePicker();
  return {
    content,
    session,
    store,
    defaultSeed: options.seed ?? DEFAULT_SEED,
    inputMap,
    worldInput,
    audio,
    filePicker,
    dispose(): void {
      inputMap.destroy();
      audio.destroy();
    },
  };
}
