import type { SaveSlotId, SaveSlotKind } from '@core/state/SaveEnvelope';
import { getSaveSlotKind } from '@core/state/SaveEnvelope';

export interface SaveSlotMetadata {
  slotId: SaveSlotId;
  kind: SaveSlotKind;
  exists: boolean;
  corrupt: boolean;
  error?: string;
  saveId?: string;
  schemaVersion?: number;
  contentVersion?: string;
  savedAt?: string;
  playtimeMs?: number;
  summary?: {
    day: number;
    money: number;
    heat: number;
    districtName: string;
  };
}

export function createEmptySlotMetadata(slotId: SaveSlotId): SaveSlotMetadata {
  return {
    slotId,
    kind: getSaveSlotKind(slotId),
    exists: false,
    corrupt: false,
  };
}
