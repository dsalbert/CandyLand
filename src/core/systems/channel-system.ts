import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { ChannelId } from '@core/types/ids';
import { ContentNotFoundError } from '@core/content/content-errors';
import { cloneGameState } from '@core/state/GameState';
import type { GameState } from '@core/state/GameState';

export function isChannelUnlocked(state: GameState, channelId: ChannelId): boolean {
  return state.channels[channelId]?.unlocked ?? false;
}

/** Unlocks a channel in runtime state without touching inventory stacks. */
export function unlockChannel(
  state: GameState,
  channelId: ChannelId,
  content?: ContentRegistry,
): GameState {
  if (content && !content.hasChannel(channelId)) {
    throw new ContentNotFoundError('channel', channelId);
  }
  if (!state.channels[channelId]) {
    throw new ContentNotFoundError('channel', channelId);
  }
  const next = cloneGameState(state);
  const existing = next.channels[channelId];
  if (!existing) {
    throw new ContentNotFoundError('channel', channelId);
  }
  next.channels[channelId] = {
    ...existing,
    unlocked: true,
  };
  return next;
}
