import type { StartupErrorDescription } from '@platform/browser/startup-errors';
import { describeStartupError } from '@platform/browser/startup-errors';
import type { GameContext } from './gameContext';
import {
  createGameContext,
  type CreateGameContextOptions,
} from './createGameContext';

export type GameStartupResult =
  | { ok: true; context: GameContext }
  | { ok: false; description: StartupErrorDescription };

/**
 * Builds the game context inside a catch boundary so content/map validation
 * failures are turned into the readable startup error description before any
 * Phaser game or playable session exists.
 */
export function startGameContext(
  options: CreateGameContextOptions = {},
): GameStartupResult {
  try {
    return { ok: true, context: createGameContext(options) };
  } catch (error) {
    return { ok: false, description: describeStartupError(error) };
  }
}
