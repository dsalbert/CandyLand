import type { SaveSlotMetadata } from '@core/save/SaveSlotMetadata';
import { SLOT_PRIORITY, SAVE_SLOT_IDS, type SaveSlotId } from '@core/state/SaveEnvelope';

export function formatSavedAt(iso: string | undefined): string {
  if (!iso) return '';
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso);
  if (match) return `${match[1]} ${match[2]}`;
  return iso.length > 16 ? iso.slice(0, 16) : iso;
}

export function formatPlaytime(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return '0s';
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes > 0) return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  return `${seconds}s`;
}

export function selectContinueCandidate(
  slots: readonly SaveSlotMetadata[],
): SaveSlotMetadata | undefined {
  const valid = slots.filter(
    (slot) =>
      SAVE_SLOT_IDS.includes(slot.slotId) &&
      slot.exists &&
      !slot.corrupt &&
      typeof slot.savedAt === 'string' &&
      slot.savedAt.length > 0,
  );
  valid.sort((a, b) => {
    const aSaved = a.savedAt ?? '';
    const bSaved = b.savedAt ?? '';
    if (aSaved > bSaved) return -1;
    if (aSaved < bSaved) return 1;
    return SLOT_PRIORITY[a.slotId] - SLOT_PRIORITY[b.slotId];
  });
  return valid[0];
}

export interface SaveSlotView {
  slotId: SaveSlotId;
  kind: 'manual' | 'autosave';
  title: string;
  exists: boolean;
  corrupt: boolean;
  error?: string;
  lines: string[];
  badge?: string;
  canLoad: boolean;
  canSave: boolean;
  canDelete: boolean;
  canExport: boolean;
  canImport: boolean;
  requiresOverwrite: boolean;
  requiresDeleteConfirmation: boolean;
}

export function selectSaveSlotViews(
  metadata: readonly SaveSlotMetadata[],
): SaveSlotView[] {
  const bySlot = new Map<SaveSlotId, SaveSlotMetadata>();
  for (const entry of metadata) bySlot.set(entry.slotId, entry);
  return SAVE_SLOT_IDS.map((slotId) => {
    const entry = bySlot.get(slotId);
    const kind = slotId === 'autosave' ? 'autosave' : 'manual';
    const title =
      slotId === 'autosave'
        ? 'Autosave'
        : `Slot ${slotId.replace('slot-', '')}`;
    const exists = entry?.exists ?? false;
    const corrupt = entry?.corrupt ?? false;
    const lines: string[] = [];
    let badge: string | undefined;
    if (!exists) {
      lines.push('Empty');
    } else if (corrupt) {
      badge = 'CORRUPT';
      lines.push(entry?.error ?? 'Corrupt save data');
    } else {
      const summary = entry?.summary;
      if (summary) {
        lines.push(
          `Day ${summary.day}  $${summary.money}  Heat ${summary.heat}  ${summary.districtName}`,
        );
      } else {
        lines.push('Save data');
      }
      const savedAt = formatSavedAt(entry?.savedAt);
      const playtime = formatPlaytime(entry?.playtimeMs);
      lines.push(
        savedAt ? `Saved ${savedAt}  Played ${playtime}` : `Played ${playtime}`,
      );
    }
    return {
      slotId,
      kind,
      title,
      exists,
      corrupt,
      ...(entry?.error ? { error: entry.error } : {}),
      lines,
      ...(badge ? { badge } : {}),
      canLoad: exists && !corrupt,
      canSave: kind === 'manual',
      canDelete: exists,
      canExport: exists && !corrupt,
      canImport: kind === 'manual',
      requiresOverwrite: exists,
      requiresDeleteConfirmation: exists,
    };
  });
}

/** Deterministic display order for slot rows. */
export function saveSlotOrder(): readonly SaveSlotId[] {
  return SAVE_SLOT_IDS;
}
