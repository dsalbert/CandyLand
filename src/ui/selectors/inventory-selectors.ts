import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { SupplierDefinition } from '@core/content/content-schemas';
import type { GameState } from '@core/state/GameState';
import type { InteractionId, ItemId } from '@core/types/ids';
import { getInventoryQuantity } from '@core/systems/inventory-system';

export interface InventoryEntryView {
  itemId: ItemId;
  name: string;
  description: string;
  kind: string;
  quantity: number;
}

export interface InventoryView {
  entries: InventoryEntryView[];
  empty: boolean;
}

export function selectInventoryView(
  state: Pick<GameState, 'inventory'>,
  content: ContentRegistry,
): InventoryView {
  const entries: InventoryEntryView[] = [];
  for (const item of content.listItems()) {
    const quantity = getInventoryQuantity(state.inventory, item.id);
    if (quantity <= 0) continue;
    entries.push({
      itemId: item.id,
      name: item.name,
      description: item.description,
      kind: item.kind,
      quantity,
    });
  }
  return { entries, empty: entries.length === 0 };
}

export interface SupplierView {
  supplierId: InteractionId;
  supplierName: string;
  candyId: ItemId;
  candyName: string;
  unitCost: number;
  quantity: number;
  owned: number;
  stockCap: number;
  supplierMaxStock: number;
  totalCost: number;
  money: number;
  validationError?: string;
  valid: boolean;
}

export function selectSupplierView(
  state: Pick<GameState, 'inventory' | 'money'>,
  supplier: SupplierDefinition,
  candyName: string,
  stockCap: number,
  quantity: number,
): SupplierView {
  const owned = getInventoryQuantity(state.inventory, supplier.candyId);
  const safeQuantity = Number.isFinite(quantity) ? Math.round(quantity) : 0;
  const totalCost = supplier.unitCost * safeQuantity;
  let validationError: string | undefined;
  if (!Number.isInteger(safeQuantity) || safeQuantity <= 0) {
    validationError = 'Quantity must be a positive whole number.';
  } else if (safeQuantity > supplier.maxStock) {
    validationError = `Supplier sells at most ${supplier.maxStock} per purchase.`;
  } else if (totalCost > state.money) {
    validationError = `Not enough money: cost $${totalCost}, have $${state.money}.`;
  } else if (owned + safeQuantity > stockCap) {
    validationError = `Stock cap is ${stockCap} (you own ${owned}).`;
  }
  return {
    supplierId: supplier.id,
    supplierName: supplier.name,
    candyId: supplier.candyId,
    candyName,
    unitCost: supplier.unitCost,
    quantity: safeQuantity,
    owned,
    stockCap,
    supplierMaxStock: supplier.maxStock,
    totalCost,
    money: state.money,
    ...(validationError ? { validationError } : {}),
    valid: validationError === undefined,
  };
}
