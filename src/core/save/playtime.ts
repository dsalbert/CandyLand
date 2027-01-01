import type { GameStatus } from '@core/types/common';

export function assertPlaytimeMs(value: number, label = 'playtimeMs'): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${label} must be a nonnegative finite number.`);
  }
}

export function carryForwardPlaytime(
  envelopePlaytimeMs: number,
  activeVisibleMs: number,
): number {
  assertPlaytimeMs(envelopePlaytimeMs, 'envelopePlaytimeMs');
  assertPlaytimeMs(activeVisibleMs, 'activeVisibleMs');
  return envelopePlaytimeMs + activeVisibleMs;
}

/**
 * Playtime accumulates while a session is active and the tab is visible.
 * Jailed and court runs are paused; title/pause handling is supplied by the
 * caller.
 */
export function isPlaytimeActive(status: GameStatus, visible: boolean): boolean {
  return visible && status !== 'jailed' && status !== 'court';
}
