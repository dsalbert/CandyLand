import { FILE_DIALOG_OPEN_EVENT } from './file-events';

export interface FileLike {
  name: string;
  text(): Promise<string>;
}

export interface FileInputLike {
  type: string;
  accept: string;
  value: string;
  files: ArrayLike<FileLike> | null;
  style: Record<string, string> & { setProperty?: (name: string, value: string) => void };
  tabIndex?: number;
  setAttribute?(name: string, value: string): void;
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  click(): void;
  focus?(): void;
  blur?(): void;
  remove?(): void;
}

export interface FocusableElementLike {
  focus?(): void;
}

export interface FilePickerDocumentLike {
  createElement(tagName: string): FileInputLike;
  body: {
    appendChild(node: FileInputLike): unknown;
    removeChild?(node: FileInputLike): unknown;
  };
  activeElement?: FocusableElementLike | null;
}

export interface FilePickerWindowLike {
  addEventListener(type: string, listener: () => void): void;
  removeEventListener(type: string, listener: () => void): void;
  dispatchEvent?(event: unknown): boolean;
}

export type FilePickerResult =
  | { status: 'selected'; file: FileLike; text: string }
  | { status: 'cancelled' };

export interface BrowserFilePickerOptions {
  document?: FilePickerDocumentLike;
  windowTarget?: FilePickerWindowLike;
  onFileDialogOpen?: () => void;
  onFocusRestore?: () => void;
}

function getDefaultDocument(): FilePickerDocumentLike | undefined {
  return typeof document !== 'undefined'
    ? (document as unknown as FilePickerDocumentLike)
    : undefined;
}

function getDefaultWindow(): FilePickerWindowLike | undefined {
  return typeof window !== 'undefined'
    ? (window as unknown as FilePickerWindowLike)
    : undefined;
}

/**
 * Persistent hidden file input adapter.
 *
 * The input is created once and `click()` is invoked synchronously inside the
 * caller's trusted pointer/key handler so Safari/Firefox permit the picker.
 * `value` is cleared before and after each pick so repeated imports of the same
 * file still emit `change`.
 */
export class BrowserFilePicker {
  private readonly explicitDocument: FilePickerDocumentLike | undefined;
  private readonly windowTarget: FilePickerWindowLike | undefined;
  private readonly onFileDialogOpen: (() => void) | undefined;
  private readonly onFocusRestore: (() => void) | undefined;
  private input: FileInputLike | undefined;
  private active = false;

  constructor(options: BrowserFilePickerOptions = {}) {
    this.explicitDocument = options.document;
    this.windowTarget = options.windowTarget ?? getDefaultWindow();
    this.onFileDialogOpen = options.onFileDialogOpen;
    this.onFocusRestore = options.onFocusRestore;
  }

  private getDocument(): FilePickerDocumentLike {
    const doc = this.explicitDocument ?? getDefaultDocument();
    if (!doc) {
      throw new Error('File import is unavailable: no document is present.');
    }
    return doc;
  }

  private ensureInput(doc: FilePickerDocumentLike): FileInputLike {
    if (this.input) return this.input;
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.value = '';
    input.tabIndex = -1;
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.top = '0';
    input.style.opacity = '0';
    input.style.width = '1px';
    input.style.height = '1px';
    input.setAttribute?.('aria-hidden', 'true');
    doc.body.appendChild(input);
    this.input = input;
    return input;
  }

  private notifyFileDialogOpen(): void {
    if (this.onFileDialogOpen) {
      this.onFileDialogOpen();
      return;
    }
    try {
      const target = this.windowTarget;
      if (target?.dispatchEvent) {
        target.dispatchEvent(new Event(FILE_DIALOG_OPEN_EVENT));
      }
    } catch {
      // The file dialog still works even if the notification event fails.
    }
  }

  private restoreFocus(doc: FilePickerDocumentLike, previousFocus: unknown): void {
    try {
      this.input?.blur?.();
    } catch {
      // ignore
    }
    if (
      previousFocus &&
      typeof (previousFocus as FocusableElementLike).focus === 'function'
    ) {
      try {
        (previousFocus as FocusableElementLike).focus?.();
      } catch {
        // ignore
      }
    }
    this.onFocusRestore?.();
    void doc;
  }

  /**
   * Opens the native file picker. The DOM `click()` happens synchronously before
   * this method returns the promise, preserving the trusted-gesture contract.
   */
  pickFile(): Promise<FilePickerResult> {
    if (this.active) {
      return Promise.reject(new Error('A file picker is already open.'));
    }
    let doc: FilePickerDocumentLike;
    try {
      doc = this.getDocument();
    } catch (error) {
      return Promise.reject(error);
    }
    const input = this.ensureInput(doc);
    const previousFocus = doc.activeElement;
    this.active = true;

    return new Promise<FilePickerResult>((resolve, reject) => {
      let settled = false;
      let focusTimer: ReturnType<typeof setTimeout> | undefined;

      const cleanup = (): void => {
        if (focusTimer !== undefined) {
          clearTimeout(focusTimer);
          focusTimer = undefined;
        }
        input.removeEventListener('change', onChange);
        input.removeEventListener('cancel', onCancel);
        this.windowTarget?.removeEventListener('focus', onWindowFocus);
        this.active = false;
        input.value = '';
      };

      const finish = (
        result: FilePickerResult | undefined,
        error?: unknown,
      ): void => {
        if (settled) return;
        settled = true;
        cleanup();
        this.restoreFocus(doc, previousFocus);
        if (error !== undefined) {
          reject(error);
        } else {
          resolve(result ?? { status: 'cancelled' });
        }
      };

      const processSelectedFile = (file: FileLike): void => {
        let textPromise: Promise<string>;
        try {
          textPromise = Promise.resolve(file.text());
        } catch (error) {
          finish(undefined, error);
          return;
        }
        textPromise.then(
          (text) => {
            finish({ status: 'selected', file, text });
          },
          (error: unknown) => {
            finish(undefined, error);
          },
        );
      };

      const readFiles = (): boolean => {
        const files = input.files;
        const file = files && files.length > 0 ? files[0] : undefined;
        if (!file) return false;
        input.value = '';
        processSelectedFile(file);
        return true;
      };

      const onChange = (): void => {
        if (!readFiles()) {
          finish({ status: 'cancelled' });
        }
      };

      const onCancel = (): void => {
        finish({ status: 'cancelled' });
      };

      const onWindowFocus = (): void => {
        // Some browsers do not emit `cancel`; when focus returns with no file
        // selected treat the dialog as cancelled. Defer one tick so `change`
        // (which can arrive around focus) gets to run first.
        focusTimer = setTimeout(() => {
          if (settled) return;
          if (!readFiles()) {
            finish({ status: 'cancelled' });
          }
        }, 0);
      };

      input.addEventListener('change', onChange);
      input.addEventListener('cancel', onCancel);
      this.windowTarget?.addEventListener('focus', onWindowFocus);

      try {
        // Reset before clicking so selecting the same file again still fires change.
        input.value = '';
        this.notifyFileDialogOpen();
        // Must stay synchronous for browser gesture requirements.
        input.click();
      } catch (error) {
        finish(undefined, error);
      }
    });
  }
}

export function createBrowserFilePicker(
  options?: BrowserFilePickerOptions,
): BrowserFilePicker {
  return new BrowserFilePicker(options);
}

/** Reads a selected file as UTF-8 text with a readable failure message. */
export async function readFileText(file: FileLike): Promise<string> {
  try {
    return await file.text();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Unable to read '${file.name}': ${reason}`, { cause: error });
  }
}
