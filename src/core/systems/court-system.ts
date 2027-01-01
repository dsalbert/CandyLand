import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { TrialApproachDefinition } from '@core/content/content-schemas';
import type {
  PresentArgumentCommand,
  RequestTrialCommand,
} from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { commandError } from '@core/engine/CommandResult';
import type {
  GameEvent,
  TrialArgumentPresentedEvent,
  TrialRequestedEvent,
  TrialVerdict,
  TrialVerdictReachedEvent,
} from '@core/events/GameEvent';
import type { GameState, TrialRuntimeState } from '@core/state/GameState';
import { cloneGameState } from '@core/state/GameState';
import { rollChance } from '@core/rng/seeded-rng';
import { advanceStateClock } from '@core/systems/time-system';

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return value > 0 ? 1 : 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * Effective argument success chance: base chance plus reputation-scaled bonus.
 * Shared by core handlers and pure UI selectors so display matches resolution.
 */
export function computeArgumentSuccessChance(
  approach: Pick<TrialApproachDefinition, 'successChance' | 'reputationSuccessBonus'>,
  reputation: number,
  maxReputation: number,
): number {
  const normalizedReputation =
    maxReputation > 0 ? clamp01(reputation / maxReputation) : 0;
  return clamp01(
    approach.successChance + approach.reputationSuccessBonus * normalizedReputation,
  );
}

export function requestTrialHandler(
  state: GameState,
  _command: RequestTrialCommand,
  content: ContentRegistry,
): CommandResult {
  void _command;
  if (state.status !== 'jailed') {
    return commandError(
      state,
      'INVALID_STATUS',
      'REQUEST_TRIAL is only available while jailed.',
    );
  }
  const jail = state.jail;
  if (
    !jail ||
    !Number.isInteger(jail.releaseDay) ||
    jail.releaseDay < 1 ||
    !Number.isInteger(jail.bailAmount) ||
    jail.bailAmount < 0 ||
    typeof jail.trialUsed !== 'boolean'
  ) {
    return commandError(
      state,
      'INVALID_STATE',
      'Jailed state is missing valid jail terms.',
    );
  }
  if (jail.trialUsed) {
    return commandError(
      state,
      'TRIAL_ALREADY_USED',
      'A trial has already been used for this booking.',
    );
  }

  const next = cloneGameState(state);
  const { releaseDay, bailAmount } = jail;
  next.trial = {
    round: 1,
    persuasion: 0,
    usedApproachIds: [],
    releaseDay,
    bailAmount,
  };
  delete next.jail;
  next.status = 'court';
  const event: TrialRequestedEvent = {
    type: 'TrialRequested',
    releaseDay,
    bailAmount,
    rounds: content.balance.court.rounds,
  };
  return { state: next, events: [event] };
}

function isValidTrialState(
  trial: TrialRuntimeState | undefined,
  content: ContentRegistry,
): trial is TrialRuntimeState {
  if (!trial) return false;
  return (
    Number.isInteger(trial.round) &&
    trial.round >= 1 &&
    trial.round <= content.balance.court.rounds &&
    Number.isInteger(trial.persuasion) &&
    trial.persuasion >= 0 &&
    Array.isArray(trial.usedApproachIds) &&
    Number.isInteger(trial.releaseDay) &&
    trial.releaseDay >= 1 &&
    Number.isInteger(trial.bailAmount) &&
    trial.bailAmount >= 0
  );
}

function makeJailedVerdict(
  state: GameState,
  verdict: Exclude<TrialVerdict, 'dismissed'>,
  persuasion: number,
  releaseDay: number,
  bailAmount: number,
  message: string,
): TrialVerdictReachedEvent {
  state.status = 'jailed';
  delete state.trial;
  state.jail = { releaseDay, bailAmount, trialUsed: true };
  return {
    type: 'TrialVerdictReached',
    verdict,
    persuasion,
    releaseDay,
    bailAmount,
    message,
  };
}

