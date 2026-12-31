import type { CommandType } from '@core/commands/Command';

export const COMMAND_TYPES: readonly CommandType[] = [
  'SELL_CANDY',
  'LEARN_SKILL',
  'BUY_CANDY_STOCK',
  'DONATE_CHARITY',
  'OFFER_BRIBE',
  'ACCEPT_ARREST',
  'BRIBE_POLICE',
  'PAY_BAIL',
  'SERVE_JAIL_TIME',
  'REST_OR_ADVANCE_TIME',
  'TRAVEL_TO_DISTRICT',
  'UNLOCK_CHANNEL',
  'RUN_PASSIVE_SALE',
  'SYNC_PLAYER_TRANSFORM',
  'SET_PLAYER_FACING',
];

export const RETIRED_COMMAND_TYPES = ['RESOLVE_POLICE_ENCOUNTER'] as const;
