import type { BuildingId, ChannelId, DistrictId, InteractionId, ItemId, NpcId, SkillId } from '@core/types/ids';
import type { GameClock } from '@core/types/common';

export interface GameStartedEvent {
  type: 'GameStarted';
  gameId: string;
  seed: string;
}

export interface GameLoadedEvent {
  type: 'GameLoaded';
  slotId: string;
  saveId: string;
  contentVersion: string;
}

export interface GameSavedEvent {
  type: 'GameSaved';
  slotId: string;
  saveId: string;
}

export interface SaleCompletedEvent {
  type: 'SaleCompleted';
  candyId: ItemId;
  channelId: ChannelId;
  npcId: NpcId;
  quantity: number;
  unitPrice: number;
  totalProceeds: number;
  riskAdded: number;
  heat: number;
}

export interface SaleRejectedEvent {
  type: 'SaleRejected';
  candyId: ItemId;
  channelId: ChannelId;
  npcId: NpcId;
  quantity: number;
  riskAdded: number;
  heat: number;
  message: string;
}

export interface StockPurchasedEvent {
  type: 'StockPurchased';
  supplierId: InteractionId;
  candyId: ItemId;
  quantity: number;
  unitCost: number;
  totalCost: number;
}

export interface InventoryChangedEvent {
  type: 'InventoryChanged';
  itemId: ItemId;
  quantity: number;
  delta: number;
}

export interface MoneyChangedEvent {
  type: 'MoneyChanged';
  money: number;
  delta: number;
}

export interface HeatChangedEvent {
  type: 'HeatChanged';
  heat: number;
  delta: number;
  label: string;
}

export interface ReputationChangedEvent {
  type: 'ReputationChanged';
  reputation: number;
  delta: number;
}

export interface ClockAdvancedEvent {
  type: 'ClockAdvanced';
  minutes: number;
  clock: GameClock;
}

export interface PoliceEncounterStartedEvent {
  type: 'PoliceEncounterStarted';
  encounterId: string;
  heat: number;
}

export interface BribeAcceptedEvent {
  type: 'BribeAccepted';
  cost: number;
  heatReduction: number;
  heat: number;
  money: number;
}

export interface BribeRejectedEvent {
  type: 'BribeRejected';
  message: string;
}

export interface PlayerArrestedEvent {
  type: 'PlayerArrested';
  encounterId?: string;
  message: string;
}

export interface HeatDecayedEvent {
  type: 'HeatDecayed';
  amount: number;
  heat: number;
}

export interface ProactiveBribeAcceptedEvent {
  type: 'ProactiveBribeAccepted';
  cost: number;
  heatReduction: number;
  heat: number;
  money: number;
}

export interface ProactiveBribeRejectedEvent {
  type: 'ProactiveBribeRejected';
  message: string;
  heatIncrease: number;
  heat: number;
}

export interface JailBookedEvent {
  type: 'JailBooked';
  bailAmount: number;
  releaseDay: number;
  moneyConfiscated: number;
  candyConfiscated: number;
  heat: number;
  message: string;
}

export interface TrialRequestedEvent {
  type: 'TrialRequested';
  releaseDay: number;
  bailAmount: number;
  rounds: number;
}

export interface TrialArgumentPresentedEvent {
  type: 'TrialArgumentPresented';
  approachId: string;
  success: boolean;
  persuasionGained: number;
  persuasion: number;
  chance: number;
}

export type TrialVerdict = 'dismissed' | 'reduced' | 'upheld' | 'contempt';

export interface TrialVerdictReachedEvent {
  type: 'TrialVerdictReached';
  verdict: TrialVerdict;
  persuasion: number;
  releaseDay?: number;
  bailAmount?: number;
  message: string;
}

export interface BailPaidEvent {
  type: 'BailPaid';
  amount: number;
  money: number;
}

export interface JailTimeServedEvent {
  type: 'JailTimeServed';
  daysServed: number;
  releaseDay: number;
}

export interface CharityDonatedEvent {
  type: 'CharityDonated';
  charityId: InteractionId;
  amount: number;
  heatReduced: number;
  reputationGained: number;
}

export interface ChannelUnlockedEvent {
  type: 'ChannelUnlocked';
  channelId: ChannelId;
}

export interface PassiveSaleCompletedEvent {
  type: 'PassiveSaleCompleted';
  channelId: ChannelId;
  candyId: ItemId;
  quantity: number;
  unitPrice: number;
  totalProceeds: number;
  riskAdded: number;
  heat: number;
}

export interface PassiveSaleRejectedEvent {
  type: 'PassiveSaleRejected';
  channelId: ChannelId;
  candyId: ItemId;
  quantity: number;
  riskAdded: number;
  heat: number;
  message: string;
}

export interface UpkeepChargedEvent {
  type: 'UpkeepCharged';
  channelId: ChannelId;
  amount: number;
  money: number;
}

export interface ChannelLockedEvent {
  type: 'ChannelLocked';
  channelId: ChannelId;
  reason: string;
}

export interface DistrictTraveledEvent {
  type: 'DistrictTraveled';
  fromDistrictId: DistrictId;
  toDistrictId: DistrictId;
}

export interface BuildingEnteredEvent {
  type: 'BuildingEntered';
  buildingId: BuildingId;
  districtId: DistrictId;
}

export interface BuildingExitedEvent {
  type: 'BuildingExited';
  buildingId: BuildingId;
  districtId: DistrictId;
}

export interface XpGainedEvent {
  type: 'XpGained';
  amount: number;
  xp: number;
  level: number;
}

export interface LevelUpEvent {
  type: 'LevelUp';
  level: number;
  skillPoints: number;
}

export interface SkillLearnedEvent {
  type: 'SkillLearned';
  skillId: SkillId;
  rank: number;
  skillPoints: number;
}

export interface NotificationRaisedEvent {
  type: 'NotificationRaised';
  message: string;
  code?: string;
}

export type GameEvent =
  | GameStartedEvent
  | GameLoadedEvent
  | GameSavedEvent
  | SaleCompletedEvent
  | SaleRejectedEvent
  | StockPurchasedEvent
  | InventoryChangedEvent
  | MoneyChangedEvent
  | HeatChangedEvent
  | ReputationChangedEvent
  | ClockAdvancedEvent
  | PoliceEncounterStartedEvent
  | BribeAcceptedEvent
  | BribeRejectedEvent
  | PlayerArrestedEvent
  | HeatDecayedEvent
  | ProactiveBribeAcceptedEvent
  | ProactiveBribeRejectedEvent
  | JailBookedEvent
  | TrialRequestedEvent
  | TrialArgumentPresentedEvent
  | TrialVerdictReachedEvent
  | BailPaidEvent
  | JailTimeServedEvent
  | CharityDonatedEvent
  | ChannelUnlockedEvent
  | PassiveSaleCompletedEvent
  | PassiveSaleRejectedEvent
  | UpkeepChargedEvent
  | ChannelLockedEvent
  | DistrictTraveledEvent
  | BuildingEnteredEvent
  | BuildingExitedEvent
  | XpGainedEvent
  | LevelUpEvent
  | SkillLearnedEvent
  | NotificationRaisedEvent;

export type GameEventType = GameEvent['type'];
