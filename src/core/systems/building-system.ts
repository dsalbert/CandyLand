import type { ContentRegistry } from '@core/content/ContentRegistry';
import type {
  EnterBuildingCommand,
  ExitBuildingCommand,
} from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type {
  BuildingEnteredEvent,
  BuildingExitedEvent,
} from '@core/events/GameEvent';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';

/** Deterministic building entry: no time, RNG, or money changes. */
export function enterBuildingHandler(
  state: GameState,
  command: EnterBuildingCommand,
  content: ContentRegistry,
): CommandResult {
  if (state.status !== 'playing') {
    return commandError(
      state,
      'INVALID_STATUS',
      'Entering a building is only available while playing.',
    );
  }
  const targetId = command.buildingId;
  if (typeof targetId !== 'string' || !content.hasBuilding(targetId)) {
    return commandError(
      state,
      'UNKNOWN_BUILDING',
      `Unknown building '${String(targetId ?? '')}'.`,
    );
  }
  if (state.player.interiorId !== undefined) {
    return commandError(
      state,
      'ALREADY_INSIDE',
      'Exit the current building before entering another.',
    );
  }
  const building = content.getBuilding(targetId);
  if (building.districtId !== state.player.districtId) {
    return commandError(
      state,
      'WRONG_DISTRICT',
      `Building '${building.id}' is not in district '${state.player.districtId}'.`,
    );
  }
  const next = cloneGameState(state);
  next.player.interiorId = building.id;
  next.player.x = building.interiorSpawn.x;
  next.player.y = building.interiorSpawn.y;
  next.player.facing = 'up';
  const event: BuildingEnteredEvent = {
    type: 'BuildingEntered',
    buildingId: building.id,
    districtId: building.districtId,
  };
  return { state: next, events: [event] };
}

/** Deterministic building exit: no time, RNG, or money changes. */
export function exitBuildingHandler(
  state: GameState,
  _command: ExitBuildingCommand,
  content: ContentRegistry,
): CommandResult {
  if (state.status !== 'playing') {
    return commandError(
      state,
      'INVALID_STATUS',
      'Exiting a building is only available while playing.',
    );
  }
  const interiorId = state.player.interiorId;
  if (interiorId === undefined) {
    return commandError(
      state,
      'NOT_INSIDE',
      'You are not inside a building.',
    );
  }
  if (!content.hasBuilding(interiorId)) {
    return commandError(
      state,
      'UNKNOWN_BUILDING',
      `Unknown building '${String(interiorId)}'.`,
    );
  }
  const building = content.getBuilding(interiorId);
  const next = cloneGameState(state);
  delete next.player.interiorId;
  next.player.x = building.exteriorPosition.x;
  next.player.y = building.exteriorPosition.y;
  next.player.facing = 'down';
  const event: BuildingExitedEvent = {
    type: 'BuildingExited',
    buildingId: building.id,
    districtId: building.districtId,
  };
  return { state: next, events: [event] };
}
