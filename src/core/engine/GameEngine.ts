import type { Command } from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import type { TransitionDependencies } from '@core/engine/transition';
import { transition } from '@core/engine/transition';
import type { GameState } from '@core/state/GameState';

export class GameEngine {
  private readonly dependencies: TransitionDependencies;

  constructor(dependencies: TransitionDependencies) {
    this.dependencies = dependencies;
  }

  transition(state: GameState, command: Command): CommandResult {
    return transition(state, command, this.dependencies);
  }
}
