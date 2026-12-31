import type { BalanceConfig } from '@core/content/content-schemas';

export function clampReputation(
  reputation: number,
  maxReputation = 100,
): number {
  const boundedMax = Math.min(100, Math.max(0, maxReputation));
  if (!Number.isFinite(reputation)) {
    return reputation > 0 ? boundedMax : 0;
  }
  return Math.min(boundedMax, Math.max(0, reputation));
}

export function calculateReputationGain(
  currentReputation: number,
  amount: number,
  balance: BalanceConfig,
): number {
  const rawGain = Math.floor(amount / balance.charity.moneyPerReputationPoint);
  const room = Math.max(0, balance.maxReputation - currentReputation);
  return Math.min(room, rawGain);
}
