import type { ContentRegistry } from '@core/content/ContentRegistry';
import { ContentNotFoundError } from '@core/content/content-errors';
import type { DonateCharityCommand } from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type {
  CharityDonatedEvent,
  HeatChangedEvent,
  ReputationChangedEvent,
} from '@core/events/GameEvent';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import { clampReputation } from '@core/systems/reputation-system';
import { clampHeat, getHeatLabel } from '@core/systems/risk-system';
import { makeMoneyChangedEvent } from '@core/systems/police-system';
import {
  advanceStateClock,
  getActionTimeCostMinutes,
} from '@core/systems/time-system';

export function donateCharityHandler(
  state: GameState,
  command: DonateCharityCommand,
  content: ContentRegistry,
): CommandResult {
  if (state.status !== 'playing') {
    return commandError(state, 'INVALID_STATUS', 'Charity donations are only available while playing.');
  }

  let charity;
  try {
    charity = content.getCharity(command.charityId);
  } catch (error) {
    if (error instanceof ContentNotFoundError) {
      return commandError(state, 'UNKNOWN_CONTENT', error.message);
    }
    return commandError(
      state,
      'INVALID_DONATION',
      error instanceof Error ? error.message : String(error),
    );
  }

  const amount = command.amount;
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    return commandError(state, 'INVALID_AMOUNT', 'Donation amount must be a finite number.');
  }
  if (!Number.isInteger(amount)) {
    return commandError(state, 'INVALID_AMOUNT', 'Donation amount must be an integer.');
  }
  if (amount <= 0) {
    return commandError(state, 'INVALID_AMOUNT', 'Donation amount must be positive.');
  }
  const balance = content.balance;
  if (amount < balance.charity.minDonation) {
    return commandError(
      state,
      'BELOW_MIN_DONATION',
      `Donation must be at least ${balance.charity.minDonation}.`,
    );
  }
  if (amount > state.money) {
    return commandError(
      state,
      'INSUFFICIENT_FUNDS',
      `Cannot donate ${amount}; only ${state.money} money is available.`,
    );
  }

  const next = cloneGameState(state);
  const previousMoney = next.money;
  const previousHeat = next.heat;
  const previousReputation = next.reputation;
  const heatReduced = Math.min(
    state.heat,
    Math.floor(amount / balance.charity.moneyPerHeatPoint),
  );
  const reputationGained = Math.min(
    balance.maxReputation - state.reputation,
    Math.floor(amount / balance.charity.moneyPerReputationPoint),
  );
  next.money -= amount;
  next.heat = clampHeat(next.heat - heatReduced);
  next.reputation = clampReputation(
    next.reputation + Math.max(0, reputationGained),
    balance.maxReputation,
  );
  next.stats.totalDonated += amount;
  const clockEvent = advanceStateClock(
    next,
    getActionTimeCostMinutes('DONATE_CHARITY', balance),
  );

  const donated: CharityDonatedEvent = {
    type: 'CharityDonated',
    charityId: charity.id,
    amount,
    heatReduced,
    reputationGained: Math.max(0, reputationGained),
  };
  const reputationEvent: ReputationChangedEvent = {
    type: 'ReputationChanged',
    reputation: next.reputation,
    delta: next.reputation - previousReputation,
  };
  const heatEvent: HeatChangedEvent = {
    type: 'HeatChanged',
    heat: next.heat,
    delta: next.heat - previousHeat,
    label: getHeatLabel(next.heat),
  };
  return {
    state: next,
    events: [
      donated,
      makeMoneyChangedEvent(previousMoney, next.money),
      reputationEvent,
      heatEvent,
      clockEvent,
    ],
  };
}
