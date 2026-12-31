import type { ContentRegistry } from '@core/content/ContentRegistry';
import { ContentNotFoundError } from '@core/content/content-errors';
import type { BuyCandyStockCommand } from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type {
  InventoryChangedEvent,
  MoneyChangedEvent,
  StockPurchasedEvent,
} from '@core/events/GameEvent';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import {
  addInventoryItem,
  getInventoryQuantity,
} from '@core/systems/inventory-system';
import { getInventoryCapacity } from '@core/systems/channel-system';
import { makeMoneyChangedEvent } from '@core/systems/police-system';
import {
  advanceStateClock,
  getActionTimeCostMinutes,
} from '@core/systems/time-system';

function validatePurchaseQuantity(quantity: unknown): string | undefined {
  if (typeof quantity !== 'number' || !Number.isFinite(quantity)) {
    return 'Purchase quantity must be a finite number.';
  }
  if (!Number.isInteger(quantity)) {
    return 'Purchase quantity must be an integer.';
  }
  if (quantity <= 0) {
    return 'Purchase quantity must be positive.';
  }
  return undefined;
}

export function buyCandyStockHandler(
  state: GameState,
  command: BuyCandyStockCommand,
  content: ContentRegistry,
): CommandResult {
  if (state.status !== 'playing') {
    return commandError(state, 'INVALID_STATUS', 'Restocking is only available while playing.');
  }
  const quantityError = validatePurchaseQuantity(command.quantity);
  if (quantityError) {
    return commandError(state, 'INVALID_QUANTITY', quantityError);
  }

  let supplier;
  try {
    supplier = content.getSupplier(command.supplierId);
    content.getCandy(supplier.candyId);
  } catch (error) {
    if (error instanceof ContentNotFoundError) {
      return commandError(state, 'UNKNOWN_CONTENT', error.message);
    }
    return commandError(
      state,
      'INVALID_RESTOCK',
      error instanceof Error ? error.message : String(error),
    );
  }

  const balance = content.balance;
  if (command.quantity > supplier.maxStock) {
    return commandError(
      state,
      'EXCEEDS_SUPPLIER_STOCK',
      `Supplier '${supplier.id}' sells at most ${supplier.maxStock} per purchase.`,
    );
  }
  const totalCost = supplier.unitCost * command.quantity;
  if (totalCost > state.money) {
    return commandError(
      state,
      'INSUFFICIENT_FUNDS',
      `Purchase costs ${totalCost}, but only ${state.money} money is available.`,
    );
  }
  const owned = getInventoryQuantity(state.inventory, supplier.candyId);
  const capacity = getInventoryCapacity(state, content);
  if (owned + command.quantity > capacity) {
    return commandError(
      state,
      'EXCEEDS_STOCK_CAP',
      `Cannot hold more than ${capacity} of '${supplier.candyId}'.`,
    );
  }

  const next = cloneGameState(state);
  const previousMoney = next.money;
  next.money -= totalCost;
  next.inventory = addInventoryItem(
    next.inventory,
    supplier.candyId,
    command.quantity,
  );
  next.flags.metSupplier = true;
  const clockEvent = advanceStateClock(
    next,
    getActionTimeCostMinutes('BUY_CANDY_STOCK', balance),
  );
  const stockEvent: StockPurchasedEvent = {
    type: 'StockPurchased',
    supplierId: supplier.id,
    candyId: supplier.candyId,
    quantity: command.quantity,
    unitCost: supplier.unitCost,
    totalCost,
  };
  const inventoryEvent: InventoryChangedEvent = {
    type: 'InventoryChanged',
    itemId: supplier.candyId,
    quantity: getInventoryQuantity(next.inventory, supplier.candyId),
    delta: command.quantity,
  };
  const moneyEvent: MoneyChangedEvent = makeMoneyChangedEvent(
    previousMoney,
    next.money,
  );
  return {
    state: next,
    events: [stockEvent, inventoryEvent, moneyEvent, clockEvent],
  };
}
