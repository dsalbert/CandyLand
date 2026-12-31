import type { Clock } from '@core/ports/Clock';

/** Browser wall-clock adapter for save metadata (never used by deterministic core transitions). */
export function createBrowserClock(): Clock {
  return {
    nowIso: () => new Date().toISOString(),
    nowMs: () => Date.now(),
  };
}

export const browserClock: Clock = createBrowserClock();
