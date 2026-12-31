import type { GameState } from '@core/state/GameState';

export type SaveSlotId = 'slot-1' | 'slot-2' | 'slot-3' | 'autosave';

export type SaveSlotKind = 'manual' | 'autosave';

export interface SaveEnvelope {
  format: 'candyland-save';
  schemaVersion: number;
  contentVersion: string;
  saveId: string;
  slotId: SaveSlotId;
  savedAt: string;
  playtimeMs: number;
  state: GameState;
}

export const SAVE_FORMAT = 'candyland-save' as const;
export const CURRENT_SCHEMA_VERSION = 2;

export const SAVE_SLOT_IDS: readonly SaveSlotId[] = [
  'slot-1',
  'slot-2',
  'slot-3',
  'autosave',
];

export const MANUAL_SLOT_IDS: readonly SaveSlotId[] = ['slot-1', 'slot-2', 'slot-3'];

export const AUTOSAVE_SLOT_ID: SaveSlotId = 'autosave';

export const SLOT_PRIORITY: Readonly<Record<SaveSlotId, number>> = {
  'slot-1': 0,
  'slot-2': 1,
  'slot-3': 2,
  autosave: 3,
};

export function isSaveSlotId(value: unknown): value is SaveSlotId {
  return (
    value === 'slot-1' || value === 'slot-2' || value === 'slot-3' || value === 'autosave'
  );
}

export function isManualSlotId(value: unknown): value is SaveSlotId {
  return value === 'slot-1' || value === 'slot-2' || value === 'slot-3';
}

export function getSaveSlotKind(slotId: SaveSlotId): SaveSlotKind {
  return slotId === 'autosave' ? 'autosave' : 'manual';
}
