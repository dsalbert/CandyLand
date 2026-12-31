import type { ContentRegistry } from '@core/content/ContentRegistry';
import type {
  BalanceConfig,
  CandyDefinition,
  DistrictDefinition,
  NpcDefinition,
  SalesChannelDefinition,
} from '@core/content/content-schemas';
import type { ChannelId, ItemId, NpcId } from '@core/types/ids';
import type { GameState } from '@core/state/GameState';
import { getInventoryQuantity } from '@core/systems/inventory-system';
import { calculateSkillSuccessBonus } from '@core/systems/progression-system';

export interface SaleInput {
  candyId: ItemId;
  channelId: ChannelId;
  npcId: NpcId;
  quantity: number;
}

export interface SalePreview {
  unitPrice: number;
  totalProceeds: number;
  successChance: number;
  tagAffinityBonus: number;
  skillBonus: number;
  heatPenalty: number;
  quantityPenalty: number;
  perUnitRisk: number;
  successRiskAdded: number;
  rejectedRiskAdded: number;
}

export interface PassiveSaleInput {
  candyId: ItemId;
  channelId: ChannelId;
  quantity: number;
}

export interface PassiveSalePreview {
  unitPrice: number;
  totalProceeds: number;
  successChance: number;
  skillBonus: number;
  heatPenalty: number;
  quantityPenalty: number;
  perUnitRisk: number;
  successRiskAdded: number;
  rejectedRiskAdded: number;
}

export interface SaleOffer {
  candyId: ItemId;
  channelId: ChannelId;
  npcId: NpcId;
  quantity: number;
  ownedQuantity: number;
  outOfStock: boolean;
  confirmAvailable: boolean;
  preview?: SalePreview;
  error?: string;
}

export function calculateUnitPrice(
  candy: Pick<CandyDefinition, 'basePrice'>,
  district: Pick<DistrictDefinition, 'priceMultiplier'>,
  channel: Pick<SalesChannelDefinition, 'priceMultiplier'>,
  npc: Pick<NpcDefinition, 'preferences'>,
): number {
  const raw =
    candy.basePrice *
    district.priceMultiplier *
    channel.priceMultiplier *
    npc.preferences.priceMultiplier;
  return Math.max(1, Math.round(raw));
}

export function calculateTotalProceeds(unitPrice: number, quantity: number): number {
  return unitPrice * quantity;
}

export function calculateTagAffinityBonus(
  candy: Pick<CandyDefinition, 'tags'>,
  npc: Pick<NpcDefinition, 'preferences'>,
  balance: Pick<BalanceConfig, 'tagAffinityBonus'>,
): number {
  const preferredTags = npc.preferences.candyTags ?? [];
  if (preferredTags.length === 0) return 0;
  const preferred = new Set(preferredTags);
  return candy.tags.some((tag) => preferred.has(tag)) ? balance.tagAffinityBonus : 0;
}

export function calculateSkillBonus(
  state: Pick<GameState, 'player'>,
  content: ContentRegistry,
): number {
  return calculateSkillSuccessBonus(state.player.skills, content);
}

export function calculateSuccessChance(
  state: Pick<GameState, 'heat' | 'player'>,
  candy: Pick<CandyDefinition, 'tags'>,
  district: Pick<DistrictDefinition, 'demandBonus'>,
  channel: Pick<SalesChannelDefinition, 'successBonus'>,
  npc: Pick<NpcDefinition, 'preferences'>,
  quantity: number,
  content: ContentRegistry,
): number {
  const balance = content.balance;
  const tagAffinityBonus = calculateTagAffinityBonus(candy, npc, balance);
  const skillBonus = calculateSkillBonus(state, content);
  const heatPenalty = state.heat * balance.heatPenaltyPerHeatPoint;
  const quantityPenalty =
    Math.max(0, quantity - 1) * balance.quantityPenaltyPerUnit;
  const raw =
    balance.baseSaleSuccess +
    npc.preferences.trustBonus +
    district.demandBonus +
    channel.successBonus +
    tagAffinityBonus +
    skillBonus -
    heatPenalty -
    quantityPenalty;
  return Math.min(
    balance.maxSuccessChance,
    Math.max(balance.minSuccessChance, raw),
  );
}

export function calculatePerUnitRisk(
  candy: Pick<CandyDefinition, 'baseRisk'>,
  channel: Pick<SalesChannelDefinition, 'riskMultiplier'>,
  district: Pick<DistrictDefinition, 'riskMultiplier'>,
): number {
  return candy.baseRisk * channel.riskMultiplier * district.riskMultiplier;
}

export function calculateRiskAdded(
  baseTransactionRisk: number,
  perUnitRisk: number,
  quantity: number,
  outcomeRiskMultiplier: number,
): number {
  return Math.max(
    1,
    Math.round(
      (baseTransactionRisk + perUnitRisk * quantity) * outcomeRiskMultiplier,
    ),
  );
}

