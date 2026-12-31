import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { SalesChannelDefinition, UnlockRequirement } from '@core/content/content-schemas';
import type { GameState } from '@core/state/GameState';
import type { ChannelId, ItemId } from '@core/types/ids';
import {
  getChannelUnlockBlockedReason,
  getInventoryCapacity,
} from '@core/systems/channel-system';
import { computePassiveSalePreview } from '@core/systems/economy-system';
import { getInventoryQuantity } from '@core/systems/inventory-system';
import { clampHeat } from '@core/systems/risk-system';
import { selectDefaultSaleCandyId } from './sale-selectors';

export type ChannelBadge = 'ACTIVE' | 'LOCKED' | 'OWNED';

export interface ChannelRowView {
  id: ChannelId;
  name: string;
  mode: 'active' | 'passive';
  unlocked: boolean;
  active: boolean;
  locked: boolean;
  badge: ChannelBadge;
  salesCompleted: number;
  upkeepCostPerDay: number;
  capacityBonus: number;
  priceMultiplier: number;
  riskMultiplier: number;
  successBonus: number;
  requirementText: string;
  detail: string;
  canUnlock: boolean;
  unlockBlockedReason?: string;
}

export interface ChannelsView {
  money: number;
  inventoryCapacity: number;
  passiveSaleTimeCostMinutes: number;
  channels: ChannelRowView[];
}

export interface ChannelOrderInput {
  channelId: ChannelId;
  candyId?: ItemId;
  quantity?: number;
}

export interface ChannelOrderPreviewView {
  unitPrice: number;
  totalProceeds: number;
  successPercent: number;
  successRiskAdded: number;
  rejectedRiskAdded: number;
  successHeatPreview: number;
  rejectedHeatPreview: number;
}

export interface ChannelOrderView {
  channelId: ChannelId;
  channelName: string;
  passive: boolean;
  unlocked: boolean;
  candyId?: ItemId;
  candyName?: string;
  ownedCandyIds: ItemId[];
  ownedQuantity: number;
  quantity: number;
  maxQuantity: number;
  outOfStock: boolean;
  confirmAvailable: boolean;
  error?: string;
  preview?: ChannelOrderPreviewView;
}

function describeRequirement(
  requirement: UnlockRequirement,
  content: ContentRegistry,
): string {
  if (requirement.type === 'money') return `$${requirement.amount}`;
  if (requirement.type === 'item') {
    const name = content.hasItem(requirement.itemId)
      ? content.getItem(requirement.itemId).name
      : String(requirement.itemId);
    return `${name} x${requirement.quantity}`;
  }
  const name = content.hasSkill(requirement.skillId)
    ? content.getSkill(requirement.skillId).name
    : String(requirement.skillId);
  return `${name} rank ${requirement.rank}`;
}

export function describeChannelRequirements(
  channel: Pick<SalesChannelDefinition, 'unlockRequirements'>,
  content: ContentRegistry,
): string {
  const requirements = channel.unlockRequirements ?? [];
  if (requirements.length === 0) return 'None';
  return requirements
    .map((requirement) => describeRequirement(requirement, content))
    .join(' + ');
}

function formatPercent(value: number): number {
  return Number((value * 100).toFixed(2));
}

function formatMultiplier(value: number): string {
  return Number(value.toFixed(2)).toString();
}

export function describeChannelDetails(
  row: ChannelRowView,
  content: ContentRegistry,
): string {
  const channel = content.getChannel(row.id);
  const multipliers = `Price x${formatMultiplier(channel.priceMultiplier)} | Risk x${formatMultiplier(channel.riskMultiplier)} | Success +${formatPercent(channel.successBonus)}%`;
  const extras: string[] = [];
  if (row.upkeepCostPerDay > 0) extras.push(`Upkeep $${row.upkeepCostPerDay}/day`);
  else if (channel.mode === 'passive') extras.push('No upkeep');
  if (row.capacityBonus > 0) extras.push(`Capacity +${row.capacityBonus}`);
  const extraText = extras.length > 0 ? ` | ${extras.join(' | ')}` : '';
  if (row.locked) {
    return `Unlock: ${row.requirementText} | ${multipliers}${extraText}`;
  }
  return `${multipliers}${extraText} | Sales ${row.salesCompleted}`;
}

function rowDetail(
  channel: SalesChannelDefinition,
  unlocked: boolean,
  content: ContentRegistry,
): string {
  if (channel.mode === 'active') {
    return unlocked ? 'Active sales channel' : 'Locked active channel';
  }
  if (!unlocked) {
    return `Unlock: ${describeChannelRequirements(channel, content)}`;
  }
  const parts: string[] = [];
  if (channel.upkeepCostPerDay && channel.upkeepCostPerDay > 0) {
    parts.push(`Upkeep $${channel.upkeepCostPerDay}/day`);
  } else {
    parts.push('No upkeep');
  }
  if (channel.capacityBonus && channel.capacityBonus > 0) {
    parts.push(`Capacity +${channel.capacityBonus}`);
  }
  return parts.join(' | ');
}

