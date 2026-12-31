import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameSession } from '@core/session/GameSession';
import type { GameStore } from './GameStore';

export const GAME_CONTEXT_KEY = 'candyland:gameContext';

export interface GameContext {
  content: ContentRegistry;
  session: GameSession;
  store: GameStore;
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
