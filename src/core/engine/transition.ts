import type { ContentRegistry } from '@core/content/ContentRegistry';
import type {
  AcceptArrestCommand,
  BribePoliceCommand,
  BuyCandyStockCommand,
  Command,
  DonateCharityCommand,
  EnterBuildingCommand,
  ExitBuildingCommand,
  LearnSkillCommand,
  OfferBribeCommand,
  PayBailCommand,
  PresentArgumentCommand,
  RequestTrialCommand,
  RestOrAdvanceTimeCommand,
  RunPassiveSaleCommand,
  SellCandyCommand,
  ServeJailTimeCommand,
  SetPlayerFacingCommand,
  SyncPlayerTransformCommand,
  TravelToDistrictCommand,
  UnlockChannelCommand,
} from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import type { Facing } from '@core/types/common';
import { FACINGS } from '@core/types/common';
import { donateCharityHandler } from '@core/systems/charity-system';
import {
  applyDailyUpkeep,
  unlockChannelHandler,
} from '@core/systems/channel-system';
import { acceptArrestHandler, offerBribeHandler } from '@core/systems/police-system';
import {
  applyPassiveHeatDecay,
  bribePoliceHandler,
  payBailHandler,
  serveJailTimeHandler,
} from '@core/systems/justice-system';
import {
  presentArgumentHandler,
  requestTrialHandler,
} from '@core/systems/court-system';
import { learnSkillHandler } from '@core/systems/progression-system';
import { buyCandyStockHandler } from '@core/systems/restock-system';
import { sellCandyHandler } from '@core/systems/sales-system';
import { travelToDistrictHandler } from '@core/systems/travel-system';
import {
  enterBuildingHandler,
  exitBuildingHandler,
} from '@core/systems/building-system';
import { runPassiveSaleHandler } from '@core/systems/passive-sales-system';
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
  'BRIBE_POLICE',
  'PAY_BAIL',
  'SERVE_JAIL_TIME',
  'REQUEST_TRIAL',
  'PRESENT_ARGUMENT',
  'REST_OR_ADVANCE_TIME',
  'TRAVEL_TO_DISTRICT',
  'ENTER_BUILDING',
  'EXIT_BUILDING',
  'UNLOCK_CHANNEL',
  'RUN_PASSIVE_SALE',
  'SYNC_PLAYER_TRANSFORM',
  'SET_PLAYER_FACING',
]);

