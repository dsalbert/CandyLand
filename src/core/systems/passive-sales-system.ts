import type { ContentRegistry } from '@core/content/ContentRegistry';
import { ContentNotFoundError } from '@core/content/content-errors';
import type { RunPassiveSaleCommand } from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type {
  HeatChangedEvent,
  InventoryChangedEvent,
  LevelUpEvent,
  MoneyChangedEvent,
  NotificationRaisedEvent,
  PassiveSaleCompletedEvent,
  PassiveSaleRejectedEvent,
  XpGainedEvent,
} from '@core/events/GameEvent';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import {
  computePassiveSalePreview,
  type PassiveSalePreview,
} from '@core/systems/economy-system';
import {
  getInventoryQuantity,
  removeInventoryItem,
} from '@core/systems/inventory-system';
import {
  applyHeatGainInPlace,
  makeMoneyChangedEvent,
} from '@core/systems/police-system';
import { applyXpGain } from '@core/systems/progression-system';
import { getHeatLabel } from '@core/systems/risk-system';
import { rollChance } from '@core/rng/seeded-rng';
import {
  advanceStateClock,
  getActionTimeCostMinutes,
} from '@core/systems/time-system';
import type { ChannelId } from '@core/types/ids';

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

export function runPassiveSaleHandler(
  state: GameState,
  command: RunPassiveSaleCommand,
  content: ContentRegistry,
): CommandResult {
  if (state.status !== 'playing') {
    return commandError(
      state,
      'INVALID_STATUS',
      'Passive orders are only available while playing.',
    );
  }
  const quantityError = validateSaleQuantity(command.quantity);
  if (quantityError) {
    return commandError(state, 'INVALID_QUANTITY', quantityError);
  }

  let preview: PassiveSalePreview;
  try {
    // Resolve content before checking stock so unknown IDs fail clearly.
    content.getCandy(command.candyId);
    const channel = content.getChannel(command.channelId);
    content.getDistrict(state.player.districtId);
    if (channel.mode !== 'passive') {
      return commandError(
        state,
        'CHANNEL_NOT_PASSIVE',
        `Channel '${channel.name}' is not a passive channel.`,
      );
    }
    const channelRuntime = state.channels[channel.id];
    if (!channelRuntime) {
      return commandError(
        state,
        'INVALID_STATE',
        `Missing runtime state for channel '${channel.id}'.`,
      );
    }
    if (!channelRuntime.unlocked) {
      return commandError(
        state,
        'CHANNEL_LOCKED',
        `Channel '${channel.name}' is locked.`,
      );
    }
    preview = computePassiveSalePreview(state, command, content);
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
  const channelRuntime = next.channels[command.channelId as ChannelId];
  if (!channelRuntime) {
    return commandError(
      state,
      'INVALID_STATE',
      `Missing runtime state for channel '${command.channelId}'.`,
    );
  }

  const riskAdded = success
    ? preview.successRiskAdded
    : preview.rejectedRiskAdded;
  const events: CommandResult['events'] = [];

  if (success) {
    const previousMoney = next.money;
    next.inventory = removeInventoryItem(
      next.inventory,
      command.candyId,
      command.quantity,
    );
    next.money += preview.totalProceeds;
    next.stats.salesCompleted += 1;
    next.stats.totalEarned += preview.totalProceeds;
    channelRuntime.salesCompleted += 1;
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
      getActionTimeCostMinutes('RUN_PASSIVE_SALE', balance),
    );
    const completed: PassiveSaleCompletedEvent = {
      type: 'PassiveSaleCompleted',
      channelId: command.channelId,
      candyId: command.candyId,
      quantity: command.quantity,
      unitPrice: preview.unitPrice,
      totalProceeds: preview.totalProceeds,
      riskAdded,
      heat: next.heat,
    };
    const inventoryEvent: InventoryChangedEvent = {
      type: 'InventoryChanged',
      itemId: command.candyId,
      quantity: getInventoryQuantity(next.inventory, command.candyId),
      delta: -command.quantity,
    };
    const moneyEvent: MoneyChangedEvent = makeMoneyChangedEvent(
      previousMoney,
      next.money,
    );
    const heatEvent: HeatChangedEvent = {
      type: 'HeatChanged',
      heat: next.heat,
      delta: next.heat - heatResult.previousHeat,
      label: getHeatLabel(next.heat),
    };
    events.push(
      completed,
      inventoryEvent,
      moneyEvent,
      heatEvent,
      ...progressionEvents,
      clockEvent,
    );
    if (heatResult.encounterEvent) events.push(heatResult.encounterEvent);
  } else {
    next.stats.salesRejected += 1;
    const heatResult = applyHeatGainInPlace(next, riskAdded, content);
    const clockEvent = advanceStateClock(
      next,
      getActionTimeCostMinutes('RUN_PASSIVE_SALE', balance),
    );
    const rejected: PassiveSaleRejectedEvent = {
      type: 'PassiveSaleRejected',
      channelId: command.channelId,
      candyId: command.candyId,
      quantity: command.quantity,
      riskAdded,
      heat: next.heat,
      message: 'The channel order was rejected.',
    };
    const notification: NotificationRaisedEvent = {
      type: 'NotificationRaised',
      message: 'The order was turned down.',
      code: 'PASSIVE_SALE_REJECTED',
    };
    events.push(
      rejected,
      notification,
      {
        type: 'HeatChanged',
        heat: next.heat,
        delta: heatResult.heatDelta,
        label: getHeatLabel(next.heat),
      },
      clockEvent,
    );
    if (heatResult.encounterEvent) events.push(heatResult.encounterEvent);
  }

  return { state: next, events };
}
