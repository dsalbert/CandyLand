import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import type { InteractionId } from '@core/types/ids';
import { clampHeat, getHeatLabel, type HeatLabel } from '@core/systems/risk-system';
import { clampReputation } from '@core/systems/reputation-system';
import { formatGameClock } from '@core/systems/time-system';
import { COLORS } from '../theme/colors';

export interface HeatView {
  value: number;
  label: HeatLabel;
  percent: number;
  color: number;
}

export function selectHeatView(heat: number): HeatView {
  const value = clampHeat(heat);
  const label = getHeatLabel(value);
  const color =
    value >= 100
      ? COLORS.heatBust
      : value >= 75
        ? COLORS.heatCritical
        : value >= 50
          ? COLORS.heatHigh
          : value >= 25
            ? COLORS.heatWatch
            : COLORS.heatLow;
  return { value, label, percent: value / 100, color };
}

export interface HudStatusView {
  money: number;
  reputation: number;
  heatValue: number;
  heatLabel: HeatLabel;
  heatPercent: number;
  heatColor: number;
  clockText: string;
  districtName: string;
  status: GameState['status'];
}

export function selectHudStatus(
  state: GameState,
  content: ContentRegistry,
): HudStatusView {
  const heat = selectHeatView(state.heat);
  const interiorId = state.player.interiorId;
  const districtName =
    interiorId !== undefined && content.hasBuilding(interiorId)
      ? content.getBuilding(interiorId).name
      : content.hasDistrict(state.player.districtId)
        ? content.getDistrict(state.player.districtId).name
        : String(state.player.districtId);
  return {
    money: state.money,
    reputation: state.reputation,
    heatValue: heat.value,
    heatLabel: heat.label,
    heatPercent: heat.percent,
    heatColor: heat.color,
    clockText: formatGameClock(state.clock),
    districtName,
    status: state.status,
  };
}

export interface CharityView {
  charityId: InteractionId;
  charityName: string;
  money: number;
  heat: number;
  reputation: number;
  minDonation: number;
  moneyPerHeatPoint: number;
  moneyPerReputationPoint: number;
  quickAmounts: number[];
}

export function selectCharityView(
  state: Pick<GameState, 'money' | 'heat' | 'reputation'>,
  content: ContentRegistry,
  charityId: InteractionId,
): CharityView {
  const charity = content.getCharity(charityId);
  const minDonation = content.balance.charity.minDonation;
  return {
    charityId,
    charityName: charity.name,
    money: state.money,
    heat: state.heat,
    reputation: state.reputation,
    minDonation,
    moneyPerHeatPoint: content.balance.charity.moneyPerHeatPoint,
    moneyPerReputationPoint: content.balance.charity.moneyPerReputationPoint,
    quickAmounts: [minDonation, minDonation * 2, minDonation * 5],
  };
}

export interface DonationValidation {
  valid: boolean;
  amount?: number;
  error?: string;
  heatReduced: number;
  reputationGained: number;
  heatAfter: number;
  reputationAfter: number;
}

export function validateDonationInput(
  rawInput: string,
  state: Pick<GameState, 'money' | 'heat' | 'reputation'>,
  content: ContentRegistry,
): DonationValidation {
  const invalid = (error: string): DonationValidation => ({
    valid: false,
    error,
    heatReduced: 0,
    reputationGained: 0,
    heatAfter: state.heat,
    reputationAfter: state.reputation,
  });
  const raw = rawInput.trim();
  if (raw.length === 0) return invalid('Enter a donation amount.');
  if (!/^-?\d+(?:\.\d+)?$/.test(raw)) {
    return invalid('Enter a whole-dollar amount.');
  }
  const amount = Number(raw);
  if (!Number.isFinite(amount)) return invalid('Donation amount is not a number.');
  if (!Number.isInteger(amount)) {
    return invalid('Donation must be a whole-dollar integer.');
  }
  if (amount <= 0) return invalid('Donation must be a positive amount.');
  const balance = content.balance;
  if (amount < balance.charity.minDonation) {
    return invalid(`Minimum donation is $${balance.charity.minDonation}.`);
  }
  if (amount > state.money) {
    return invalid(`Cannot donate $${amount}; only $${state.money} available.`);
  }
  const heatReduced = Math.min(
    state.heat,
    Math.floor(amount / balance.charity.moneyPerHeatPoint),
  );
  const reputationGained = Math.min(
    balance.maxReputation - state.reputation,
    Math.floor(amount / balance.charity.moneyPerReputationPoint),
  );
  return {
    valid: true,
    amount,
    heatReduced,
    reputationGained: Math.max(0, reputationGained),
    heatAfter: clampHeat(state.heat - heatReduced),
    reputationAfter: clampReputation(
      state.reputation + reputationGained,
      balance.maxReputation,
    ),
  };
}

export interface PoliceView {
  heat: number;
  heatLabel: HeatLabel;
  money: number;
  bribeCost: number;
  bribeSuccessPercent: number;
  heatReduction: number;
  bribeAffordable: boolean;
  canBribe: boolean;
  canAcceptArrest: boolean;
  warning: string;
}

export function selectPoliceView(
  state: Pick<GameState, 'status' | 'money' | 'heat'>,
  content: ContentRegistry,
): PoliceView {
  const heat = clampHeat(state.heat);
  const label = getHeatLabel(heat);
  const bribe = content.balance.bribe;
  const affordable = state.money >= bribe.cost;
  return {
    heat,
    heatLabel: label,
    money: state.money,
    bribeCost: bribe.cost,
    bribeSuccessPercent: Math.round(bribe.successChance * 100),
    heatReduction: bribe.heatReduction,
    bribeAffordable: affordable,
    canBribe: state.status === 'policeEncounter' && affordable,
    canAcceptArrest: state.status === 'policeEncounter',
    warning: `Heat is at ${heat} (${label}). The patrol wants to talk.`,
  };
}

export interface RunSummaryView {
  clockText: string;
  money: number;
  heat: number;
  reputation: number;
  salesCompleted: number;
  salesRejected: number;
  totalEarned: number;
  totalDonated: number;
  candyCount: number;
}

export function selectRunSummary(
  state: GameState,
  content: ContentRegistry,
): RunSummaryView {
  let candyCount = 0;
  for (const item of content.listItems()) {
    if (item.kind === 'candy') {
      candyCount += state.inventory[item.id] ?? 0;
    }
  }
  return {
    clockText: formatGameClock(state.clock),
    money: state.money,
    heat: state.heat,
    reputation: state.reputation,
    salesCompleted: state.stats.salesCompleted,
    salesRejected: state.stats.salesRejected,
    totalEarned: state.stats.totalEarned,
    totalDonated: state.stats.totalDonated,
    candyCount,
  };
}

/** @deprecated Use selectRunSummary; retained for older risk-selector callers. */
export type ArrestSummaryView = RunSummaryView;

/** @deprecated Use selectRunSummary; the arrest screen is now the jail screen. */
export function selectArrestSummary(
  state: GameState,
  content: ContentRegistry,
): RunSummaryView {
  return selectRunSummary(state, content);
}
