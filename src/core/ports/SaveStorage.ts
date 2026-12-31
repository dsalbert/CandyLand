import type { SaveEnvelope, SaveSlotId } from '@core/state/SaveEnvelope';
import type { SaveSlotMetadata } from '@core/save/SaveSlotMetadata';

export interface SaveStorage {
  listSlots(): Promise<SaveSlotMetadata[]>;
  read(slotId: SaveSlotId): Promise<SaveEnvelope | null>;
  write(slotId: SaveSlotId, save: SaveEnvelope): Promise<void>;
  delete(slotId: SaveSlotId): Promise<void>;
}
