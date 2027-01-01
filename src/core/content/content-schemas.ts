import type {
  BuildingId,
  ChannelId,
  CityObjectId,
  DialogueNodeId,
  DialogueTreeId,
  DistrictId,
  InteractionId,
  ItemId,
  NpcId,
  SkillId,
} from '@core/types/ids';

/** `'key'` is reserved for future non-channel story items; it is not part of the MVP `ItemKind`. */
export type ItemKind = 'candy' | 'consumable';

export interface ItemDefinition {
  id: ItemId;
  kind: ItemKind;
  name: string;
  description: string;
}

export interface CandyDefinition extends ItemDefinition {
  kind: 'candy';
  basePrice: number;
  baseRisk: number;
  tags: string[];
}

export interface ConsumableDefinition extends ItemDefinition {
  kind: 'consumable';
}

export interface SkillDefinition {
  id: SkillId;
  name: string;
  maxRank: number;
  saleSuccessBonusPerRank: number;
}

export type DialogueAction =
  | { type: 'OPEN_STREET_SALE'; channelId: ChannelId; npcId: NpcId }
  | { type: 'OPEN_SUPPLIER'; supplierId: InteractionId }
  | { type: 'CLOSE' };

export interface DialogueChoice {
  id: string;
  label: string;
  nextNodeId?: DialogueNodeId;
  action?: DialogueAction;
}

export interface DialogueNodeDefinition {
  id: DialogueNodeId;
  speaker: NpcId | 'player';
  text: string;
  nextNodeId?: DialogueNodeId;
  choices?: DialogueChoice[];
  /** Runs after advancing past a terminal/action node; skipped on cancel. */
  action?: DialogueAction;
}

export interface DialogueTreeDefinition {
  id: DialogueTreeId;
  startNodeId: DialogueNodeId;
  nodes: Record<DialogueNodeId, DialogueNodeDefinition>;
}

export interface DistrictDefinition {
  id: DistrictId;
  name: string;
  tilemapKey: string;
  spawnPoint: { x: number; y: number };
  bounds: { widthPx: number; heightPx: number };
  interactionRadiusPx: number;
  priceMultiplier: number;
  riskMultiplier: number;
  demandBonus: number;
  npcIds: NpcId[];
  /** Charity or supplier IDs; `InteractionId` is unique across both collections combined. */
  interactionIds: InteractionId[];
  /** Interactive city objects placed in this district. */
  cityObjectIds: CityObjectId[];
  /** Enterable buildings whose exterior doors are placed in this district. */
  buildingIds: BuildingId[];
}

export type CityObjectAction = 'inspect' | 'rest';

export interface CityObjectDefinition {
  id: CityObjectId;
  name: string;
  /** Full interaction prompt, e.g. "E: Sit on Plaza Bench". */
  prompt: string;
  description: string;
  action: CityObjectAction;
}

export interface BuildingDefinition {
  id: BuildingId;
  name: string;
  districtId: DistrictId;
  /** Walkable tile-center interaction point in front of the door; also the exit return point. */
  exteriorPosition: { x: number; y: number };
  /** Full exterior interaction prompt, e.g. "E: Enter Sweet Spot Candy Shop". */
  prompt: string;
  description: string;
  interiorTilemapKey: string;
  interiorBounds: { widthPx: number; heightPx: number };
  /** Walkable arrival point inside the interior map. */
  interiorSpawn: { x: number; y: number };
  /** Walkable exit interaction point inside the interior map. */
  interiorExit: { x: number; y: number };
  /** Full interior exit prompt, e.g. "E: Exit to Downtown". */
  exitPrompt: string;
}

export interface NpcDefinition {
  id: NpcId;
  name: string;
  spriteKey: string;
  dialogueTreeId: DialogueTreeId;
  preferences: {
    candyTags?: string[];
    priceMultiplier: number;
    trustBonus: number;
  };
}

export type UnlockRequirement =
  | { type: 'money'; amount: number }
  | { type: 'item'; itemId: ItemId; quantity: number }
  | { type: 'skill'; skillId: SkillId; rank: number };

export interface SalesChannelDefinition {
  id: ChannelId;
  name: string;
  mode: 'active' | 'passive';
  unlockedByDefault: boolean;
  unlockRequirements?: UnlockRequirement[];
  priceMultiplier: number;
  riskMultiplier: number;
  successBonus: number;
  /** Daily maintenance charged when the clock rolls over while playing. */
  upkeepCostPerDay?: number;
  /** Extra per-item inventory capacity granted while the channel is unlocked. */
  capacityBonus?: number;
}

export interface CharityDefinition {
  /** Unique across charities and suppliers combined (shared InteractionId namespace). */
  id: InteractionId;
  name: string;
}

