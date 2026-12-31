import type { IdGenerator } from '@core/ports/IdGenerator';

export interface BrowserIdGeneratorOptions {
  randomUUID?: () => string;
  now?: () => number;
}

/**
 * Browser ID adapter. Uses crypto.randomUUID when available and falls back to
 * a monotonic timer/counter pair for environments without it.
 */
export function createBrowserIdGenerator(
  options: BrowserIdGeneratorOptions = {},
): IdGenerator {
  let counter = 0;
  const now = options.now ?? (() => Date.now());
  const randomUUID =
    options.randomUUID ??
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? () => crypto.randomUUID()
      : undefined);

  return {
    next(prefix: string): string {
      counter += 1;
      if (randomUUID) {
        try {
          const uuid = randomUUID();
          if (typeof uuid === 'string' && uuid.length > 0) {
            return `${prefix}-${uuid}`;
          }
        } catch {
          // Fall through to the counter-based identifier below.
        }
      }
      return `${prefix}-${now().toString(36)}-${counter}`;
    },
  };
}

export const browserIdGenerator: IdGenerator = createBrowserIdGenerator();
