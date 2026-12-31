import { ContentRegistry } from '@core/content/ContentRegistry';
import { gameContentDataset } from './dataset';

export { gameContentDataset };
export { CONTENT_VERSION } from './content-version';
export { downtownMapContract } from './dataset';

export function createGameContentRegistry(): ContentRegistry {
  return new ContentRegistry(gameContentDataset);
}

export const buildContentRegistry = createGameContentRegistry;
export const gameContentRegistry = createGameContentRegistry();
export const contentRegistry = gameContentRegistry;
export const gameContent = gameContentRegistry;