export interface SupplierDefinition {
  /** Unique across charities and suppliers combined (shared InteractionId namespace). */
  id: InteractionId;
  name: string;
  candyId: ItemId;
  unitCost: number;
  maxStock: number;
}

export interface TrialApproachDefinition {
  id: string;
  name: string;
  description: string;
  /** Base success probability in 0..1. */
  successChance: number;
  /** Additional success probability scaled by clamped reputation/maxReputation. */
  reputationSuccessBonus: number;
  /** Positive integer persuasion added on a successful argument. */
  persuasionPoints: number;
}

export interface BalanceConfig {
  baseSaleSuccess: number;
  heatPenaltyPerHeatPoint: number;
  quantityPenaltyPerUnit: number;
  minSuccessChance: number;
  maxSuccessChance: number;
  tagAffinityBonus: number;
  baseTransactionRisk: number;
  rejectedSaleRiskMultiplier: number;
  saleTimeCostMinutes: number;
  restockTimeCostMinutes: number;
  charityTimeCostMinutes: number;
  bribeTimeCostMinutes: number;
  restTimeCostMinutes: number;
  travelTimeCostMinutes: number;
  passiveSaleTimeCostMinutes: number;
  xpPerSuccessfulSale: number;
  xpPerLevel: number;
  learnSkillTimeCostMinutes: number;
  heatDecayMinutesPerPoint: number;
  heatThreshold: number;
  maxReputation: number;
  maxInventoryPerItem: number;
  bribe: {
    cost: number;
    successChance: number;
    heatReduction: number;
  };
  proactiveBribe: {
    cost: number;
    successChance: number;
    heatReduction: number;
    failureHeatIncrease: number;
    minHeat: number;
  };
  jail: {
    sentenceDays: number;
    bailCost: number;
    bailTimeCostMinutes: number;
    confiscateMoneyPercent: number;
    confiscateCandyPercent: number;
    heatAfterBooking: number;
  };
  court: {
    rounds: number;
    persuasionToDismiss: number;
    persuasionToReduce: number;
    argumentTimeCostMinutes: number;
    bailReductionPercent: number;
    bailIncreasePercent: number;
    extraSentenceDays: number;
  };
  charity: {
    moneyPerHeatPoint: number;
    moneyPerReputationPoint: number;
    minDonation: number;
  };
  initial: {
    money: number;
    heat: number;
    reputation: number;
    day: number;
    minutes: number;
    candyId: ItemId;
    candyQuantity: number;
  };
}

export interface MapObjectProperty {
  name: string;
  type?: string;
  value: unknown;
}

export interface MapObjectContract {
  id?: number;
  name?: string;
  type?: string;
  class?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  properties?: MapObjectProperty[];
}

export interface MapLayerContract {
  id?: number;
  name: string;
  type: string;
  width?: number;
  height?: number;
  data?: number[];
  objects?: MapObjectContract[];
  visible?: boolean;
}

export interface MapTilesetContract {
  firstgid?: number;
  name?: string;
  source?: string;
  tilewidth?: number;
  tileheight?: number;
  margin?: number;
  spacing?: number;
  tilecount?: number;
  columns?: number;
  image?: string;
  imagewidth?: number;
  imageheight?: number;
}

/** Pure Tiled `.tmj` shape (subset) validated by core content validation. */
export interface TiledMapContract {
  type?: string;
  orientation?: string;
  infinite?: boolean;
  renderorder?: string;
  width?: number;
  height?: number;
  tilewidth?: number;
  tileheight?: number;
  layers?: MapLayerContract[];
  tilesets?: MapTilesetContract[];
}

export interface ContentDataset {
  contentVersion: string;
  balance: BalanceConfig;
  items: ItemDefinition[];
  skills: SkillDefinition[];
  districts: DistrictDefinition[];
  npcs: NpcDefinition[];
  dialogueTrees: DialogueTreeDefinition[];
  channels: SalesChannelDefinition[];
  charities: CharityDefinition[];
  suppliers: SupplierDefinition[];
  trialApproaches: TrialApproachDefinition[];
  cityObjects: CityObjectDefinition[];
  buildings: BuildingDefinition[];
  /** Map contracts keyed by district/building `tilemapKey`. */
  maps: Record<string, TiledMapContract>;
}

export const REQUIRED_MAP_LAYER_NAMES = ['ground', 'collision', 'objects'] as const;
export const MAP_TILE_SIZE = 16;
export const REQUIRED_TILESET_CONTRACT = {
  name: 'tileset-16',
  tilewidth: 16,
  tileheight: 16,
  margin: 0,
  spacing: 0,
  tilecount: 64,
  columns: 8,
  imagewidth: 128,
  imageheight: 128,
} as const;
