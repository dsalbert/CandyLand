import type { ContentRegistry } from '@core/content/ContentRegistry';
import { ContentNotFoundError } from '@core/content/content-errors';
import type { SellCandyCommand } from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type {
  InventoryChangedEvent,
  LevelUpEvent,
  MoneyChangedEvent,
  NotificationRaisedEvent,
  SaleCompletedEvent,
  SaleRejectedEvent,
  XpGainedEvent,
} from '@core/events/GameEvent';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import {
  computeSalePreview,
  type SalePreview,
} from '@core/systems/economy-system';
import {
  getInventoryQuantity,
  removeInventoryItem,
} from '@core/systems/inventory-system';
import {
  incrementNpcInteractions,
  incrementNpcRelationship,
} from '@core/systems/npc-system';
import {
  applyHeatGainInPlace,
  makeHeatChangedEvent,
  makeMoneyChangedEvent,
} from '@core/systems/police-system';
import { rollChance } from '@core/rng/seeded-rng';
import { applyXpGain } from '@core/systems/progression-system';
import {
  advanceStateClock,
  getActionTimeCostMinutes,
} from '@core/systems/time-system';

function validateSaleQuantity(quantity: unknown): string | undefined {
  if (typeof quantity !== 'number' || !Number.isFinite(quantity)) {
    return 'Sale quantity must be a finite number.';
  }
  if (!Number.isInteger(quantity)) {
    return 'Sale quantity must be an integer.';
  }
  if (quantity <= 0) {
    return 'Sale quantity must be positive.';
  }
  return undefined;
}

export function sellCandyHandler(
  state: GameState,
  command: SellCandyCommand,
  content: ContentRegistry,
): CommandResult {
  if (state.status !== 'playing') {
    return commandError(state, 'INVALID_STATUS', 'Sales are only available while playing.');
  }
  const quantityError = validateSaleQuantity(command.quantity);
  if (quantityError) {
    return commandError(state, 'INVALID_QUANTITY', quantityError);
  }

  let preview: SalePreview;
  try {
    // Resolve content before checking stock so unknown IDs always fail clearly.
    content.getCandy(command.candyId);
    content.getChannel(command.channelId);
    content.getNpc(command.npcId);
    content.getDistrict(state.player.districtId);
    preview = computeSalePreview(state, command, content);
  } catch (error) {
    if (error instanceof ContentNotFoundError) {
      return commandError(state, 'UNKNOWN_CONTENT', error.message);
    }
    return commandError(
      state,
      'INVALID_SALE',
      error instanceof Error ? error.message : String(error),
    );
  }

  const ownedQuantity = getInventoryQuantity(state.inventory, command.candyId);
  if (ownedQuantity <= 0) {
    return commandError(
      state,
      'OUT_OF_STOCK',
      `Out of stock: no '${command.candyId}' available to sell.`,
    );
  }
  if (command.quantity > ownedQuantity) {
    return commandError(
      state,
      'INSUFFICIENT_STOCK',
      `Cannot sell ${command.quantity} of '${command.candyId}'; only ${ownedQuantity} owned.`,
    );
  }

  const balance = content.balance;
  const next = cloneGameState(state);
  const success = rollChance(next.rng, preview.successChance);
  const npcRuntime = next.npcs[command.npcId];
  if (!npcRuntime) {
    return commandError(state, 'INVALID_STATE', `Missing runtime state for NPC '${command.npcId}'.`);
  }
  next.npcs[command.npcId] = incrementNpcInteractions(npcRuntime);

  const riskAdded = success ? preview.successRiskAdded : preview.rejectedRiskAdded;
  let successEvent: SaleCompletedEvent | undefined;
  let rejectedEvent: SaleRejectedEvent | undefined;
  let inventoryEvent: InventoryChangedEvent | undefined;
  let moneyEvent: MoneyChangedEvent | undefined;
  const events: CommandResult['events'] = [];

  if (success) {
    const previousMoney = next.money;
    const nextInventory = removeInventoryItem(
      next.inventory,
      command.candyId,
      command.quantity,
    );
    next.inventory = nextInventory;
    next.money += preview.totalProceeds;
    next.npcs[command.npcId] = incrementNpcRelationship(next.npcs[command.npcId]!);
    next.stats.salesCompleted += 1;
    next.stats.totalEarned += preview.totalProceeds;
    const channelRuntime = next.channels[command.channelId];
    if (channelRuntime) {
      channelRuntime.salesCompleted += 1;
    }
    next.flags.firstSaleCompleted = true;
    const previousLevel = next.player.level;
    const xpOutcome = applyXpGain(
      next.player,
      balance.xpPerSuccessfulSale,
      balance.xpPerLevel,
    );
    next.player.level = xpOutcome.level;
    next.player.xp = xpOutcome.xp;
    next.player.skillPoints = xpOutcome.skillPoints;
    const progressionEvents: CommandResult['events'] = [];
    if (balance.xpPerSuccessfulSale > 0) {
      const xpEvent: XpGainedEvent = {
        type: 'XpGained',
        amount: balance.xpPerSuccessfulSale,
        xp: xpOutcome.xp,
        level: xpOutcome.level,
      };
      progressionEvents.push(xpEvent);
    }
    for (let gained = 1; gained <= xpOutcome.levelsGained; gained += 1) {
      const levelUpEvent: LevelUpEvent = {
        type: 'LevelUp',
        level: previousLevel + gained,
        skillPoints: xpOutcome.skillPoints - (xpOutcome.levelsGained - gained),
      };
      progressionEvents.push(levelUpEvent);
    }
    const heatResult = applyHeatGainInPlace(next, riskAdded, content);
    const clockEvent = advanceStateClock(
      next,
      getActionTimeCostMinutes('SELL_CANDY', balance),
    );
    successEvent = {
      type: 'SaleCompleted',
      candyId: command.candyId,
      channelId: command.channelId,
      npcId: command.npcId,
      quantity: command.quantity,
      unitPrice: preview.unitPrice,
      totalProceeds: preview.totalProceeds,
      riskAdded,
      heat: next.heat,
    };
    inventoryEvent = {
      type: 'InventoryChanged',
      itemId: command.candyId,
      quantity: getInventoryQuantity(next.inventory, command.candyId),
      delta: -command.quantity,
    };
    moneyEvent = makeMoneyChangedEvent(previousMoney, next.money);
    events.push(
      successEvent,
      inventoryEvent,
      moneyEvent,
      makeHeatChangedEvent(heatResult.previousHeat, heatResult.heat),
      ...progressionEvents,
      clockEvent,
    );
    if (heatResult.encounterEvent) events.push(heatResult.encounterEvent);
  } else {
    next.stats.salesRejected += 1;
    const heatResult = applyHeatGainInPlace(next, riskAdded, content);
    const clockEvent = advanceStateClock(
      next,
      getActionTimeCostMinutes('SELL_CANDY', balance),
    );
    rejectedEvent = {
      type: 'SaleRejected',
      candyId: command.candyId,
      channelId: command.channelId,
      npcId: command.npcId,
      quantity: command.quantity,
      riskAdded,
      heat: next.heat,
      message: 'The sale was rejected.',
    };
    const notification: NotificationRaisedEvent = {
      type: 'NotificationRaised',
      message: 'The customer turned down your candy.',
      code: 'SALE_REJECTED',
    };
    events.push(
      rejectedEvent,
      notification,
      makeHeatChangedEvent(heatResult.previousHeat, heatResult.heat),
      clockEvent,
    );
    if (heatResult.encounterEvent) events.push(heatResult.encounterEvent);
  }

  return { state: next, events };
}
