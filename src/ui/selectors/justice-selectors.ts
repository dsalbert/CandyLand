import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState, TrialRuntimeState } from '@core/state/GameState';
import { computeArgumentSuccessChance } from '@core/systems/court-system';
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
  canRequestTrial: boolean;
  trialUsed: boolean;
  releaseDayText: string;
  releaseDayDescription: string;
  bailUnavailableReason?: string;
  trialUnavailableReason?: string;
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
    jail.bailAmount >= 0 &&
    typeof jail.trialUsed === 'boolean'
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
  const trialUsed = jail?.trialUsed === true;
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

  let trialUnavailableReason: string | undefined;
  if (!isJailed) {
    trialUnavailableReason = 'A trial is only available while jailed.';
  } else if (validationError) {
    trialUnavailableReason = validationError;
  } else if (trialUsed) {
    trialUnavailableReason = 'Trial already used for this booking.';
  }
  const canRequestTrial = trialUnavailableReason === undefined;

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
    canRequestTrial,
    trialUsed,
    releaseDayText,
    releaseDayDescription,
    ...(bailUnavailableReason ? { bailUnavailableReason } : {}),
    ...(trialUnavailableReason ? { trialUnavailableReason } : {}),
    hasValidJailState: validJailState,
    ...(validationError ? { validationError } : {}),
  };
}

export interface CourtApproachView {
  id: string;
  name: string;
  description: string;
  successChance: number;
  successPercent: number;
  persuasionPoints: number;
  used: boolean;
  available: boolean;
  unavailableReason?: string;
}

export interface CourtView {
  round: number;
  maxRounds: number;
  roundText: string;
  persuasion: number;
  persuasionToDismiss: number;
  persuasionToReduce: number;
  reputation: number;
  maxReputation: number;
  argumentTimeCostMinutes: number;
  releaseDay: number;
  bailAmount: number;
  approaches: CourtApproachView[];
  selectedApproachId?: string;
  canPresentArgument: boolean;
  actionUnavailableReason?: string;
  hasValidTrialState: boolean;
  validationError?: string;
}

function hasValidTrialState(
  state: GameState,
  content: ContentRegistry,
): state is GameState & { trial: TrialRuntimeState } {
  const trial = state.trial;
  if (
    state.status !== 'court' ||
    state.jail !== undefined ||
    trial === undefined ||
    !Number.isInteger(trial.round) ||
    trial.round < 1 ||
    trial.round > content.balance.court.rounds ||
    !Number.isInteger(trial.persuasion) ||
    trial.persuasion < 0 ||
    !Array.isArray(trial.usedApproachIds) ||
    !Number.isInteger(trial.releaseDay) ||
    trial.releaseDay < 1 ||
    !Number.isInteger(trial.bailAmount) ||
    trial.bailAmount < 0
  ) {
    return false;
  }
  if (trial.usedApproachIds.length !== trial.round - 1) return false;
  const seen = new Set<string>();
  for (const approachId of trial.usedApproachIds) {
    if (
      typeof approachId !== 'string' ||
      !content.hasTrialApproach(approachId) ||
      seen.has(approachId)
    ) {
      return false;
    }
    seen.add(approachId);
  }
  return true;
}

/**
 * Pure court-screen state and presentation data. Mirrors PRESENT_ARGUMENT
 * eligibility and effective success-chance math without mutating state.
 */
export function selectCourtView(
  state: GameState,
  content: ContentRegistry,
  selectedApproachId?: string,
): CourtView {
  const config = content.balance.court;
  const validTrial = hasValidTrialState(state, content);
  const isCourt = state.status === 'court';
  const trial = validTrial ? state.trial : undefined;
  const validationError = !validTrial
    ? state.trial === undefined
      ? 'Court state is missing.'
      : 'Court state is invalid.'
    : undefined;
  const round = trial?.round ?? 1;
  const persuasion = trial?.persuasion ?? 0;
  const releaseDay = trial?.releaseDay ?? state.clock.day + content.balance.jail.sentenceDays;
  const bailAmount = trial?.bailAmount ?? content.balance.jail.bailCost;
  const usedIds = new Set(trial?.usedApproachIds ?? []);
  const approaches: CourtApproachView[] = content.listTrialApproaches().map((approach) => {
    const successChance = computeArgumentSuccessChance(
      approach,
      state.reputation,
      content.balance.maxReputation,
    );
    const used = usedIds.has(approach.id);
    const available = isCourt && validTrial && !used;
    let unavailableReason: string | undefined;
    if (validationError) {
      unavailableReason = validationError;
    } else if (!isCourt) {
      unavailableReason = 'Arguments can only be presented while in court.';
    } else if (used) {
      unavailableReason = 'This argument has already been presented.';
    }
    return {
      id: approach.id,
      name: approach.name,
      description: approach.description,
      successChance,
      successPercent: Math.round(successChance * 100),
      persuasionPoints: approach.persuasionPoints,
      used,
      available,
      ...(unavailableReason ? { unavailableReason } : {}),
    };
  });

  const effectiveSelectedId =
    selectedApproachId ??
    approaches.find((approach) => approach.available)?.id;
  const selectedApproach =
    effectiveSelectedId !== undefined
      ? approaches.find((approach) => approach.id === effectiveSelectedId)
      : undefined;
  let actionUnavailableReason: string | undefined;
  if (validationError) {
    actionUnavailableReason = validationError;
  } else if (!isCourt) {
    actionUnavailableReason = 'Arguments can only be presented while in court.';
  } else if (effectiveSelectedId !== undefined) {
    if (!selectedApproach) {
      actionUnavailableReason = 'Select an available argument.';
    } else if (!selectedApproach.available) {
      actionUnavailableReason =
        selectedApproach.unavailableReason ?? 'This argument is unavailable.';
    }
  } else {
    actionUnavailableReason = 'No arguments remain.';
  }
  const canPresentArgument = actionUnavailableReason === undefined;

  return {
    round,
    maxRounds: config.rounds,
    roundText: `Round ${round} / ${config.rounds}`,
    persuasion,
    persuasionToDismiss: config.persuasionToDismiss,
    persuasionToReduce: config.persuasionToReduce,
    reputation: state.reputation,
    maxReputation: content.balance.maxReputation,
    argumentTimeCostMinutes: config.argumentTimeCostMinutes,
    releaseDay,
    bailAmount,
    approaches,
    ...(effectiveSelectedId !== undefined
      ? { selectedApproachId: effectiveSelectedId }
      : {}),
    canPresentArgument,
    ...(actionUnavailableReason ? { actionUnavailableReason } : {}),
    hasValidTrialState: validTrial,
    ...(validationError ? { validationError } : {}),
  };
}
