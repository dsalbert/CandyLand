import type { ItemId } from '@core/types/ids';

export type Inventory = Partial<Record<ItemId, number>>;

function assertQuantity(quantity: number, allowZero: boolean): void {
  if (!Number.isFinite(quantity) || !Number.isInteger(quantity)) {
    throw new RangeError('Inventory quantity must be a finite integer.');
  }
  if (allowZero ? quantity < 0 : quantity <= 0) {
    throw new RangeError(
      allowZero
        ? 'Inventory quantity must be nonnegative.'
        : 'Inventory quantity must be positive.',
    );
  }
}

function cloneCleanInventory(inventory: Inventory): Inventory {
  const next: Inventory = {};
  for (const [itemId, quantity] of Object.entries(inventory)) {
    if (typeof quantity === 'number' && quantity > 0) {
      next[itemId as ItemId] = quantity;
    }
  }
  return next;
}

export function getInventoryQuantity(inventory: Inventory, itemId: ItemId): number {
  return inventory[itemId] ?? 0;
}

export function hasInventoryItem(inventory: Inventory, itemId: ItemId): boolean {
  return getInventoryQuantity(inventory, itemId) > 0;
}

export function addInventoryItem(
  inventory: Inventory,
  itemId: ItemId,
  quantity: number,
): Inventory {
  assertQuantity(quantity, true);
  const next = cloneCleanInventory(inventory);
  if (quantity === 0) return next;
  next[itemId] = (next[itemId] ?? 0) + quantity;
  return next;
}

export function canRemoveInventoryItem(
  inventory: Inventory,
  itemId: ItemId,
  quantity: number,
): boolean {
  if (!Number.isFinite(quantity) || !Number.isInteger(quantity) || quantity <= 0) {
    return false;
  }
  return getInventoryQuantity(inventory, itemId) >= quantity;
}

export function removeInventoryItem(
  inventory: Inventory,
  itemId: ItemId,
  quantity: number,
): Inventory {
  assertQuantity(quantity, true);
  const next = cloneCleanInventory(inventory);
  if (quantity === 0) return next;
  const current = next[itemId] ?? 0;
  if (current < quantity) {
    throw new RangeError(
      `Insufficient inventory for item '${itemId}': have ${current}, requested ${quantity}.`,
    );
  }
  const remaining = current - quantity;
  if (remaining === 0) {
    delete next[itemId];
  } else {
    next[itemId] = remaining;
  }
  return next;
}

export function listInventoryEntries(
  inventory: Inventory,
): Array<{ itemId: ItemId; quantity: number }> {
  const entries: Array<{ itemId: ItemId; quantity: number }> = [];
  for (const [itemId, quantity] of Object.entries(inventory)) {
    if (typeof quantity === 'number' && quantity > 0) {
      entries.push({ itemId: itemId as ItemId, quantity });
    }
  }
  return entries;
}
