export interface ContentValidationIssue {
  path: string;
  message: string;
}

export class ContentValidationError extends Error {
  readonly issues: readonly ContentValidationIssue[];

  constructor(issues: readonly ContentValidationIssue[]) {
    super(
      `Content validation failed:\n${issues
        .map((issue) => `- ${issue.path ? `${issue.path}: ` : ''}${issue.message}`)
        .join('\n')}`,
    );
    this.name = 'ContentValidationError';
    this.issues = issues;
  }
}

export class ContentNotFoundError extends Error {
  readonly contentKind: string;
  readonly id: string;

  constructor(contentKind: string, id: string) {
    super(`Unknown ${contentKind} '${id}'.`);
    this.name = 'ContentNotFoundError';
    this.contentKind = contentKind;
    this.id = id;
  }
}
