import type { MovementInput } from '@game/world/PlayerController';
import { FILE_DIALOG_OPEN_EVENT } from '@platform/browser/file-events';

export { FILE_DIALOG_OPEN_EVENT };

export interface InputDomEvent {
  code?: string;
  key?: string;
  repeat?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  visibilityState?: string;
  hidden?: boolean;
  preventDefault?: () => void;
}

export interface InputEventTarget {
  addEventListener(
    type: string,
    listener: (event: InputDomEvent) => void,
    options?: unknown,
  ): void;
  removeEventListener(
    type: string,
    listener: (event: InputDomEvent) => void,
    options?: unknown,
  ): void;
}

export interface InputDocumentTarget extends InputEventTarget {
  visibilityState?: string;
  hidden?: boolean;
}

export interface InputMapOptions {
  windowTarget?: InputEventTarget;
  documentTarget?: InputDocumentTarget;
  fileDialogTarget?: InputEventTarget;
}

const MOVEMENT_CODES = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
} as const;

const INTERACT_CODES = ['KeyE', 'Enter', 'Space'] as const;

/** Game keys handled by the world/UI input layer (preventDefault on keydown). */
export const HANDLED_KEY_CODES: ReadonlySet<string> = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyE',
  'KeyP',
  'KeyI',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Enter',
  'Space',
  'Escape',
  'Tab',
  'Backspace',
]);

const FALLBACK_KEY_CODES: Readonly<Record<string, string>> = {
  w: 'KeyW',
  a: 'KeyA',
  s: 'KeyS',
  d: 'KeyD',
  e: 'KeyE',
  p: 'KeyP',
  i: 'KeyI',
  arrowup: 'ArrowUp',
  arrowdown: 'ArrowDown',
  arrowleft: 'ArrowLeft',
  arrowright: 'ArrowRight',
  enter: 'Enter',
  ' ': 'Space',
  spacebar: 'Space',
  escape: 'Escape',
  tab: 'Tab',
  backspace: 'Backspace',
};

function resolveKeyCode(event: InputDomEvent): string | undefined {
  if (typeof event.code === 'string' && event.code.length > 0) {
    return event.code;
  }
  if (typeof event.key === 'string') {
    return FALLBACK_KEY_CODES[event.key.toLowerCase()];
  }
  return undefined;
}

function getDefaultWindow(): InputEventTarget | undefined {
  return typeof window !== 'undefined'
    ? (window as unknown as InputEventTarget)
    : undefined;
}

function getDefaultDocument(): InputDocumentTarget | undefined {
  return typeof document !== 'undefined'
    ? (document as unknown as InputDocumentTarget)
    : undefined;
}

/**
 * Keyboard state and edge-triggered press queues shared by the world and UI.
 *
 * - Held movement keys feed continuous movement.
 * - Handled key presses are queued once per physical press for precedence
 *   routing; `consumeInteract()` remains available for world-focused callers.
 * - Printable characters/backspace are queued separately for canvas text inputs.
 * - Handled keys call preventDefault; held keys and queues clear on blur,
 *   hidden visibility, and file-dialog open.
 */
export class InputMap {
  private readonly windowTarget: InputEventTarget | undefined;
  private readonly documentTarget: InputDocumentTarget | undefined;
  private readonly fileDialogTarget: InputEventTarget | undefined;
  private readonly heldKeys = new Set<string>();
  private readonly pressedKeyQueue: string[] = [];
  private readonly textQueue: string[] = [];
  private readonly releasedKeyQueue: string[] = [];
  private destroyed = false;

  private readonly onKeyDown = (event: InputDomEvent): void => {
    const code = resolveKeyCode(event);

    // Capture text entry characters for canvas text fields (amount/dev seed).
    if (event.key === 'Backspace') {
      this.textQueue.push('\b');
    } else if (
      typeof event.key === 'string' &&
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      this.textQueue.push(event.key);
    }

    if (!code || !HANDLED_KEY_CODES.has(code)) return;
    event.preventDefault?.();
    // Repeats never re-arm held state (e.g. after blur/visibility/file-dialog
    // clearing) and never queue a fresh edge-triggered press.
    if (event.repeat) return;
    const wasHeld = this.heldKeys.has(code);
    this.heldKeys.add(code);
    if (!wasHeld) {
      this.pressedKeyQueue.push(code);
    }
  };

