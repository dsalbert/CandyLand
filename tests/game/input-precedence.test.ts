import { describe, expect, it, vi } from 'vitest';
import {
  ACTION_KEY_CODES,
  MODAL_CLOSE_SUPPRESSION_MS,
  PostCloseSuppressor,
  resolveInputAction,
  type InputContext,
} from '@game/input/InputPrecedence';
import {
  HANDLED_KEY_CODES,
  InputMap,
  type InputDocumentTarget,
  type InputDomEvent,
  type InputEventTarget,
} from '@game/input/InputMap';

describe('input precedence table', () => {
  it('routes Escape, P, I/Tab, action keys, and arrows per context', () => {
    const title = (key: string) => resolveInputAction(key, 'title').type;
    expect(title('Escape')).toBe('none');
    expect(title('KeyP')).toBe('none');
    expect(title('KeyI')).toBe('none');
    expect(title('Tab')).toBe('none');
    expect(title('Enter')).toBe('activate');
    expect(title('KeyE')).toBe('activate');
    expect(title('Space')).toBe('activate');
    expect(title('ArrowDown')).toBe('moveFocus');

    const world = (key: string) => resolveInputAction(key, 'world');
    expect(world('Escape')).toEqual({ type: 'openPause', key: 'Escape' });
    expect(world('KeyP')).toEqual({ type: 'openPause', key: 'KeyP' });
    expect(world('KeyI')).toEqual({ type: 'toggleInventory', key: 'KeyI' });
    expect(world('Tab')).toEqual({ type: 'toggleInventory', key: 'Tab' });
    expect(world('Enter')).toEqual({ type: 'worldInteract', key: 'Enter' });
    expect(world('KeyE')).toEqual({ type: 'worldInteract', key: 'KeyE' });
    expect(world('Space')).toEqual({ type: 'worldInteract', key: 'Space' });
    expect(world('ArrowLeft').type).toBe('none');

    for (const context of ['modal', 'policeEncounter', 'jailed', 'court'] as const) {
      expect(resolveInputAction('KeyP', context).type).toBe('none');
      expect(resolveInputAction('KeyI', context).type).toBe('none');
      expect(resolveInputAction('Tab', context).type).toBe('none');
    }
    for (const context of ['modal', 'pause', 'policeEncounter', 'jailed'] as const) {
      expect(resolveInputAction('KeyI', context).type).toBe('none');
      expect(resolveInputAction('Tab', context).type).toBe('none');
    }
    expect(resolveInputAction('Escape', 'modal')).toEqual({
      type: 'closeModal',
      key: 'Escape',
    });
    expect(resolveInputAction('Escape', 'pause')).toEqual({
      type: 'closePause',
      key: 'Escape',
    });
    expect(resolveInputAction('KeyP', 'pause')).toEqual({
      type: 'closePause',
      key: 'KeyP',
    });
    expect(resolveInputAction('Enter', 'modal').type).toBe('activate');
    expect(resolveInputAction('ArrowUp', 'modal').type).toBe('moveFocus');
    expect(resolveInputAction('Enter', 'policeEncounter').type).toBe('activate');
    expect(resolveInputAction('Enter', 'jailed').type).toBe('activate');

    for (const context of ['policeEncounter', 'jailed', 'court'] as const) {
      expect(resolveInputAction('Escape', context).type).toBe('none');
    }
    expect(resolveInputAction('Enter', 'court').type).toBe('activate');
    expect(resolveInputAction('KeyE', 'court').type).toBe('activate');
    expect(resolveInputAction('Space', 'court').type).toBe('activate');
    expect(resolveInputAction('ArrowDown', 'court').type).toBe('moveFocus');
    expect(resolveInputAction('KeyP', 'court').type).toBe('none');
  });

  it('ignores unknown keys', () => {
    const contexts: InputContext[] = [
      'title',
      'world',
      'modal',
      'pause',
      'policeEncounter',
      'jailed',
      'court',
    ];
    for (const context of contexts) {
      expect(resolveInputAction('KeyQ', context).type).toBe('none');
    }
  });
});

describe('post-close input suppression', () => {
  it('suppresses a closing action key for 150 ms or until key-up', () => {
    const suppressor = new PostCloseSuppressor();
    suppressor.suppress('Enter', 1000);
    expect(suppressor.isSuppressed('Enter', 1001)).toBe(true);
    expect(suppressor.isSuppressed('Enter', 1100)).toBe(true);
    expect(suppressor.isSuppressed('Enter', 1150)).toBe(false);
    expect(suppressor.isSuppressed('Space', 1001)).toBe(false);

    suppressor.suppress('Space', 2000);
    expect(suppressor.isSuppressed('Space', 2010)).toBe(true);
    suppressor.handleKeyUp('Space');
    expect(suppressor.isSuppressed('Space', 2011)).toBe(false);
    expect(MODAL_CLOSE_SUPPRESSION_MS).toBe(150);
  });

  it('can suppress all action keys and prunes expired entries', () => {
    const suppressor = new PostCloseSuppressor();
    suppressor.suppressActionKeys(5000);
    for (const key of ACTION_KEY_CODES) {
      expect(suppressor.isSuppressed(key, 5100)).toBe(true);
    }
    suppressor.handleKeyUp('KeyE');
    expect(suppressor.isSuppressed('KeyE', 5100)).toBe(false);
    expect(suppressor.isSuppressed('Enter', 5100)).toBe(true);
    suppressor.prune(5150);
    expect(suppressor.isSuppressed('Enter', 5151)).toBe(false);
  });
});

