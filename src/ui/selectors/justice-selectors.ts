import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import { clampHeat, getHeatLabel, type HeatLabel } from '@core/systems/risk-system';
import { selectRunSummary, type RunSummaryView } from './risk-selectors';

export interface ProactiveBribeView {
  heat: number;
  heatLabel: HeatLabel;
  money: number;
  cost: number;
  successPercent: number;
  heatReduction: number;
  failureHeatIncrease: number;
  minHeat: number;
  timeCostMinutes: number;
  bribeAffordable: boolean;
  heatEligible: boolean;
  canBribe: boolean;
  unavailableReason?: string;
}

/**
 * Pure proactive-bribe availability and terms for the pause-menu Bribe screen.
 * Mirrors the core BRIBE_POLICE gates: playing status, minimum heat, and cost.
 */
export function selectProactiveBribeView(
  state: Pick<GameState, 'status' | 'money' | 'heat'>,
  content: ContentRegistry,
): ProactiveBribeView {
  const heat = clampHeat(state.heat);
  const heatLabel = getHeatLabel(heat);
  const balance = content.balance;
  const config = balance.proactiveBribe;
  const bribeAffordable = state.money >= config.cost;
  const heatEligible = heat >= config.minHeat;
  let unavailableReason: string | undefined;
  if (state.status !== 'playing') {
    unavailableReason = 'Proactive bribery is only available while playing.';
  } else if (!heatEligible) {
    unavailableReason = `Heat must be at least ${config.minHeat} to offer a bribe.`;
  } else if (!bribeAffordable) {
    unavailableReason = `Not enough money: bribe costs $${config.cost}, have $${state.money}.`;
  }
  const canBribe = unavailableReason === undefined;
  return {
    heat,
    heatLabel,
    money: state.money,
    cost: config.cost,
    successPercent: Math.round(config.successChance * 100),
    heatReduction: config.heatReduction,
    failureHeatIncrease: config.failureHeatIncrease,
    minHeat: config.minHeat,
    timeCostMinutes: balance.bribeTimeCostMinutes,
    bribeAffordable,
    heatEligible,
    canBribe,
    ...(unavailableReason ? { unavailableReason } : {}),
  };
}

export interface JailView extends RunSummaryView {
  bailAmount: number;
  releaseDay: number;
  daysRemaining: number;
  bailAffordable: boolean;
  canPayBail: boolean;
  canServeTime: boolean;
  releaseDayText: string;
  releaseDayDescription: string;
  bailUnavailableReason?: string;
  hasValidJailState: boolean;
  validationError?: string;
}

function hasValidJailState(state: GameState): boolean {
  const jail = state.jail;
  return (
    jail !== undefined &&
    Number.isInteger(jail.releaseDay) &&
    jail.releaseDay >= 1 &&
    Number.isInteger(jail.bailAmount) &&
    jail.bailAmount >= 0
  );
}

/**
 * Pure jail-screen terms and run summary. If `state.jail` is missing or
 * malformed, falls back to balance defaults and disables both release actions
 * so the screen can render a readable validation error without crashing.
 */
export function selectJailView(
  state: GameState,
  content: ContentRegistry,
): JailView {
  const summary = selectRunSummary(state, content);
  const jailConfig = content.balance.jail;
  const validJailState = hasValidJailState(state);
  const jail = validJailState ? state.jail : undefined;
  const bailAmount = jail?.bailAmount ?? jailConfig.bailCost;
  const releaseDay =
    jail?.releaseDay ?? state.clock.day + jailConfig.sentenceDays;
  const daysRemaining = Math.max(0, releaseDay - state.clock.day);
  const bailAffordable = state.money >= bailAmount;
  const isJailed = state.status === 'jailed';
  const canPayBail = isJailed && validJailState && bailAffordable;
  const canServeTime = isJailed && validJailState;
  const validationError = validJailState
    ? undefined
    : state.jail === undefined
      ? 'Jail state is missing.'
      : 'Jail state is invalid.';

  let bailUnavailableReason: string | undefined;
  if (validationError) {
    bailUnavailableReason = validationError;
  } else if (!isJailed) {
    bailUnavailableReason = 'Jail actions are only available while jailed.';
  } else if (!bailAffordable) {
    bailUnavailableReason = `Not enough money: bail costs $${bailAmount}, have $${summary.money}.`;
  }

  const releaseDayText = `Day ${releaseDay}`;
  let releaseDayDescription: string;
  if (validationError) {
    releaseDayDescription = 'Jail terms are unavailable until the state is valid.';
  } else if (daysRemaining > 0) {
    const dayWord = daysRemaining === 1 ? 'day' : 'days';
    releaseDayDescription = `Release on Day ${releaseDay} (${daysRemaining} ${dayWord} to serve).`;
  } else {
    releaseDayDescription = `Release day (Day ${releaseDay}) reached; serve time to leave.`;
  }

  return {
    ...summary,
    bailAmount,
    releaseDay,
    daysRemaining,
    bailAffordable,
    canPayBail,
    canServeTime,
    releaseDayText,
    releaseDayDescription,
    ...(bailUnavailableReason ? { bailUnavailableReason } : {}),
    hasValidJailState: validJailState,
    ...(validationError ? { validationError } : {}),
  };
}