  private readonly onKeyUp = (event: InputDomEvent): void => {
    const code = resolveKeyCode(event);
    if (!code) return;
    this.heldKeys.delete(code);
    if (HANDLED_KEY_CODES.has(code)) {
      this.releasedKeyQueue.push(code);
    }
  };

  private readonly onBlur = (): void => {
    this.clearHeldKeys();
  };

  private readonly onVisibilityChange = (): void => {
    const doc = this.documentTarget;
    if (doc?.visibilityState === 'hidden' || doc?.hidden === true) {
      this.clearHeldKeys();
    }
  };

  private readonly onFileDialogOpen = (): void => {
    this.clearHeldKeys();
  };

  constructor(options: InputMapOptions = {}) {
    this.windowTarget = options.windowTarget ?? getDefaultWindow();
    this.documentTarget = options.documentTarget ?? getDefaultDocument();
    const fileDialogTarget =
      options.fileDialogTarget ?? options.windowTarget ?? this.windowTarget;

    this.fileDialogTarget = fileDialogTarget;
    this.windowTarget?.addEventListener('keydown', this.onKeyDown);
    this.windowTarget?.addEventListener('keyup', this.onKeyUp);
    this.windowTarget?.addEventListener('blur', this.onBlur);
    this.documentTarget?.addEventListener(
      'visibilitychange',
      this.onVisibilityChange,
    );
    this.fileDialogTarget?.addEventListener(
      FILE_DIALOG_OPEN_EVENT,
      this.onFileDialogOpen,
    );
  }

  getMovementInput(): MovementInput {
    return {
      up: MOVEMENT_CODES.up.some((code) => this.heldKeys.has(code)),
      down: MOVEMENT_CODES.down.some((code) => this.heldKeys.has(code)),
      left: MOVEMENT_CODES.left.some((code) => this.heldKeys.has(code)),
      right: MOVEMENT_CODES.right.some((code) => this.heldKeys.has(code)),
    };
  }

  /** Returns true once per physical press of E/Enter/Space. */
  consumeInteract(): boolean {
    const index = this.pressedKeyQueue.findIndex((code) =>
      (INTERACT_CODES as readonly string[]).includes(code),
    );
    if (index === -1) return false;
    this.pressedKeyQueue.splice(index, 1);
    return true;
  }

  /** Pops the next edge-triggered handled game key, if any. */
  consumePressedKey(): string | undefined {
    return this.pressedKeyQueue.shift();
  }

  /** Removes a queued press when a trusted DOM handler already consumed it. */
  discardQueuedKey(code: string): boolean {
    const index = this.pressedKeyQueue.lastIndexOf(code);
    if (index === -1) return false;
    this.pressedKeyQueue.splice(index, 1);
    return true;
  }

  /** Pops the next printable character / backspace token for text inputs. */
  consumeTextInput(): string | undefined {
    return this.textQueue.shift();
  }

  discardTextInput(): void {
    this.textQueue.length = 0;
  }

  /** Returns edge-triggered key-up codes since the last call (for suppression). */
  consumeReleasedKeys(): string[] {
    if (this.releasedKeyQueue.length === 0) return [];
    return this.releasedKeyQueue.splice(0, this.releasedKeyQueue.length);
  }

  hasPendingKeys(): boolean {
    return this.pressedKeyQueue.length > 0 || this.textQueue.length > 0;
  }

  isHeld(code: string): boolean {
    return this.heldKeys.has(code);
  }

  clearHeldKeys(): void {
    this.heldKeys.clear();
    this.pressedKeyQueue.length = 0;
    this.textQueue.length = 0;
    this.releasedKeyQueue.length = 0;
  }

  notifyFileDialogOpen(): void {
    this.clearHeldKeys();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.windowTarget?.removeEventListener('keydown', this.onKeyDown);
    this.windowTarget?.removeEventListener('keyup', this.onKeyUp);
    this.windowTarget?.removeEventListener('blur', this.onBlur);
    this.documentTarget?.removeEventListener(
      'visibilitychange',
      this.onVisibilityChange,
    );
    this.fileDialogTarget?.removeEventListener(
      FILE_DIALOG_OPEN_EVENT,
      this.onFileDialogOpen,
    );
    this.clearHeldKeys();
  }
}
