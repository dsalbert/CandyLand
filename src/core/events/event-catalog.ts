import type { GameEventType } from '@core/events/GameEvent';

export const GAME_EVENT_TYPES: readonly GameEventType[] = [
  'GameStarted',
  'GameLoaded',
  'GameSaved',
  'SaleCompleted',
  'SaleRejected',
  'StockPurchased',
  'InventoryChanged',
  'MoneyChanged',
  'HeatChanged',
  'ReputationChanged',
  'ClockAdvanced',
  'PoliceEncounterStarted',
  'BribeAccepted',
  'BribeRejected',
  'PlayerArrested',
  'CharityDonated',
  'ChannelUnlocked',
  'DistrictTraveled',
  'NotificationRaised',
];
