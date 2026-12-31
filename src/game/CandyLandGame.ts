import Phaser from 'phaser';
import type { Clock } from '@core/ports/Clock';
import type { IdGenerator } from '@core/ports/IdGenerator';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import { GameSession } from '@core/session/GameSession';
import { createGameContentRegistry } from '@content/index';
import { InMemorySaveStorage } from '@platform/storage/InMemorySaveStorage';
import { GameStore } from './GameStore';
import { GAME_CONTEXT_KEY, type GameContext } from './gameContext';
import { BootScene } from './scenes/BootScene';
import { PreloadScene } from './scenes/PreloadScene';
import { WorldScene } from './scenes/WorldScene';
import { UIScene } from './scenes/UIScene';

export const GAME_WIDTH = 640;
export const GAME_HEIGHT = 360;
export const GAME_BACKGROUND = '#120b1c';
export const DEFAULT_SEED = 'candyland';

const browserClock: Clock = {
  nowIso: () => new Date().toISOString(),
  nowMs: () => Date.now(),
};

function createBrowserIdGenerator(): IdGenerator {
  let counter = 0;
  return {
    next(prefix: string): string {
      counter += 1;
      return `${prefix}-${counter}`;
    },
  };
}

export interface CreateGameContextOptions {
  seed?: string;
  content?: ContentRegistry;
}

export function createGameContext(
  options: CreateGameContextOptions = {},
): GameContext {
  const content = options.content ?? createGameContentRegistry();
  const session = new GameSession({
    content,
    storage: new InMemorySaveStorage(),
    clock: browserClock,
    idGenerator: createBrowserIdGenerator(),
  });
  const store = new GameStore({ session, content });
  store.newGame(options.seed ?? DEFAULT_SEED);
  return { content, session, store };
}

export function createCandyLandGame(
  context: GameContext,
  parent = 'game-root',
): Phaser.Game {
  return new Phaser.Game({
    type: Phaser.WEBGL,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    parent,
    backgroundColor: GAME_BACKGROUND,
    render: {
      antialias: false,
      pixelArt: true,
    },
    callbacks: {
      preBoot: (game) => {
        game.registry.set(GAME_CONTEXT_KEY, context);
      },
    },
    scene: [BootScene, PreloadScene, WorldScene, UIScene],
  });
}
