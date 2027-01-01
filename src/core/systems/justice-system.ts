import type { ContentRegistry } from '@core/content/ContentRegistry';
import type {
  BribePoliceCommand,
  PayBailCommand,
  ServeJailTimeCommand,
} from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type {
  BailPaidEvent,
  GameEvent,
  HeatDecayedEvent,
  InventoryChangedEvent,
  JailBookedEvent,
  JailTimeServedEvent,
  PlayerArrestedEvent,
  ProactiveBribeAcceptedEvent,
  ProactiveBribeRejectedEvent,
} from '@core/events/GameEvent';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import type { GameClock } from '@core/types/common';
import { MINUTES_PER_DAY } from '@core/types/common';
import { rollChance } from '@core/rng/seeded-rng';
import { clampHeat } from '@core/systems/risk-system';
import {
  applyHeatGainInPlace,
  makeHeatChangedEvent,
  makeMoneyChangedEvent,
} from '@core/systems/police-system';
import {
  advanceStateClock,
  getActionTimeCostMinutes,
} from '@core/systems/time-system';

export interface EnterJailOptions {
  encounterId?: string;
  message: string;
}

/**
 * Deterministically books the supplied draft state into jail: clears any
 * encounter, stores sentence/bail terms, confiscates floor percentages of
 * money and each candy stack in content item order, clamps heat, and returns
 * booking events in deterministic order. Consumes no RNG and adds no time.
 */
export function enterJail(
  state: GameState,
  content: ContentRegistry,
  options: EnterJailOptions,
): GameEvent[] {
  const jailBalance = content.balance.jail;

  delete state.police.encounterId;
  state.status = 'jailed';
  const releaseDay = state.clock.day + jailBalance.sentenceDays;
  const bailAmount = jailBalance.bailCost;
  state.jail = { releaseDay, bailAmount, trialUsed: false };

  const previousMoney = state.money;
  const moneyConfiscated = Math.floor(
    (state.money * jailBalance.confiscateMoneyPercent) / 100,
  );
  state.money = Math.max(0, state.money - moneyConfiscated);

  const candyEvents: InventoryChangedEvent[] = [];
  let candyConfiscated = 0;
  for (const item of content.listItems()) {
    if (item.kind !== 'candy') continue;
    const quantity = state.inventory[item.id] ?? 0;
    if (!Number.isInteger(quantity) || quantity <= 0) continue;
    const confiscatedForItem = Math.floor(
      (quantity * jailBalance.confiscateCandyPercent) / 100,
    );
    if (confiscatedForItem <= 0) continue;
    const remaining = quantity - confiscatedForItem;
    if (remaining === 0) {
      delete state.inventory[item.id];
    } else {
      state.inventory[item.id] = remaining;
    }
    candyConfiscated += confiscatedForItem;
    candyEvents.push({
      type: 'InventoryChanged',
      itemId: item.id,
      quantity: remaining,
      delta: -confiscatedForItem,
    });
  }

  const previousHeat = state.heat;
  state.heat = Math.min(state.heat, jailBalance.heatAfterBooking);

  const arrested: PlayerArrestedEvent = {
    type: 'PlayerArrested',
    ...(options.encounterId ? { encounterId: options.encounterId } : {}),
    message: options.message,
  };
  const booked: JailBookedEvent = {
    type: 'JailBooked',
    bailAmount,
    releaseDay,
    moneyConfiscated,
    candyConfiscated,
    heat: state.heat,
    message: options.message,
  };
  const events: GameEvent[] = [arrested, booked];
  if (moneyConfiscated > 0) {
    events.push(makeMoneyChangedEvent(previousMoney, state.money));
  }
  events.push(...candyEvents);
  if (state.heat !== previousHeat) {
    events.push(makeHeatChangedEvent(previousHeat, state.heat));
  }
  return events;
}

export function bribePoliceHandler(
  state: GameState,
  _command: BribePoliceCommand,
  content: ContentRegistry,
): CommandResult {
  void _command;
  if (state.status !== 'playing') {
    return commandError(
      state,
      'INVALID_STATUS',
      'BRIBE_POLICE is only available while playing.',
    );
  }
  const balance = content.balance;
  const proactive = balance.proactiveBribe;
  if (state.heat < proactive.minHeat) {
    return commandError(
      state,
      'HEAT_TOO_LOW',
      `Cannot offer a proactive bribe below heat ${proactive.minHeat}.`,
    );
  }
  if (state.money < proactive.cost) {
    return commandError(
      state,
      'INSUFFICIENT_FUNDS',
      `Cannot afford the ${proactive.cost} dollar bribe.`,
    );
  }

  const next = cloneGameState(state);
  const success = rollChance(next.rng, proactive.successChance);
  next.stats.bribesAttempted += 1;

  if (success) {
    const previousMoney = next.money;
    const previousHeat = next.heat;
    next.money -= proactive.cost;
    next.heat = clampHeat(next.heat - proactive.heatReduction);
    const accepted: ProactiveBribeAcceptedEvent = {
      type: 'ProactiveBribeAccepted',
      cost: proactive.cost,
      heatReduction: proactive.heatReduction,
      heat: next.heat,
      money: next.money,
    };
    const events: GameEvent[] = [
      accepted,
      makeMoneyChangedEvent(previousMoney, next.money),
      makeHeatChangedEvent(previousHeat, next.heat),
      advanceStateClock(
        next,
        getActionTimeCostMinutes('BRIBE_POLICE', balance),
      ),
    ];
    return { state: next, events };
  }

  const heatResult = applyHeatGainInPlace(
    next,
    proactive.failureHeatIncrease,
    content,
  );
  const clockEvent = advanceStateClock(
    next,
    getActionTimeCostMinutes('BRIBE_POLICE', balance),
  );
  const rejected: ProactiveBribeRejectedEvent = {
    type: 'ProactiveBribeRejected',
    message: 'The officer rejected your bribe.',
    heatIncrease: proactive.failureHeatIncrease,
    heat: next.heat,
  };
  const events: GameEvent[] = [
    rejected,
    makeHeatChangedEvent(heatResult.previousHeat, next.heat),
    clockEvent,
  ];
  if (heatResult.encounterEvent) {
    events.push(heatResult.encounterEvent);
  }
  return { state: next, events };
}

