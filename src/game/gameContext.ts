import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameSession } from '@core/session/GameSession';
import type { GameStore } from './GameStore';
import type { InputMap } from './input/InputMap';
import type { WorldInputState } from './WorldInputState';
import type { AudioManager } from './audio/AudioManager';
import type { BrowserFilePicker } from '@platform/browser/read-file';

export const GAME_CONTEXT_KEY = 'candyland:gameContext';

export interface GameContext {
  content: ContentRegistry;
  session: GameSession;
  store: GameStore;
  /** Seed from `?seed=` (or default) used by title-screen New Game / dev input. */
  defaultSeed: string;
  /** Shared low-level keyboard state for title, world, and UI scenes. */
  inputMap: InputMap;
  /** Shared world input blocking state driven by the modal stack/status. */
  worldInput: WorldInputState;
  audio: AudioManager;
  filePicker: BrowserFilePicker;
  dispose(): void;
}

export interface RegistryReader {
  get(key: string): unknown;
}

export function getGameContext(registry: RegistryReader): GameContext {
  const context = registry.get(GAME_CONTEXT_KEY) as GameContext | undefined;
  if (!context) {
    throw new Error('CandyLand game context has not been registered.');
  }
  return context;
}
