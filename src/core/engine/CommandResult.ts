import type { GameEvent } from '@core/events/GameEvent';
import type { GameState } from '@core/state/GameState';

export interface CommandError {
  code: string;
  message: string;
  details?: unknown;
}

export interface CommandResult {
  state: GameState;
  events: GameEvent[];
  error?: CommandError;
}

export function commandError(
  state: GameState,
  code: string,
  message: string,
  details?: unknown,
): CommandResult {
  const error: CommandError = { code, message };
  if (details !== undefined) error.details = details;
  return { state, events: [], error };
}
