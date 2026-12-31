export type HeatLabel = 'Low' | 'Watch' | 'High' | 'Critical' | 'Bust';

export function clampHeat(heat: number): number {
  if (!Number.isFinite(heat)) {
    return heat > 0 ? 100 : 0;
  }
  return Math.min(100, Math.max(0, heat));
}

export interface HeatIncreaseResult {
  heat: number;
  crossedThreshold: boolean;
}

export function addHeat(
  currentHeat: number,
  amount: number,
  threshold = 100,
): HeatIncreaseResult {
  const heat = clampHeat(currentHeat + amount);
  return {
    heat,
    crossedThreshold: currentHeat < threshold && heat >= threshold,
  };
}

export function reduceHeat(currentHeat: number, amount: number): number {
  return clampHeat(currentHeat - amount);
}

export function getHeatLabel(heat: number): HeatLabel {
  if (heat >= 100) return 'Bust';
  if (heat >= 75) return 'Critical';
  if (heat >= 50) return 'High';
  if (heat >= 25) return 'Watch';
  return 'Low';
}