/** Alias kept for callers that prefer the explicit action name. */
export const proactiveBribeHandler = bribePoliceHandler;

export function payBailHandler(
  state: GameState,
  _command: PayBailCommand,
  content: ContentRegistry,
): CommandResult {
  void _command;
  if (state.status !== 'jailed') {
    return commandError(state, 'INVALID_STATUS', 'PAY_BAIL is only available while jailed.');
  }
  const jail = state.jail;
  if (!jail) {
    return commandError(state, 'INVALID_STATE', 'Jailed state is missing jail terms.');
  }
  if (state.money < jail.bailAmount) {
    return commandError(
      state,
      'INSUFFICIENT_FUNDS',
      `Cannot afford the ${jail.bailAmount} dollar bail.`,
    );
  }

  const next = cloneGameState(state);
  const amount = jail.bailAmount;
  const previousMoney = next.money;
  next.money -= amount;
  delete next.jail;
  next.status = 'playing';
  const clockEvent = advanceStateClock(
    next,
    getActionTimeCostMinutes('PAY_BAIL', content.balance),
  );
  const paid: BailPaidEvent = {
    type: 'BailPaid',
    amount,
    money: next.money,
  };
  return {
    state: next,
    events: [paid, makeMoneyChangedEvent(previousMoney, next.money), clockEvent],
  };
}

export function serveJailTimeHandler(
  state: GameState,
  _command: ServeJailTimeCommand,
  _content: ContentRegistry,
): CommandResult {
  void _command;
  void _content;
  if (state.status !== 'jailed') {
    return commandError(
      state,
      'INVALID_STATUS',
      'SERVE_JAIL_TIME is only available while jailed.',
    );
  }
  const jail = state.jail;
  if (!jail) {
    return commandError(state, 'INVALID_STATE', 'Jailed state is missing jail terms.');
  }

  const next = cloneGameState(state);
  const releaseDay = jail.releaseDay;
  const daysRemaining = Math.max(0, releaseDay - next.clock.day);
  delete next.jail;
  next.status = 'playing';
  const clockEvent = advanceStateClock(next, daysRemaining * MINUTES_PER_DAY);
  const served: JailTimeServedEvent = {
    type: 'JailTimeServed',
    daysServed: daysRemaining,
    releaseDay,
  };
  return { state: next, events: [served, clockEvent] };
}

export function absoluteClockMinutes(clock: GameClock): number {
  return (clock.day - 1) * MINUTES_PER_DAY + clock.minutes;
}

/**
 * Applies deterministic passive heat decay derived from absolute action clock
 * minutes. Mutates the supplied post-command draft state and returns
 * `HeatDecayed` then `HeatChanged` when heat decreases. Consumes no RNG.
 */
export function applyPassiveHeatDecay(
  state: GameState,
  previousClock: GameClock,
  content: ContentRegistry,
): GameEvent[] {
  const minutesPerPoint = content.balance.heatDecayMinutesPerPoint;
  if (!Number.isInteger(minutesPerPoint) || minutesPerPoint < 1) {
    return [];
  }
  const previousAbsolute = absoluteClockMinutes(previousClock);
  const nextAbsolute = absoluteClockMinutes(state.clock);
  if (nextAbsolute <= previousAbsolute) {
    return [];
  }
  const decayPoints =
    Math.floor(nextAbsolute / minutesPerPoint) -
    Math.floor(previousAbsolute / minutesPerPoint);
  const heatReduced = Math.min(state.heat, Math.max(0, decayPoints));
  if (heatReduced <= 0) {
    return [];
  }
  const previousHeat = state.heat;
  state.heat = previousHeat - heatReduced;
  const decayed: HeatDecayedEvent = {
    type: 'HeatDecayed',
    amount: heatReduced,
    heat: state.heat,
  };
  return [decayed, makeHeatChangedEvent(previousHeat, state.heat)];
}