export function computeSalePreview(
  state: Pick<GameState, 'heat' | 'player'>,
  input: SaleInput,
  content: ContentRegistry,
): SalePreview {
  if (
    !Number.isFinite(input.quantity) ||
    !Number.isInteger(input.quantity) ||
    input.quantity <= 0
  ) {
    throw new RangeError('Sale quantity must be a positive integer.');
  }
  const candy = content.getCandy(input.candyId);
  const district = content.getDistrict(state.player.districtId);
  const channel = content.getChannel(input.channelId);
  const npc = content.getNpc(input.npcId);
  const balance = content.balance;
  const unitPrice = calculateUnitPrice(candy, district, channel, npc);
  const totalProceeds = calculateTotalProceeds(unitPrice, input.quantity);
  const tagAffinityBonus = calculateTagAffinityBonus(candy, npc, balance);
  const skillBonus = calculateSkillBonus(state, content);
  const heatPenalty = state.heat * balance.heatPenaltyPerHeatPoint;
  const quantityPenalty =
    Math.max(0, input.quantity - 1) * balance.quantityPenaltyPerUnit;
  const successChance = calculateSuccessChance(
    state,
    candy,
    district,
    channel,
    npc,
    input.quantity,
    content,
  );
  const perUnitRisk = calculatePerUnitRisk(candy, channel, district);
  return {
    unitPrice,
    totalProceeds,
    successChance,
    tagAffinityBonus,
    skillBonus,
    heatPenalty,
    quantityPenalty,
    perUnitRisk,
    successRiskAdded: calculateRiskAdded(
      balance.baseTransactionRisk,
      perUnitRisk,
      input.quantity,
      1,
    ),
    rejectedRiskAdded: calculateRiskAdded(
      balance.baseTransactionRisk,
      perUnitRisk,
      input.quantity,
      balance.rejectedSaleRiskMultiplier,
    ),
  };
}

export function calculatePassiveUnitPrice(
  candy: Pick<CandyDefinition, 'basePrice'>,
  district: Pick<DistrictDefinition, 'priceMultiplier'>,
  channel: Pick<SalesChannelDefinition, 'priceMultiplier'>,
): number {
  const raw =
    candy.basePrice * district.priceMultiplier * channel.priceMultiplier;
  return Math.max(1, Math.round(raw));
}

export function computePassiveSalePreview(
  state: Pick<GameState, 'heat' | 'player'>,
  input: PassiveSaleInput,
  content: ContentRegistry,
): PassiveSalePreview {
  if (
    !Number.isFinite(input.quantity) ||
    !Number.isInteger(input.quantity) ||
    input.quantity <= 0
  ) {
    throw new RangeError('Sale quantity must be a positive integer.');
  }
  const candy = content.getCandy(input.candyId);
  const district = content.getDistrict(state.player.districtId);
  const channel = content.getChannel(input.channelId);
  const balance = content.balance;
  const unitPrice = calculatePassiveUnitPrice(candy, district, channel);
  const totalProceeds = calculateTotalProceeds(unitPrice, input.quantity);
  const skillBonus = calculateSkillBonus(state, content);
  const heatPenalty = state.heat * balance.heatPenaltyPerHeatPoint;
  const quantityPenalty =
    Math.max(0, input.quantity - 1) * balance.quantityPenaltyPerUnit;
  const rawSuccess =
    balance.baseSaleSuccess +
    district.demandBonus +
    channel.successBonus +
    skillBonus -
    heatPenalty -
    quantityPenalty;
  const successChance = Math.min(
    balance.maxSuccessChance,
    Math.max(balance.minSuccessChance, rawSuccess),
  );
  const perUnitRisk = calculatePerUnitRisk(candy, channel, district);
  return {
    unitPrice,
    totalProceeds,
    successChance,
    skillBonus,
    heatPenalty,
    quantityPenalty,
    perUnitRisk,
    successRiskAdded: calculateRiskAdded(
      balance.baseTransactionRisk,
      perUnitRisk,
      input.quantity,
      1,
    ),
    rejectedRiskAdded: calculateRiskAdded(
      balance.baseTransactionRisk,
      perUnitRisk,
      input.quantity,
      balance.rejectedSaleRiskMultiplier,
    ),
  };
}

export function createSaleOffer(
  state: Pick<GameState, 'heat' | 'player' | 'inventory'>,
  input: SaleInput,
  content: ContentRegistry,
): SaleOffer {
  const ownedQuantity = getInventoryQuantity(state.inventory, input.candyId);
  const outOfStock = ownedQuantity <= 0;
  const baseOffer: SaleOffer = {
    candyId: input.candyId,
    channelId: input.channelId,
    npcId: input.npcId,
    quantity: input.quantity,
    ownedQuantity,
    outOfStock,
    confirmAvailable: false,
  };
  if (
    !Number.isFinite(input.quantity) ||
    !Number.isInteger(input.quantity) ||
    input.quantity <= 0
  ) {
    return { ...baseOffer, error: 'Sale quantity must be a positive integer.' };
  }
  let preview: SalePreview;
  try {
    preview = computeSalePreview(state, input, content);
  } catch (error) {
    return {
      ...baseOffer,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  if (outOfStock) {
    return {
      ...baseOffer,
      preview,
      error: 'Out of stock.',
    };
  }
  if (input.quantity > ownedQuantity) {
    return {
      ...baseOffer,
      preview,
      error: `Cannot sell ${input.quantity}; only ${ownedQuantity} owned.`,
    };
  }
  return {
    ...baseOffer,
    preview,
    confirmAvailable: true,
  };
}
