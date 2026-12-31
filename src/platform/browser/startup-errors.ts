import { ContentValidationError } from '@core/content/content-errors';

export interface StartupErrorDescription {
  kind: 'content-validation' | 'startup';
  title: string;
  message: string;
  issues: string[];
}

/**
 * Converts a startup error into a readable, listable description used by the
 * accessible DOM error screen. Content validation issues are listed verbatim.
 */
export function describeStartupError(
  error: unknown,
  fallbackMessage = 'The game could not start.',
): StartupErrorDescription {
  if (error instanceof ContentValidationError) {
    return {
      kind: 'content-validation',
      title: 'CandyLand content failed validation',
      message:
        'The bundled game content is invalid, so no playable session was started. Fix these issues and reload:',
      issues: error.issues.map((issue) =>
        issue.path ? `${issue.path}: ${issue.message}` : issue.message,
      ),
    };
  }
  if (
    error &&
    typeof error === 'object' &&
    'issues' in error &&
    Array.isArray((error as { issues?: unknown }).issues)
  ) {
    const issues = (error as { issues: Array<{ path?: string; message?: string }> })
      .issues.map((issue) =>
        issue.path && issue.message
          ? `${issue.path}: ${issue.message}`
          : String(issue.message ?? issue.path ?? 'Unknown issue'),
      );
    return {
      kind: 'content-validation',
      title: 'CandyLand content failed validation',
      message:
        'The bundled game content is invalid, so no playable session was started. Fix these issues and reload:',
      issues,
    };
  }
  const reason =
    error instanceof Error && error.message
      ? error.message
      : typeof error === 'string' && error.length > 0
        ? error
        : fallbackMessage;
  return {
    kind: 'startup',
    title: 'CandyLand could not start',
    message: reason,
    issues: [reason],
  };
}