export function selectChannelsView(
  state: Pick<GameState, 'channels' | 'money' | 'inventory' | 'player'>,
  content: ContentRegistry,
): ChannelsView {
  const rows: ChannelRowView[] = content.listChannels().map((channel) => {
    const runtime = state.channels[channel.id];
    const unlocked = runtime?.unlocked ?? false;
    const active = channel.mode === 'active' && unlocked;
    const locked = !unlocked;
    const badge: ChannelBadge = active ? 'ACTIVE' : locked ? 'LOCKED' : 'OWNED';
    const blockedReason = locked
      ? getChannelUnlockBlockedReason(state, channel, content)
      : undefined;
    const canUnlock = locked && blockedReason === undefined;
    return {
      id: channel.id,
      name: channel.name,
      mode: channel.mode,
      unlocked,
      active,
      locked,
      badge,
      salesCompleted: runtime?.salesCompleted ?? 0,
      upkeepCostPerDay: channel.upkeepCostPerDay ?? 0,
      capacityBonus: channel.capacityBonus ?? 0,
      priceMultiplier: channel.priceMultiplier,
      riskMultiplier: channel.riskMultiplier,
      successBonus: channel.successBonus,
      requirementText: describeChannelRequirements(channel, content),
      detail: rowDetail(channel, unlocked, content),
      canUnlock,
      ...(blockedReason ? { unlockBlockedReason: blockedReason } : {}),
    };
  });
  return {
    money: state.money,
    inventoryCapacity: getInventoryCapacity(state, content),
    passiveSaleTimeCostMinutes: content.balance.passiveSaleTimeCostMinutes,
    channels: rows,
  };
}

export function selectInitialChannelIndex(view: ChannelsView): number {
  if (view.channels.length === 0) return -1;
  const unlockedPassive = view.channels.findIndex(
    (channel) => channel.mode === 'passive' && channel.unlocked,
  );
  return unlockedPassive >= 0 ? unlockedPassive : 0;
}

export function selectChannelOrderView(
  state: Pick<GameState, 'channels' | 'heat' | 'inventory' | 'player'>,
  content: ContentRegistry,
  input: ChannelOrderInput,
): ChannelOrderView {
  if (!content.hasChannel(input.channelId)) {
    throw new Error(`Unknown channel '${String(input.channelId)}'.`);
  }
  const channel = content.getChannel(input.channelId);
  const unlocked = state.channels[channel.id]?.unlocked ?? false;
  const passive = channel.mode === 'passive';
  const ownedCandyIds = content
    .listItems()
    .filter(
      (item) =>
        item.kind === 'candy' && getInventoryQuantity(state.inventory, item.id) > 0,
    )
    .map((item) => item.id);
  const fallbackCandyId = selectDefaultSaleCandyId(content, state);
  const candyId =
    input.candyId && content.hasCandy(input.candyId)
      ? input.candyId
      : fallbackCandyId;
  if (!candyId || !content.hasCandy(candyId)) {
    return {
      channelId: channel.id,
      channelName: channel.name,
      passive,
      unlocked,
      ownedCandyIds,
      ownedQuantity: 0,
      quantity: 0,
      maxQuantity: 0,
      outOfStock: true,
      confirmAvailable: false,
      error: 'No candy definition is available for orders.',
    };
  }
  const candy = content.getCandy(candyId);
  const ownedQuantity = getInventoryQuantity(state.inventory, candyId);
  const outOfStock = ownedQuantity <= 0;
  const requested = input.quantity ?? 1;
  const quantity = outOfStock
    ? 0
    : Math.min(
        ownedQuantity,
        Math.max(
          1,
          Math.round(Number.isFinite(requested) ? requested : 1),
        ),
      );

  const base = {
    channelId: channel.id,
    channelName: channel.name,
    passive,
    unlocked,
    candyId,
    candyName: candy.name,
    ownedCandyIds,
    ownedQuantity,
    quantity,
    maxQuantity: ownedQuantity,
    outOfStock,
    confirmAvailable: false,
  };
  if (!passive) {
    return {
      ...base,
      error: 'Active channels are used from the world.',
    };
  }
  if (!unlocked) {
    return {
      ...base,
      error: `Channel '${channel.name}' is locked.`,
    };
  }
  if (outOfStock) {
    return {
      ...base,
      error: 'Out of stock - no candy available to sell.',
    };
  }
  const preview = computePassiveSalePreview(
    state,
    { candyId, channelId: channel.id, quantity },
    content,
  );
  return {
    ...base,
    confirmAvailable: quantity > 0 && quantity <= ownedQuantity,
    preview: {
      unitPrice: preview.unitPrice,
      totalProceeds: preview.totalProceeds,
      successPercent: Math.round(preview.successChance * 100),
      successRiskAdded: preview.successRiskAdded,
      rejectedRiskAdded: preview.rejectedRiskAdded,
      successHeatPreview: clampHeat(state.heat + preview.successRiskAdded),
      rejectedHeatPreview: clampHeat(state.heat + preview.rejectedRiskAdded),
    },
  };
}
