import { ContentRegistry } from '@core/content/ContentRegistry';
import { gameContentDataset } from './dataset';

export { gameContentDataset };
export { CONTENT_VERSION } from './content-version';
export { downtownMapContract, uptownMapContract } from './dataset';

/**
 * Builds a validated registry from the shipped dataset. Kept lazy (never
 * instantiated at module evaluation) so startup validation errors can be
 * caught and rendered by the startup error screen.
 */
export function createGameContentRegistry(): ContentRegistry {
  return new ContentRegistry(gameContentDataset);
}

export const buildContentRegistry = createGameContentRegistry;