type Listener = (event: InputDomEvent) => void;

class FakeTarget implements InputEventTarget {
  private readonly listeners = new Map<string, Set<Listener>>();
  addEventListener(type: string, listener: Listener): void {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
  }
  removeEventListener(type: string, listener: Listener): void {
    this.listeners.get(type)?.delete(listener);
  }
  dispatch(type: string, event: InputDomEvent = {}): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      listener(event);
    }
  }
}

class FakeDocument extends FakeTarget implements InputDocumentTarget {
  visibilityState = 'visible';
  hidden = false;
}

describe('InputMap repeat safety after clearing', () => {
  it('does not re-arm held keys from repeat keydowns after blur/visibility/file dialog', () => {
    const windowTarget = new FakeTarget();
    const documentTarget = new FakeDocument();
    const fileDialogTarget = new FakeTarget();
    const input = new InputMap({ windowTarget, documentTarget, fileDialogTarget });

    windowTarget.dispatch('keydown', { code: 'KeyW', preventDefault: vi.fn() });
    expect(input.getMovementInput().up).toBe(true);
    windowTarget.dispatch('blur');
    expect(input.getMovementInput().up).toBe(false);
    const repeatAfterBlur = { code: 'KeyW', repeat: true, preventDefault: vi.fn() };
    windowTarget.dispatch('keydown', repeatAfterBlur);
    expect(repeatAfterBlur.preventDefault).toHaveBeenCalledTimes(1);
    expect(input.getMovementInput().up).toBe(false);
    expect(input.consumePressedKey()).toBeUndefined();

    windowTarget.dispatch('keydown', { code: 'ArrowRight', preventDefault: vi.fn() });
    expect(input.getMovementInput().right).toBe(true);
    documentTarget.visibilityState = 'hidden';
    documentTarget.hidden = true;
    documentTarget.dispatch('visibilitychange');
    expect(input.getMovementInput().right).toBe(false);
    windowTarget.dispatch('keydown', {
      code: 'ArrowRight',
      repeat: true,
      preventDefault: vi.fn(),
    });
    expect(input.getMovementInput().right).toBe(false);

    documentTarget.visibilityState = 'visible';
    documentTarget.hidden = false;
    windowTarget.dispatch('keydown', { code: 'KeyD', preventDefault: vi.fn() });
    expect(input.getMovementInput().right).toBe(true);
    fileDialogTarget.dispatch('candyland:file-dialog-open');
    expect(input.getMovementInput().right).toBe(false);
    windowTarget.dispatch('keydown', {
      code: 'KeyD',
      repeat: true,
      preventDefault: vi.fn(),
    });
    expect(input.getMovementInput().right).toBe(false);

    // A fresh non-repeat press works again.
    windowTarget.dispatch('keydown', { code: 'KeyD', preventDefault: vi.fn() });
    expect(input.getMovementInput().right).toBe(true);
  });
});

describe('InputMap queues and text safety', () => {
  it('queues edge key presses/text, preventDefaults Tab and Backspace, and clears on blur', () => {
    const windowTarget = new FakeTarget();
    const documentTarget = new FakeDocument();
    const fileDialogTarget = new FakeTarget();
    const input = new InputMap({ windowTarget, documentTarget, fileDialogTarget });

    const tabEvent = { code: 'Tab', key: 'Tab', preventDefault: vi.fn() };
    windowTarget.dispatch('keydown', tabEvent);
    expect(tabEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(input.consumePressedKey()).toBe('Tab');
    expect(input.consumePressedKey()).toBeUndefined();

    windowTarget.dispatch('keydown', {
      code: 'KeyE',
      key: 'e',
      preventDefault: vi.fn(),
    });
    expect(input.consumePressedKey()).toBe('KeyE');
    expect(input.consumeTextInput()).toBe('e');

    const backspace = { code: 'Backspace', key: 'Backspace', preventDefault: vi.fn() };
    windowTarget.dispatch('keydown', backspace);
    expect(backspace.preventDefault).toHaveBeenCalledTimes(1);
    expect(input.consumePressedKey()).toBe('Backspace');
    expect(input.consumeTextInput()).toBe('\b');

    windowTarget.dispatch('keyup', { code: 'KeyE' });
    expect(input.consumeReleasedKeys()).toEqual(['KeyE']);
    expect(input.consumeReleasedKeys()).toEqual([]);

    windowTarget.dispatch('keydown', { code: 'KeyA', key: 'a', preventDefault: vi.fn() });
    windowTarget.dispatch('keydown', { code: 'KeyD', key: 'd', preventDefault: vi.fn() });
    expect(input.getMovementInput()).toMatchObject({ left: true, right: true });
    windowTarget.dispatch('blur');
    expect(input.getMovementInput()).toEqual({
      up: false,
      down: false,
      left: false,
      right: false,
    });
    expect(input.consumePressedKey()).toBeUndefined();
    expect(input.consumeTextInput()).toBeUndefined();
    expect(input.consumeReleasedKeys()).toEqual([]);
    expect(HANDLED_KEY_CODES.has('Tab')).toBe(true);
    expect(HANDLED_KEY_CODES.has('Escape')).toBe(true);
  });
});
