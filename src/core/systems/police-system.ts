import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { AcceptArrestCommand, OfferBribeCommand } from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type {
  BribeAcceptedEvent,
  BribeRejectedEvent,
  HeatChangedEvent,
  MoneyChangedEvent,
  PlayerArrestedEvent,
  PoliceEncounterStartedEvent,
} from '@core/events/GameEvent';
import type { GameState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import { rollChance } from '@core/rng/seeded-rng';
import { clampHeat, getHeatLabel } from '@core/systems/risk-system';
import { advanceStateClock, getActionTimeCostMinutes } from '@core/systems/time-system';

export interface HeatGainResult {
  previousHeat: number;
  heat: number;
  heatDelta: number;
  encounterEvent?: PoliceEncounterStartedEvent;
}

export function createEncounterId(nextEncounterSeq: number): string {
  return `encounter-${nextEncounterSeq}`;
}

/**
 * Triggers a police encounter when heat is at or above the threshold while
 * playing. Mutates the supplied draft state.
 */
export function maybeTriggerPoliceEncounter(
  state: GameState,
  content: ContentRegistry,
): PoliceEncounterStartedEvent | null {
  if (state.status !== 'playing') return null;
  if (state.heat < content.balance.heatThreshold) return null;
  const encounterId = createEncounterId(state.police.nextEncounterSeq);
  state.police.encounterId = encounterId;
  state.police.nextEncounterSeq += 1;
  state.status = 'policeEncounter';
  return {
    type: 'PoliceEncounterStarted',
    encounterId,
    heat: state.heat,
  };
}

/**
 * Shared risk-source hook: adds heat, clamps it, and triggers a police
 * encounter if the threshold is reached. Mutates the supplied draft state.
 */
export function applyHeatGainInPlace(
  state: GameState,
  amount: number,
  content: ContentRegistry,
): HeatGainResult {
  const previousHeat = state.heat;
  const heat = clampHeat(previousHeat + amount);
  state.heat = heat;
  const encounterEvent =
    heat > previousHeat ? maybeTriggerPoliceEncounter(state, content) ?? undefined : undefined;
  return {
    previousHeat,
    heat,
    heatDelta: heat - previousHeat,
    ...(encounterEvent ? { encounterEvent } : {}),
  };
}

export function makeHeatChangedEvent(
  previousHeat: number,
  heat: number,
): HeatChangedEvent {
  return {
    type: 'HeatChanged',
    heat,
    delta: heat - previousHeat,
    label: getHeatLabel(heat),
  };
}

export function makeMoneyChangedEvent(
  previousMoney: number,
  money: number,
): MoneyChangedEvent {
  return {
    type: 'MoneyChanged',
    money,
    delta: money - previousMoney,
  };
}

export function offerBribeHandler(
  state: GameState,
  _command: OfferBribeCommand,
  content: ContentRegistry,
): CommandResult {
  void _command;
  if (state.status !== 'policeEncounter') {
    return commandError(state, 'INVALID_STATUS', 'OFFER_BRIBE is only valid during a police encounter.');
  }
  const balance = content.balance;
  if (state.money < balance.bribe.cost) {
    return commandError(
      state,
      'INSUFFICIENT_FUNDS',
      `Cannot afford the ${balance.bribe.cost} dollar bribe.`,
    );
  }
  const encounterId = state.police.encounterId;
  if (!encounterId) {
    return commandError(state, 'INVALID_STATE', 'Police encounter is missing an encounter id.');
  }

  const next = cloneGameState(state);
  const success = rollChance(next.rng, balance.bribe.successChance);
  next.stats.bribesAttempted += 1;
  const events: CommandResult['events'] = [];

  if (success) {
    const previousMoney = next.money;
    next.money -= balance.bribe.cost;
    const previousHeat = next.heat;
    next.heat = clampHeat(next.heat - balance.bribe.heatReduction);
    const heatDelta = next.heat - previousHeat;
    delete next.police.encounterId;
    next.status = 'playing';
    const accepted: BribeAcceptedEvent = {
      type: 'BribeAccepted',
      cost: balance.bribe.cost,
      heatReduction: balance.bribe.heatReduction,
      heat: next.heat,
      money: next.money,
    };
    events.push(
      accepted,
      makeMoneyChangedEvent(previousMoney, next.money),
      { type: 'HeatChanged', heat: next.heat, delta: heatDelta, label: getHeatLabel(next.heat) },
    );
    events.push(
      advanceStateClock(
        next,
        getActionTimeCostMinutes('OFFER_BRIBE', balance),
      ),
    );
  } else {
    delete next.police.encounterId;
    next.status = 'arrested';
    const rejected: BribeRejectedEvent = {
      type: 'BribeRejected',
      message: 'The officer rejected the bribe.',
    };
    const arrested: PlayerArrestedEvent = {
      type: 'PlayerArrested',
      encounterId,
      message: 'You were arrested.',
    };
    events.push(rejected, arrested);
    events.push(
      advanceStateClock(
        next,
        getActionTimeCostMinutes('OFFER_BRIBE', balance),
      ),
    );
  }
  return { state: next, events };
}

export function acceptArrestHandler(
  state: GameState,
  _command: AcceptArrestCommand,
  _content: ContentRegistry,
): CommandResult {
  void _command;
  void _content;
  if (state.status !== 'policeEncounter') {
    return commandError(state, 'INVALID_STATUS', 'ACCEPT_ARREST is only valid during a police encounter.');
  }
  const encounterId = state.police.encounterId;
  const next = cloneGameState(state);
  delete next.police.encounterId;
  next.status = 'arrested';
  const event: PlayerArrestedEvent = {
    type: 'PlayerArrested',
    ...(encounterId ? { encounterId } : {}),
    message: 'You accepted arrest.',
  };
  return { state: next, events: [event] };
}
