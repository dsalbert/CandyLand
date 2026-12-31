import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { TravelToDistrictCommand } from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type { DistrictTraveledEvent } from '@core/events/GameEvent';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import {
  advanceStateClock,
  getActionTimeCostMinutes,
} from '@core/systems/time-system';

/** Deterministic district travel: no RNG, money, heat, or reputation changes. */
export function travelToDistrictHandler(
  state: GameState,
  command: TravelToDistrictCommand,
  content: ContentRegistry,
): CommandResult {
  if (state.status !== 'playing') {
    return commandError(
      state,
      'INVALID_STATUS',
      'Travel is only available while playing.',
    );
  }
  const targetId = command.districtId;
  if (typeof targetId !== 'string' || !content.hasDistrict(targetId)) {
    return commandError(
      state,
      'UNKNOWN_DISTRICT',
      `Unknown district '${String(targetId ?? '')}'.`,
    );
  }
  if (targetId === state.player.districtId) {
    return commandError(
      state,
      'SAME_DISTRICT',
      `Already in district '${targetId}'.`,
    );
  }
  const target = content.getDistrict(targetId);
  const fromDistrictId = state.player.districtId;
  const next = cloneGameState(state);
  next.player.districtId = target.id;
  delete next.player.interiorId;
  next.player.x = target.spawnPoint.x;
  next.player.y = target.spawnPoint.y;
  next.player.facing = 'down';
  next.districts[target.id] = {
    ...(next.districts[target.id] ?? { visited: false }),
    visited: true,
  };
  const clockEvent = advanceStateClock(
    next,
    getActionTimeCostMinutes('TRAVEL_TO_DISTRICT', content.balance),
  );
  const travelEvent: DistrictTraveledEvent = {
    type: 'DistrictTraveled',
    fromDistrictId,
    toDistrictId: target.id,
  };
  return { state: next, events: [travelEvent, clockEvent] };
}
