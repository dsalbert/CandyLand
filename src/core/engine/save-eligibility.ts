import type { Command } from '@core/commands/Command';
import { isDomainCommand } from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import type { GameState } from '@core/state/GameState';

/** Manual saving is allowed only while playing (not in encounter or arrested). */
export function canSave(state: GameState): boolean {
  return state.status === 'playing';
}

/**
 * Autosave runs only after a valid domain command increments clock.day and the
 * post-command status is still playing. Frame sync commands never autosave.
 */
export function shouldAutosave(
  previousState: GameState,
  result: CommandResult,
  command: Command,
): boolean {
  if (result.error) return false;
  if (!isDomainCommand(command)) return false;
  if (result.state.status !== 'playing') return false;
  return result.state.clock.day > previousState.clock.day;
}

export const isAutosaveEligible = shouldAutosave;
