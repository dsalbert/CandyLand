import type { MovementInput } from '@game/world/PlayerController';

/**
 * Platform/file-dialog adapters opening the native file picker dispatch this
 * window event so held world keys are cleared while the OS dialog has focus.
 */
export const FILE_DIALOG_OPEN_EVENT = 'candyland:file-dialog-open';

export interface InputDomEvent {
  code?: string;
  key?: string;
  repeat?: boolean;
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
 * World keyboard state with explicit preventDefault handling, edge-triggered
 * Interact, and held-key clearing on blur, hidden visibility, and file dialogs.
 */
export class InputMap {
  private readonly windowTarget: InputEventTarget | undefined;
  private readonly documentTarget: InputDocumentTarget | undefined;
  private readonly fileDialogTarget: InputEventTarget | undefined;
  private readonly heldKeys = new Set<string>();
  private interactQueued = false;
  private destroyed = false;

  private readonly onKeyDown = (event: InputDomEvent): void => {
    const code = resolveKeyCode(event);
    if (!code || !HANDLED_KEY_CODES.has(code)) return;
    event.preventDefault?.();
    const wasHeld = this.heldKeys.has(code);
    this.heldKeys.add(code);
    if (
      !wasHeld &&
      !event.repeat &&
      (INTERACT_CODES as readonly string[]).includes(code)
    ) {
      this.interactQueued = true;
    }
  };

  private readonly onKeyUp = (event: InputDomEvent): void => {
    const code = resolveKeyCode(event);
    if (!code) return;
    this.heldKeys.delete(code);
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
    if (!this.interactQueued) return false;
    this.interactQueued = false;
    return true;
  }

  isHeld(code: string): boolean {
    return this.heldKeys.has(code);
  }

  clearHeldKeys(): void {
    this.heldKeys.clear();
    this.interactQueued = false;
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
