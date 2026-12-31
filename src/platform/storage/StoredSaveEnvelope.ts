import type { SaveEnvelope, SaveSlotId } from '@core/state/SaveEnvelope';
import { CURRENT_SCHEMA_VERSION, getSaveSlotKind } from '@core/state/SaveEnvelope';
import type { SaveSlotMetadata } from '@core/save/SaveSlotMetadata';
import { SaveError } from '@core/save/errors';
import {
  parseEnvelopeBeforeMigration,
  validateEnvelopeShape,
  type RawSaveEnvelope,
} from '@core/save/serialization';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function parseStoredEnvelope(raw: string): RawSaveEnvelope {
  const envelope = parseEnvelopeBeforeMigration(raw);
  if (envelope.schemaVersion >= CURRENT_SCHEMA_VERSION) {
    const issues = validateEnvelopeShape(envelope);
    if (issues.length > 0) {
      throw new SaveError('invalid-save', `Invalid save envelope: ${issues.join('; ')}`);
    }
  }
  return envelope;
}

export function buildCorruptSlotMetadata(
  slotId: SaveSlotId,
  error: unknown,
): SaveSlotMetadata {
  return {
    slotId,
    kind: getSaveSlotKind(slotId),
    exists: true,
    corrupt: true,
    error: `Corrupt save data: ${errorMessage(error)}`,
  };
}

export function buildSlotMetadata(
  slotId: SaveSlotId,
  raw: string,
): SaveSlotMetadata {
  try {
    const envelope = parseStoredEnvelope(raw);
    const metadata: SaveSlotMetadata = {
      slotId,
      kind: getSaveSlotKind(slotId),
      exists: true,
      corrupt: false,
      ...(typeof envelope.saveId === 'string'
        ? { saveId: envelope.saveId }
        : {}),
      schemaVersion: envelope.schemaVersion,
      ...(typeof envelope.contentVersion === 'string'
        ? { contentVersion: envelope.contentVersion }
        : {}),
      ...(typeof envelope.savedAt === 'string'
        ? { savedAt: envelope.savedAt }
        : {}),
      ...(typeof envelope.playtimeMs === 'number' &&
      Number.isFinite(envelope.playtimeMs)
        ? { playtimeMs: envelope.playtimeMs }
        : {}),
    };
    const summary = extractSummary(envelope as unknown as SaveEnvelope);
    if (summary) metadata.summary = summary;
    return metadata;
  } catch (error) {
    return buildCorruptSlotMetadata(slotId, error);
  }
}

function extractSummary(
  envelope: SaveEnvelope,
): SaveSlotMetadata['summary'] {
  const state = envelope.state as unknown as Record<string, unknown>;
  if (!state || typeof state !== 'object') return undefined;
  const clock = state.clock as Record<string, unknown> | undefined;
  const player = state.player as Record<string, unknown> | undefined;
  if (
    !clock ||
    typeof clock.day !== 'number' ||
    !Number.isFinite(clock.day) ||
    typeof state.money !== 'number' ||
    !Number.isFinite(state.money) ||
    typeof state.heat !== 'number' ||
    !Number.isFinite(state.heat) ||
    !player ||
    typeof player.districtId !== 'string'
  ) {
    return undefined;
  }
  return {
    day: clock.day,
    money: state.money,
    heat: state.heat,
    districtName: player.districtId,
  };
}