export function presentArgumentHandler(
  state: GameState,
  command: PresentArgumentCommand,
  content: ContentRegistry,
): CommandResult {
  if (state.status !== 'court') {
    return commandError(
      state,
      'INVALID_STATUS',
      'PRESENT_ARGUMENT is only available while in court.',
    );
  }
  const trial = state.trial;
  if (!isValidTrialState(trial, content)) {
    return commandError(
      state,
      'INVALID_STATE',
      'Court state is missing valid trial state.',
    );
  }
  const approachId = command.approachId;
  if (typeof approachId !== 'string' || !content.hasTrialApproach(approachId)) {
    return commandError(
      state,
      'UNKNOWN_APPROACH',
      `Unknown trial approach '${String(approachId ?? '')}'.`,
    );
  }
  if (trial.usedApproachIds.includes(approachId)) {
    return commandError(
      state,
      'APPROACH_ALREADY_USED',
      `Trial approach '${approachId}' has already been presented.`,
    );
  }

  const config = content.balance.court;
  const approach = content.getTrialApproach(approachId);
  const next = cloneGameState(state);
  const nextTrial = next.trial!;
  const chance = computeArgumentSuccessChance(
    approach,
    next.reputation,
    content.balance.maxReputation,
  );
  const success = rollChance(next.rng, chance);
  const persuasionGained = success ? approach.persuasionPoints : 0;
  nextTrial.persuasion += persuasionGained;
  nextTrial.usedApproachIds.push(approachId);

  const clockEvent = advanceStateClock(next, config.argumentTimeCostMinutes);
  const argumentEvent: TrialArgumentPresentedEvent = {
    type: 'TrialArgumentPresented',
    approachId,
    success,
    persuasionGained,
    persuasion: nextTrial.persuasion,
    chance,
  };

  const isFinalRound = nextTrial.round >= config.rounds;
  if (!isFinalRound) {
    nextTrial.round += 1;
    return { state: next, events: [argumentEvent, clockEvent] };
  }

  const persuasion = nextTrial.persuasion;
  const clampedReleaseDay = Math.max(nextTrial.releaseDay, next.clock.day);
  const originalBailAmount = nextTrial.bailAmount;
  const events: GameEvent[] = [argumentEvent];
  let verdictEvent: TrialVerdictReachedEvent;

  if (persuasion >= config.persuasionToDismiss) {
    next.status = 'playing';
    delete next.trial;
    delete next.jail;
    verdictEvent = {
      type: 'TrialVerdictReached',
      verdict: 'dismissed',
      persuasion,
      message: 'The court dismisses your case. You are free.',
    };
  } else if (persuasion >= config.persuasionToReduce) {
    const reduction = Math.floor(
      (originalBailAmount * config.bailReductionPercent) / 100,
    );
    const bailAmount = Math.max(0, originalBailAmount - reduction);
    verdictEvent = makeJailedVerdict(
      next,
      'reduced',
      persuasion,
      clampedReleaseDay,
      bailAmount,
      `The court reduces your bail to $${bailAmount}.`,
    );
  } else if (persuasion >= 1) {
    verdictEvent = makeJailedVerdict(
      next,
      'upheld',
      persuasion,
      clampedReleaseDay,
      originalBailAmount,
      `The court upholds your original terms: $${originalBailAmount} bail, release Day ${clampedReleaseDay}.`,
    );
  } else {
    const releaseDay = clampedReleaseDay + config.extraSentenceDays;
    const increase = Math.ceil(
      (originalBailAmount * config.bailIncreasePercent) / 100,
    );
    const bailAmount = originalBailAmount + increase;
    verdictEvent = makeJailedVerdict(
      next,
      'contempt',
      persuasion,
      releaseDay,
      bailAmount,
      `The court holds you in contempt: bail $${bailAmount}, release Day ${releaseDay}.`,
    );
  }

  events.push(verdictEvent, clockEvent);
  return { state: next, events };
}
