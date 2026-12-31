import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { SalesChannelDefinition } from '@core/content/content-schemas';
import type { UnlockChannelCommand } from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type {
  ChannelLockedEvent,
  ChannelUnlockedEvent,
  GameEvent,
  InventoryChangedEvent,
  MoneyChangedEvent,
  UpkeepChargedEvent,
} from '@core/events/GameEvent';
import type { ChannelId, ItemId, SkillId } from '@core/types/ids';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import { ContentNotFoundError } from '@core/content/content-errors';
import {
  getInventoryQuantity,
  removeInventoryItem,
} from '@core/systems/inventory-system';

export function isChannelUnlocked(state: GameState, channelId: ChannelId): boolean {
  return state.channels[channelId]?.unlocked ?? false;
}

/** Unlocks a channel in runtime state without touching inventory stacks. */
export function unlockChannel(
  state: GameState,
  channelId: ChannelId,
  content?: ContentRegistry,
): GameState {
  if (content && !content.hasChannel(channelId)) {
    throw new ContentNotFoundError('channel', channelId);
  }
  if (!state.channels[channelId]) {
    throw new ContentNotFoundError('channel', channelId);
  }
  const next = cloneGameState(state);
  const existing = next.channels[channelId];
  if (!existing) {
    throw new ContentNotFoundError('channel', channelId);
  }
  next.channels[channelId] = {
    ...existing,
    unlocked: true,
  };
  return next;
}

function aggregateItemRequirements(
  channel: SalesChannelDefinition,
): Array<{ itemId: ItemId; quantity: number }> {
  const totals = new Map<ItemId, number>();
  for (const requirement of channel.unlockRequirements ?? []) {
    if (requirement.type !== 'item') continue;
    totals.set(
      requirement.itemId,
      (totals.get(requirement.itemId) ?? 0) + requirement.quantity,
    );
  }
  return [...totals.entries()].map(([itemId, quantity]) => ({
    itemId,
    quantity,
  }));
}

function totalMoneyRequirement(channel: SalesChannelDefinition): number {
  let total = 0;
  for (const requirement of channel.unlockRequirements ?? []) {
    if (requirement.type === 'money') total += requirement.amount;
  }
  return total;
}

function skillRequirements(
  channel: SalesChannelDefinition,
): Array<{ skillId: SkillId; rank: number }> {
  return (channel.unlockRequirements ?? [])
    .filter(
      (requirement): requirement is Extract<typeof requirement, { type: 'skill' }> =>
        requirement.type === 'skill',
    )
    .map((requirement) => ({
      skillId: requirement.skillId,
      rank: requirement.rank,
    }));
}

/**
 * Returns a readable reason when a channel's unlock requirements are unmet,
 * aggregating all money and item costs so the check is all-or-nothing.
 */
export function getChannelUnlockBlockedReason(
  state: Pick<GameState, 'money' | 'inventory' | 'player'>,
  channel: SalesChannelDefinition,
  content: ContentRegistry,
): string | undefined {
  const moneyNeeded = totalMoneyRequirement(channel);
  if (moneyNeeded > 0 && state.money < moneyNeeded) {
    return `Requires $${moneyNeeded} (have $${state.money}).`;
  }
  for (const requirement of aggregateItemRequirements(channel)) {
    const owned = getInventoryQuantity(state.inventory, requirement.itemId);
    if (owned < requirement.quantity) {
      const itemName = content.hasItem(requirement.itemId)
        ? content.getItem(requirement.itemId).name
        : requirement.itemId;
      return `Requires ${requirement.quantity} ${itemName} (have ${owned}).`;
    }
  }
  for (const requirement of skillRequirements(channel)) {
    const currentRank = state.player.skills[requirement.skillId] ?? 0;
    if (currentRank < requirement.rank) {
      const skillName = content.hasSkill(requirement.skillId)
        ? content.getSkill(requirement.skillId).name
        : requirement.skillId;
      return `Requires ${skillName} rank ${requirement.rank} (have ${currentRank}).`;
    }
  }
  return undefined;
}

