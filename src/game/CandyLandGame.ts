import Phaser from 'phaser';
import { GAME_CONTEXT_KEY, type GameContext } from './gameContext';
import {
  createGameContext,
  DEFAULT_SEED,
  GAME_BACKGROUND,
  GAME_HEIGHT,
  GAME_WIDTH,
} from './createGameContext';
import type { CreateGameContextOptions } from './createGameContext';
import { BootScene } from './scenes/BootScene';
import { PreloadScene } from './scenes/PreloadScene';
import { MainMenuScene } from './scenes/MainMenuScene';
import { WorldScene } from './scenes/WorldScene';
import { UIScene } from './scenes/UIScene';

export {
  createGameContext,
  DEFAULT_SEED,
  GAME_BACKGROUND,
  GAME_HEIGHT,
  GAME_WIDTH,
  type CreateGameContextOptions,
};

export function createCandyLandGame(
  context: GameContext,
  parent = 'game-root',
): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    width: GAME_WIDTH,
    height: GAME_HEIGHT,
    parent,
    backgroundColor: GAME_BACKGROUND,
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    render: {
      antialias: false,
      pixelArt: true,
      roundPixels: true,
    },
    callbacks: {
      preBoot: (gameInstance) => {
        gameInstance.registry.set(GAME_CONTEXT_KEY, context);
      },
    },
    scene: [BootScene, PreloadScene, MainMenuScene, WorldScene, UIScene],
  });
  game.events.once(Phaser.Core.Events.DESTROY, () => {
    context.dispose();
  });
  return game;
}
