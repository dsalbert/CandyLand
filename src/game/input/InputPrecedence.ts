export type InputContext =
  | 'title'
  | 'world'
  | 'modal'
  | 'pause'
  | 'policeEncounter'
  | 'jailed'
  | 'court';

export type FocusDirection = 'up' | 'down' | 'left' | 'right';

export type PrecedenceAction =
  | { type: 'closeModal'; key: string }
  | { type: 'closePause'; key: string }
  | { type: 'openPause'; key: string }
  | { type: 'toggleInventory'; key: string }
  | { type: 'activate'; key: string }
  | { type: 'worldInteract'; key: string }
  | { type: 'moveFocus'; key: string; direction: FocusDirection }
  | { type: 'none'; key: string };

export const ACTION_KEY_CODES: readonly string[] = ['Enter', 'KeyE', 'Space'];
export const INVENTORY_KEY_CODES: readonly string[] = ['KeyI', 'Tab'];
export const ARROW_DIRECTIONS: Readonly<Record<string, FocusDirection>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

export const MODAL_CLOSE_SUPPRESSION_MS = 150;

/**
 * Pure modal input precedence table from docs/architecture.md §9.4.
 *
 * `context` is computed by the active shell:
 * - title: MainMenuScene without a save/load overlay
 * - world: active session playing with an empty modal stack
 * - modal: any dismissible gameplay modal/dialogue/save-load on top
 * - pause: pause menu is the top modal
 * - policeEncounter / jailed / court: non-dismissible blocking states
 */
export function resolveInputAction(
  keyCode: string,
  context: InputContext,
): PrecedenceAction {
  const isActionKey = ACTION_KEY_CODES.includes(keyCode);
  const isInventoryKey = INVENTORY_KEY_CODES.includes(keyCode);
  const direction = ARROW_DIRECTIONS[keyCode];

  if (context === 'title') {
    if (isActionKey) return { type: 'activate', key: keyCode };
    if (direction) return { type: 'moveFocus', key: keyCode, direction };
    return { type: 'none', key: keyCode };
  }

  if (context === 'world') {
    if (keyCode === 'Escape') return { type: 'openPause', key: keyCode };
    if (keyCode === 'KeyP') return { type: 'openPause', key: keyCode };
    if (isInventoryKey) return { type: 'toggleInventory', key: keyCode };
    if (isActionKey) return { type: 'worldInteract', key: keyCode };
    return { type: 'none', key: keyCode };
  }

  if (context === 'modal') {
    if (keyCode === 'Escape') return { type: 'closeModal', key: keyCode };
    if (isActionKey) return { type: 'activate', key: keyCode };
    if (direction) return { type: 'moveFocus', key: keyCode, direction };
    return { type: 'none', key: keyCode };
  }

  if (context === 'pause') {
    if (keyCode === 'Escape' || keyCode === 'KeyP') {
      return { type: 'closePause', key: keyCode };
    }
    if (isActionKey) return { type: 'activate', key: keyCode };
    if (direction) return { type: 'moveFocus', key: keyCode, direction };
    return { type: 'none', key: keyCode };
  }

  if (
    context === 'policeEncounter' ||
    context === 'jailed' ||
    context === 'court'
  ) {
    if (isActionKey) return { type: 'activate', key: keyCode };
    if (direction) return { type: 'moveFocus', key: keyCode, direction };
    return { type: 'none', key: keyCode };
  }

  return { type: 'none', key: keyCode };
}

/**
 * Tracks post-modal-close suppression so a closing key press (or a repeat of
 * it) cannot immediately re-trigger world interaction. Suppression ends after
 * the timeout or when that key is released, whichever comes first.
 */
export class PostCloseSuppressor {
  private readonly untilByKey = new Map<string, number>();

  suppress(
    keys: string | readonly string[],
    nowMs: number,
    durationMs = MODAL_CLOSE_SUPPRESSION_MS,
  ): void {
    const list = typeof keys === 'string' ? [keys] : keys;
    for (const key of list) {
      this.untilByKey.set(key, nowMs + Math.max(0, durationMs));
    }
  }

  suppressActionKeys(nowMs: number, durationMs = MODAL_CLOSE_SUPPRESSION_MS): void {
    this.suppress(ACTION_KEY_CODES, nowMs, durationMs);
  }

  handleKeyUp(key: string): void {
    this.untilByKey.delete(key);
  }

  isSuppressed(key: string, nowMs: number): boolean {
    const until = this.untilByKey.get(key);
    if (until === undefined) return false;
    if (nowMs >= until) {
      this.untilByKey.delete(key);
      return false;
    }
    return true;
  }

  prune(nowMs: number): void {
    for (const [key, until] of this.untilByKey) {
      if (nowMs >= until) this.untilByKey.delete(key);
    }
  }

  clear(): void {
    this.untilByKey.clear();
  }
}
