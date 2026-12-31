import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import type { ChannelId, ItemId, NpcId } from '@core/types/ids';
import { clampHeat } from '@core/systems/risk-system';
import { computeSalePreview } from '@core/systems/economy-system';
import { getInventoryQuantity } from '@core/systems/inventory-system';

export interface SaleViewInput {
  channelId: ChannelId;
  npcId: NpcId;
  candyId?: ItemId;
  quantity?: number;
}

export interface SalePreviewView {
  unitPrice: number;
  totalProceeds: number;
  successChance: number;
  successPercent: number;
  successRiskAdded: number;
  rejectedRiskAdded: number;
  successHeatPreview: number;
  rejectedHeatPreview: number;
}

export interface SaleView {
  candyId: ItemId;
  candyName: string;
  ownedQuantity: number;
  maxQuantity: number;
  quantity: number;
  outOfStock: boolean;
  confirmAvailable: boolean;
  error?: string;
  preview?: SalePreviewView;
  heat: number;
}

export function selectDefaultSaleCandyId(
  content: ContentRegistry,
): ItemId | undefined {
  const initialCandy = content.balance.initial.candyId;
  if (content.hasCandy(initialCandy)) return initialCandy;
  const candy = content.listItems().find((item) => item.kind === 'candy');
  return candy?.id;
}

export function selectSaleView(
  state: Pick<GameState, 'inventory' | 'heat' | 'player'>,
  content: ContentRegistry,
  input: SaleViewInput,
): SaleView {
  const candyId = input.candyId ?? selectDefaultSaleCandyId(content);
  if (!candyId || !content.hasCandy(candyId)) {
    throw new Error('No candy definition is available for the sale screen.');
  }
  const candy = content.getCandy(candyId);
  const ownedQuantity = getInventoryQuantity(state.inventory, candyId);
  const outOfStock = ownedQuantity <= 0;
  const requested = input.quantity ?? 1;
  const quantity = outOfStock
    ? 0
    : Math.min(ownedQuantity, Math.max(1, Math.round(Number.isFinite(requested) ? requested : 1)));

  if (outOfStock || quantity <= 0) {
    return {
      candyId,
      candyName: candy.name,
      ownedQuantity,
      maxQuantity: ownedQuantity,
      quantity: 0,
      outOfStock: true,
      confirmAvailable: false,
      error: 'Out of stock - no candy available to sell.',
      heat: state.heat,
    };
  }

  const preview = computeSalePreview(
    state,
    {
      candyId,
      channelId: input.channelId,
      npcId: input.npcId,
      quantity,
    },
    content,
  );
  const successHeatPreview = clampHeat(preview.successRiskAdded + state.heat);
  const rejectedHeatPreview = clampHeat(preview.rejectedRiskAdded + state.heat);
  return {
    candyId,
    candyName: candy.name,
    ownedQuantity,
    maxQuantity: ownedQuantity,
    quantity,
    outOfStock: false,
    confirmAvailable: quantity > 0 && quantity <= ownedQuantity,
    preview: {
      unitPrice: preview.unitPrice,
      totalProceeds: preview.totalProceeds,
      successChance: preview.successChance,
      successPercent: Math.round(preview.successChance * 100),
      successRiskAdded: preview.successRiskAdded,
      rejectedRiskAdded: preview.rejectedRiskAdded,
      successHeatPreview,
      rejectedHeatPreview,
    },
    heat: state.heat,
  };
}
