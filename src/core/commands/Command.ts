import type { BuildingId, ChannelId, DistrictId, InteractionId, ItemId, NpcId, SkillId } from '@core/types/ids';
import type { Facing } from '@core/types/common';

export interface SellCandyCommand {
  type: 'SELL_CANDY';
  candyId: ItemId;
  channelId: ChannelId;
  npcId: NpcId;
  quantity: number;
}

export interface LearnSkillCommand {
  type: 'LEARN_SKILL';
  skillId: SkillId;
}

export interface BuyCandyStockCommand {
  type: 'BUY_CANDY_STOCK';
  supplierId: InteractionId;
  quantity: number;
}

export interface DonateCharityCommand {
  type: 'DONATE_CHARITY';
  charityId: InteractionId;
  amount: number;
}

export interface OfferBribeCommand {
  type: 'OFFER_BRIBE';
}

export interface AcceptArrestCommand {
  type: 'ACCEPT_ARREST';
}

export interface BribePoliceCommand {
  type: 'BRIBE_POLICE';
}

export interface PayBailCommand {
  type: 'PAY_BAIL';
}

export interface ServeJailTimeCommand {
  type: 'SERVE_JAIL_TIME';
}

export interface RequestTrialCommand {
  type: 'REQUEST_TRIAL';
}

export interface PresentArgumentCommand {
  type: 'PRESENT_ARGUMENT';
  approachId: string;
}

export interface RestOrAdvanceTimeCommand {
  type: 'REST_OR_ADVANCE_TIME';
}

export interface TravelToDistrictCommand {
  type: 'TRAVEL_TO_DISTRICT';
  districtId: DistrictId;
}

export interface EnterBuildingCommand {
  type: 'ENTER_BUILDING';
  buildingId: BuildingId;
}

export interface ExitBuildingCommand {
  type: 'EXIT_BUILDING';
}

export interface UnlockChannelCommand {
  type: 'UNLOCK_CHANNEL';
  channelId: ChannelId;
}

export interface RunPassiveSaleCommand {
  type: 'RUN_PASSIVE_SALE';
  channelId: ChannelId;
  candyId: ItemId;
  quantity: number;
}

export interface SyncPlayerTransformCommand {
  type: 'SYNC_PLAYER_TRANSFORM';
  x: number;
  y: number;
  facing: Facing;
}

export interface SetPlayerFacingCommand {
  type: 'SET_PLAYER_FACING';
  facing: Facing;
}

export type DomainCommand =
  | SellCandyCommand
  | LearnSkillCommand
  | BuyCandyStockCommand
  | DonateCharityCommand
  | OfferBribeCommand
  | AcceptArrestCommand
  | BribePoliceCommand
  | PayBailCommand
  | ServeJailTimeCommand
  | RequestTrialCommand
  | PresentArgumentCommand
  | RestOrAdvanceTimeCommand
  | TravelToDistrictCommand
  | EnterBuildingCommand
  | ExitBuildingCommand
  | UnlockChannelCommand
  | RunPassiveSaleCommand;

export type FrameSyncCommand = SyncPlayerTransformCommand | SetPlayerFacingCommand;

export type Command = DomainCommand | FrameSyncCommand;

export type CommandType = Command['type'];

export type TimeCostCommandType =
  | 'SELL_CANDY'
  | 'LEARN_SKILL'
  | 'BUY_CANDY_STOCK'
  | 'DONATE_CHARITY'
  | 'OFFER_BRIBE'
  | 'BRIBE_POLICE'
  | 'PAY_BAIL'
  | 'PRESENT_ARGUMENT'
  | 'REST_OR_ADVANCE_TIME'
  | 'TRAVEL_TO_DISTRICT'
  | 'RUN_PASSIVE_SALE';

export const DOMAIN_COMMAND_TYPES: readonly DomainCommand['type'][] = [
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
];

export const FRAME_SYNC_COMMAND_TYPES: readonly FrameSyncCommand['type'][] = [
  'SYNC_PLAYER_TRANSFORM',
  'SET_PLAYER_FACING',
];

export function isDomainCommand(command: Command): command is DomainCommand {
  return command.type !== 'SYNC_PLAYER_TRANSFORM' && command.type !== 'SET_PLAYER_FACING';
}
