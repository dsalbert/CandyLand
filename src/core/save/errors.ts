export type StorageErrorCode = 'unavailable' | 'quota' | 'corrupt' | 'io';

export class SaveStorageError extends Error {
  readonly code: StorageErrorCode;

  constructor(code: StorageErrorCode, message: string) {
    super(message);
    this.name = 'SaveStorageError';
    this.code = code;
  }
}

export type SaveErrorCode =
  | 'no-active-session'
  | 'invalid-slot'
  | 'empty-slot'
  | 'not-saveable'
  | 'invalid-metadata'
  | 'unsupported-schema-version'
  | 'migration-missing'
  | 'invalid-save'
  | 'invalid-import'
  | 'invalid-state'
  | 'serialization'
  | 'no-valid-save';

export class SaveError extends Error {
  readonly code: SaveErrorCode;

  constructor(code: SaveErrorCode, message: string) {
    super(message);
    this.name = 'SaveError';
    this.code = code;
  }
}