const ENCOUNTER_COMMAND_TYPES = new Set<string>(['OFFER_BRIBE', 'ACCEPT_ARREST']);
const JAIL_COMMAND_TYPES = new Set<string>([
  'PAY_BAIL',
  'SERVE_JAIL_TIME',
  'REQUEST_TRIAL',
]);
const COURT_COMMAND_TYPES = new Set<string>(['PRESENT_ARGUMENT']);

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

  if (state.status === 'jailed') {
    if (!JAIL_COMMAND_TYPES.has(rawType)) {
      return commandError(
        state,
        'INVALID_STATUS',
        'Only PAY_BAIL, SERVE_JAIL_TIME, and REQUEST_TRIAL are allowed while jailed.',
      );
    }
  } else if (state.status === 'court') {
    if (!COURT_COMMAND_TYPES.has(rawType)) {
      return commandError(
        state,
        'INVALID_STATUS',
        'Only PRESENT_ARGUMENT is allowed while in court.',
      );
    }
  } else if (state.status === 'policeEncounter') {
    if (!ENCOUNTER_COMMAND_TYPES.has(rawType)) {
      return commandError(
        state,
        'INVALID_STATUS',
        'Only OFFER_BRIBE and ACCEPT_ARREST are allowed during a police encounter.',
      );
    }
  } else if (state.status === 'playing') {
    if (ENCOUNTER_COMMAND_TYPES.has(rawType)) {
      return commandError(
        state,
        'INVALID_STATUS',
        `${rawType} is only valid during a police encounter.`,
      );
    }
    if (JAIL_COMMAND_TYPES.has(rawType)) {
      return commandError(
        state,
        'INVALID_STATUS',
        `${rawType} is only valid while jailed.`,
      );
    }
    if (COURT_COMMAND_TYPES.has(rawType)) {
      return commandError(
        state,
        'INVALID_STATUS',
        `${rawType} is only valid while in court.`,
      );
    }
  } else {
    return commandError(state, 'INVALID_STATUS', `Unsupported game status '${String(state.status)}'.`);
  }

  let result: CommandResult;
  switch (rawType) {
    case 'SELL_CANDY':
      result = sellCandyHandler(state, command as SellCandyCommand, content);
      break;
    case 'LEARN_SKILL':
      result = learnSkillHandler(state, command as LearnSkillCommand, content);
      break;
    case 'BUY_CANDY_STOCK':
      result = buyCandyStockHandler(state, command as BuyCandyStockCommand, content);
      break;
    case 'DONATE_CHARITY':
      result = donateCharityHandler(state, command as DonateCharityCommand, content);
      break;
    case 'OFFER_BRIBE':
      result = offerBribeHandler(state, command as OfferBribeCommand, content);
      break;
    case 'ACCEPT_ARREST':
      result = acceptArrestHandler(state, command as AcceptArrestCommand, content);
      break;
    case 'BRIBE_POLICE':
      result = bribePoliceHandler(state, command as BribePoliceCommand, content);
      break;
    case 'PAY_BAIL':
      result = payBailHandler(state, command as PayBailCommand, content);
      break;
    case 'SERVE_JAIL_TIME':
      result = serveJailTimeHandler(state, command as ServeJailTimeCommand, content);
      break;
    case 'REQUEST_TRIAL':
      result = requestTrialHandler(state, command as RequestTrialCommand, content);
      break;
    case 'PRESENT_ARGUMENT':
      result = presentArgumentHandler(
        state,
        command as PresentArgumentCommand,
        content,
      );
      break;
    case 'REST_OR_ADVANCE_TIME':
      result = restOrAdvanceTimeHandler(state, command as RestOrAdvanceTimeCommand, content);
      break;
    case 'TRAVEL_TO_DISTRICT':
      result = travelToDistrictHandler(state, command as TravelToDistrictCommand, content);
      break;
    case 'ENTER_BUILDING':
      result = enterBuildingHandler(state, command as EnterBuildingCommand, content);
      break;
    case 'EXIT_BUILDING':
      result = exitBuildingHandler(state, command as ExitBuildingCommand, content);
      break;
    case 'UNLOCK_CHANNEL':
      result = unlockChannelHandler(state, command as UnlockChannelCommand, content);
      break;
    case 'RUN_PASSIVE_SALE':
      result = runPassiveSaleHandler(state, command as RunPassiveSaleCommand, content);
      break;
    case 'SYNC_PLAYER_TRANSFORM':
      result = syncPlayerTransformHandler(state, command as SyncPlayerTransformCommand);
      break;
    case 'SET_PLAYER_FACING':
      result = setPlayerFacingHandler(state, command as SetPlayerFacingCommand);
      break;
    default:
      return commandError(state, 'UNKNOWN_COMMAND', `Unknown command '${rawType}'.`);
  }

  if (!result.error) {
    if (
      result.state.status === 'playing' &&
      result.state.clock.day > state.clock.day
    ) {
      const upkeepEvents = applyDailyUpkeep(
        result.state,
        state.clock.day,
        content,
      );
      if (upkeepEvents.length > 0) {
        result = {
          ...result,
          events: [...result.events, ...upkeepEvents],
        };
      }
    }
    if (state.status === 'playing' && result.state.status === 'playing') {
      const clockAdvanced =
        result.state.clock.day !== state.clock.day ||
        result.state.clock.minutes !== state.clock.minutes;
      if (clockAdvanced) {
        const decayEvents = applyPassiveHeatDecay(
          result.state,
          state.clock,
          content,
        );
        if (decayEvents.length > 0) {
          result = {
            ...result,
            events: [...result.events, ...decayEvents],
          };
        }
      }
    }
  }
  return result;
}
