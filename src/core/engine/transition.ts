import type { ContentRegistry } from '@core/content/ContentRegistry';
import type {
  AcceptArrestCommand,
  BuyCandyStockCommand,
  Command,
  DonateCharityCommand,
  LearnSkillCommand,
  OfferBribeCommand,
  RestOrAdvanceTimeCommand,
  SellCandyCommand,
  SetPlayerFacingCommand,
  SyncPlayerTransformCommand,
  TravelToDistrictCommand,
} from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import type { Facing } from '@core/types/common';
import { FACINGS } from '@core/types/common';
import { donateCharityHandler } from '@core/systems/charity-system';
import { acceptArrestHandler, offerBribeHandler } from '@core/systems/police-system';
import { learnSkillHandler } from '@core/systems/progression-system';
import { buyCandyStockHandler } from '@core/systems/restock-system';
import { sellCandyHandler } from '@core/systems/sales-system';
import { travelToDistrictHandler } from '@core/systems/travel-system';
import {
  advanceStateClock,
  getActionTimeCostMinutes,
} from '@core/systems/time-system';

export interface TransitionDependencies {
  content: ContentRegistry;
}

const KNOWN_COMMAND_TYPES = new Set<string>([
  'SELL_CANDY',
  'LEARN_SKILL',
  'BUY_CANDY_STOCK',
  'DONATE_CHARITY',
  'OFFER_BRIBE',
  'ACCEPT_ARREST',
  'REST_OR_ADVANCE_TIME',
  'TRAVEL_TO_DISTRICT',
  'SYNC_PLAYER_TRANSFORM',
  'SET_PLAYER_FACING',
]);

const ENCOUNTER_COMMAND_TYPES = new Set<string>(['OFFER_BRIBE', 'ACCEPT_ARREST']);

function isFacing(value: unknown): value is Facing {
  return typeof value === 'string' && (FACINGS as readonly string[]).includes(value);
}

function restOrAdvanceTimeHandler(
  state: GameState,
  _command: RestOrAdvanceTimeCommand,
  content: ContentRegistry,
): CommandResult {
  if (state.status !== 'playing') {
    return commandError(state, 'INVALID_STATUS', 'Resting is only available while playing.');
  }
  const next = cloneGameState(state);
  const clockEvent = advanceStateClock(
    next,
    getActionTimeCostMinutes('REST_OR_ADVANCE_TIME', content.balance),
  );
  return { state: next, events: [clockEvent] };
}

function syncPlayerTransformHandler(
  state: GameState,
  command: SyncPlayerTransformCommand,
): CommandResult {
  if (
    typeof command.x !== 'number' ||
    !Number.isFinite(command.x) ||
    typeof command.y !== 'number' ||
    !Number.isFinite(command.y)
  ) {
    return commandError(state, 'INVALID_POSITION', 'Player transform x and y must be finite numbers.');
  }
  if (!isFacing(command.facing)) {
    return commandError(state, 'INVALID_FACING', `Invalid facing '${String(command.facing)}'.`);
  }
  const next = cloneGameState(state);
  next.player.x = command.x;
  next.player.y = command.y;
  next.player.facing = command.facing;
  return { state: next, events: [] };
}

function setPlayerFacingHandler(
  state: GameState,
  command: SetPlayerFacingCommand,
): CommandResult {
  if (!isFacing(command.facing)) {
    return commandError(state, 'INVALID_FACING', `Invalid facing '${String(command.facing)}'.`);
  }
  const next = cloneGameState(state);
  next.player.facing = command.facing;
  return { state: next, events: [] };
}

export function transition(
  state: GameState,
  command: Command,
  { content }: TransitionDependencies,
): CommandResult {
  const rawType =
    command && typeof command === 'object'
      ? (command as { type?: unknown }).type
      : undefined;
  if (typeof rawType !== 'string' || !KNOWN_COMMAND_TYPES.has(rawType)) {
    return commandError(
      state,
      'UNKNOWN_COMMAND',
      `Unknown command '${String(rawType ?? '')}'.`,
    );
  }

  if (state.status === 'arrested') {
    return commandError(
      state,
      'INVALID_STATUS',
      'All commands are blocked while arrested.',
    );
  }
  if (state.status === 'policeEncounter' && !ENCOUNTER_COMMAND_TYPES.has(rawType)) {
    return commandError(
      state,
      'INVALID_STATUS',
      'Only OFFER_BRIBE and ACCEPT_ARREST are allowed during a police encounter.',
    );
  }
  if (
    state.status === 'playing' &&
    ENCOUNTER_COMMAND_TYPES.has(rawType)
  ) {
    return commandError(
      state,
      'INVALID_STATUS',
      `${rawType} is only valid during a police encounter.`,
    );
  }
  if (state.status !== 'playing' && state.status !== 'policeEncounter') {
    return commandError(state, 'INVALID_STATUS', `Unsupported game status '${String(state.status)}'.`);
  }

  switch (rawType) {
    case 'SELL_CANDY':
      return sellCandyHandler(state, command as SellCandyCommand, content);
    case 'LEARN_SKILL':
      return learnSkillHandler(state, command as LearnSkillCommand, content);
    case 'BUY_CANDY_STOCK':
      return buyCandyStockHandler(state, command as BuyCandyStockCommand, content);
    case 'DONATE_CHARITY':
      return donateCharityHandler(state, command as DonateCharityCommand, content);
    case 'OFFER_BRIBE':
      return offerBribeHandler(state, command as OfferBribeCommand, content);
    case 'ACCEPT_ARREST':
      return acceptArrestHandler(state, command as AcceptArrestCommand, content);
    case 'REST_OR_ADVANCE_TIME':
      return restOrAdvanceTimeHandler(state, command as RestOrAdvanceTimeCommand, content);
    case 'TRAVEL_TO_DISTRICT':
      return travelToDistrictHandler(state, command as TravelToDistrictCommand, content);
    case 'SYNC_PLAYER_TRANSFORM':
      return syncPlayerTransformHandler(state, command as SyncPlayerTransformCommand);
    case 'SET_PLAYER_FACING':
      return setPlayerFacingHandler(state, command as SetPlayerFacingCommand);
    default:
      return commandError(state, 'UNKNOWN_COMMAND', `Unknown command '${rawType}'.`);
  }
}