export function unlockChannelHandler(
  state: GameState,
  command: UnlockChannelCommand,
  content: ContentRegistry,
): CommandResult {
  if (state.status !== 'playing') {
    return commandError(
      state,
      'INVALID_STATUS',
      'Channels can only be unlocked while playing.',
    );
  }
  const rawChannelId = (command as { channelId?: unknown }).channelId;
  if (typeof rawChannelId !== 'string' || !content.hasChannel(rawChannelId)) {
    return commandError(
      state,
      'UNKNOWN_CHANNEL',
      `Unknown channel '${String(rawChannelId ?? '')}'.`,
    );
  }
  const channel = content.getChannel(rawChannelId as ChannelId);
  const runtime = state.channels[channel.id];
  if (!runtime) {
    return commandError(
      state,
      'INVALID_STATE',
      `Missing runtime state for channel '${channel.id}'.`,
    );
  }
  if (runtime.unlocked) {
    return commandError(
      state,
      'CHANNEL_ALREADY_UNLOCKED',
      `Channel '${channel.name}' is already unlocked.`,
    );
  }
  const blockedReason = getChannelUnlockBlockedReason(state, channel, content);
  if (blockedReason) {
    return commandError(state, 'REQUIREMENTS_NOT_MET', blockedReason);
  }

  const next = cloneGameState(state);
  const previousMoney = next.money;
  const moneyCost = totalMoneyRequirement(channel);
  next.money -= moneyCost;

  const inventoryEvents: InventoryChangedEvent[] = [];
  for (const requirement of aggregateItemRequirements(channel)) {
    next.inventory = removeInventoryItem(
      next.inventory,
      requirement.itemId,
      requirement.quantity,
    );
    inventoryEvents.push({
      type: 'InventoryChanged',
      itemId: requirement.itemId,
      quantity: getInventoryQuantity(next.inventory, requirement.itemId),
      delta: -requirement.quantity,
    });
  }

  next.channels[channel.id] = {
    ...next.channels[channel.id]!,
    unlocked: true,
  };

  const unlocked: ChannelUnlockedEvent = {
    type: 'ChannelUnlocked',
    channelId: channel.id,
  };
  const events: GameEvent[] = [unlocked];
  if (moneyCost > 0) {
    const moneyEvent: MoneyChangedEvent = {
      type: 'MoneyChanged',
      money: next.money,
      delta: next.money - previousMoney,
    };
    events.push(moneyEvent);
  }
  events.push(...inventoryEvents);
  return { state: next, events };
}

/** Per-item inventory capacity using currently unlocked channel bonuses. */
export function getInventoryCapacity(
  state: Pick<GameState, 'channels'>,
  content: ContentRegistry,
): number {
  let bonus = 0;
  for (const channel of content.listChannels()) {
    if (state.channels[channel.id]?.unlocked) {
      bonus += channel.capacityBonus ?? 0;
    }
  }
  return content.balance.maxInventoryPerItem + bonus;
}

/**
 * Maximum capacity any valid state can have (all content channel bonuses), so
 * repossession never invalidates a saved inventory during load validation.
 */
export function getMaxPossibleInventoryCapacity(
  content: ContentRegistry,
): number {
  let bonus = 0;
  for (const channel of content.listChannels()) {
    bonus += channel.capacityBonus ?? 0;
  }
  return content.balance.maxInventoryPerItem + bonus;
}

/**
 * Charges daily upkeep for unlocked channels when the clock crosses days while
 * playing. Mutates the supplied draft state and returns deterministic events.
 */
export function applyDailyUpkeep(
  state: GameState,
  previousDay: number,
  content: ContentRegistry,
): GameEvent[] {
  const elapsedDays = state.clock.day - previousDay;
  if (!Number.isInteger(elapsedDays) || elapsedDays <= 0) return [];
  const events: GameEvent[] = [];
  let totalPaid = 0;
  for (let elapsed = 0; elapsed < elapsedDays; elapsed += 1) {
    for (const channel of content.listChannels()) {
      const runtime = state.channels[channel.id];
      if (!runtime?.unlocked) continue;
      const upkeep = channel.upkeepCostPerDay ?? 0;
      if (upkeep <= 0) continue;
      if (state.money >= upkeep) {
        state.money -= upkeep;
        totalPaid += upkeep;
        const paid: UpkeepChargedEvent = {
          type: 'UpkeepCharged',
          channelId: channel.id,
          amount: upkeep,
          money: state.money,
        };
        events.push(paid);
      } else {
        runtime.unlocked = false;
        const locked: ChannelLockedEvent = {
          type: 'ChannelLocked',
          channelId: channel.id,
          reason: 'Unpaid upkeep.',
        };
        events.push(locked);
      }
    }
  }
  if (totalPaid > 0) {
    const moneyEvent: MoneyChangedEvent = {
      type: 'MoneyChanged',
      money: state.money,
      delta: -totalPaid,
    };
    events.push(moneyEvent);
  }
  return events;
}
