import type { SaveEnvelope } from '@core/state/SaveEnvelope';
import {
  CURRENT_SCHEMA_VERSION,
  SAVE_FORMAT,
  isSaveSlotId,
} from '@core/state/SaveEnvelope';
import { SaveError } from '@core/save/errors';

export interface RawSaveEnvelope {
  format: 'candyland-save';
  schemaVersion: number;
  contentVersion: string;
  saveId: string;
  slotId: SaveEnvelope['slotId'];
  savedAt: string;
  playtimeMs: number;
  state: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

export function validateEnvelopeBeforeMigration(value: unknown): string[] {
  const issues: string[] = [];
  if (!isRecord(value)) {
    return ['Save envelope must be an object.'];
  }
  if (value.format !== SAVE_FORMAT) {
    issues.push(`format must be '${SAVE_FORMAT}'.`);
  }
  if (
    typeof value.schemaVersion !== 'number' ||
    !Number.isFinite(value.schemaVersion) ||
    !Number.isInteger(value.schemaVersion) ||
    value.schemaVersion < 0
  ) {
    issues.push('schemaVersion must be a nonnegative integer.');
  }
  return issues;
}

export function validateEnvelopeShape(value: unknown): string[] {
  const issues: string[] = [];
  if (!isRecord(value)) {
    return ['Save envelope must be an object.'];
  }
  if (value.format !== SAVE_FORMAT) {
    issues.push(`format must be '${SAVE_FORMAT}'.`);
  }
  if (
    typeof value.schemaVersion !== 'number' ||
    !Number.isFinite(value.schemaVersion) ||
    !Number.isInteger(value.schemaVersion) ||
    value.schemaVersion < 0
  ) {
    issues.push('schemaVersion must be a nonnegative integer.');
  }
  if (!isNonEmptyString(value.contentVersion)) {
    issues.push('contentVersion must be a nonempty string.');
  }
  if (!isNonEmptyString(value.saveId)) {
    issues.push('saveId must be a nonempty string.');
  }
  if (!isSaveSlotId(value.slotId)) {
    issues.push('slotId must be slot-1, slot-2, slot-3, or autosave.');
  }
  if (!isNonEmptyString(value.savedAt)) {
    issues.push('savedAt must be a nonempty string.');
  }
  if (
    typeof value.playtimeMs !== 'number' ||
    !Number.isFinite(value.playtimeMs) ||
    value.playtimeMs < 0
  ) {
    issues.push('playtimeMs must be a nonnegative finite number.');
  }
  if (!isRecord(value.state)) {
    issues.push('state must be an object.');
  }
  return issues;
}

function parseJsonEnvelopeText(json: string): unknown {
  if (typeof json !== 'string') {
    throw new SaveError('invalid-save', 'Save data must be a JSON string.');
  }
  try {
    return JSON.parse(json);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new SaveError('invalid-save', `Save data is not valid JSON: ${message}`);
  }
}

/**
 * Parses stored/imported JSON using only the pre-migration envelope shape.
 * Full shape validation runs after registered migrations have been applied.
 */
export function parseEnvelopeBeforeMigration(json: string): RawSaveEnvelope {
  const parsed = parseJsonEnvelopeText(json);
  const issues = validateEnvelopeBeforeMigration(parsed);
  if (issues.length > 0) {
    throw new SaveError('invalid-save', `Invalid save envelope: ${issues.join('; ')}`);
  }
  return parsed as RawSaveEnvelope;
}

export function parseEnvelope(json: string): SaveEnvelope {
  const parsed = parseJsonEnvelopeText(json);
  const issues = validateEnvelopeShape(parsed);
  if (issues.length > 0) {
    throw new SaveError('invalid-save', `Invalid save envelope: ${issues.join('; ')}`);
  }
  return parsed as SaveEnvelope;
}

function stringifyEnvelope(envelope: RawSaveEnvelope): string {
  try {
    const json = JSON.stringify(envelope);
    if (typeof json !== 'string') {
      throw new Error('Serialization did not produce JSON text.');
    }
    return json;
  } catch (error) {
    if (error instanceof SaveError) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new SaveError('serialization', `Cannot serialize save: ${message}`);
  }
}

export function serializeEnvelope(envelope: SaveEnvelope): string {
  const issues = validateEnvelopeShape(envelope);
  if (issues.length > 0) {
    throw new SaveError('serialization', `Cannot serialize save: ${issues.join('; ')}`);
  }
  return stringifyEnvelope(envelope);
}

/**
 * Serializes a stored slot envelope for export. Older schema envelopes are
 * preserved as stored (only minimal shape checked); current/future schema
 * envelopes must satisfy the full current envelope shape.
 */
export function serializeEnvelopeForExport(envelope: RawSaveEnvelope): string {
  const preMigrationIssues = validateEnvelopeBeforeMigration(envelope);
  if (preMigrationIssues.length > 0) {
    throw new SaveError(
      'serialization',
      `Cannot serialize save: ${preMigrationIssues.join('; ')}`,
    );
  }
  if (envelope.schemaVersion >= CURRENT_SCHEMA_VERSION) {
    const shapeIssues = validateEnvelopeShape(envelope);
    if (shapeIssues.length > 0) {
      throw new SaveError(
        'serialization',
        `Cannot serialize save: ${shapeIssues.join('; ')}`,
      );
    }
  }
  return stringifyEnvelope(envelope);
}
