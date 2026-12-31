import { describe, expect, it, vi } from 'vitest';
import {
  FILE_DIALOG_OPEN_EVENT,
  HANDLED_KEY_CODES,
  InputMap,
  type InputDocumentTarget,
  type InputDomEvent,
  type InputEventTarget,
} from '@game/input/InputMap';

type Listener = (event: InputDomEvent) => void;

class FakeEventTarget implements InputEventTarget {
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

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

class FakeDocumentTarget extends FakeEventTarget implements InputDocumentTarget {
  visibilityState: string = 'visible';
  hidden = false;
}

function createHarness() {
  const windowTarget = new FakeEventTarget();
  const documentTarget = new FakeDocumentTarget();
  const fileDialogTarget = new FakeEventTarget();
  const input = new InputMap({ windowTarget, documentTarget, fileDialogTarget });
  return { windowTarget, documentTarget, fileDialogTarget, input };
}

describe('world InputMap', () => {
  it('maps WASD and arrows to movement and preventDefaults handled keys', () => {
    const { windowTarget, input } = createHarness();
    const rightEvent = { code: 'KeyD', preventDefault: vi.fn() };
    windowTarget.dispatch('keydown', rightEvent);
    expect(rightEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(input.getMovementInput()).toEqual({
      up: false,
      down: false,
      left: false,
      right: true,
    });

    const upEvent = { code: 'ArrowUp', preventDefault: vi.fn() };
    windowTarget.dispatch('keydown', upEvent);
    expect(upEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(input.getMovementInput().up).toBe(true);

    const wEvent = { code: 'KeyW', preventDefault: vi.fn() };
    windowTarget.dispatch('keydown', wEvent);
    expect(input.getMovementInput().up).toBe(true);

    windowTarget.dispatch('keyup', { code: 'KeyD' });
    windowTarget.dispatch('keyup', { code: 'ArrowUp' });
    windowTarget.dispatch('keyup', { code: 'KeyW' });
    expect(input.getMovementInput().right).toBe(false);
    expect(input.getMovementInput().up).toBe(false);

    const unhandled = { code: 'KeyQ', preventDefault: vi.fn() };
    windowTarget.dispatch('keydown', unhandled);
    expect(unhandled.preventDefault).not.toHaveBeenCalled();
    expect(HANDLED_KEY_CODES.has('KeyQ')).toBe(false);
  });

  it('edge-triggers Interact on first press and ignores repeats/held keys', () => {
    const { windowTarget, input } = createHarness();
    windowTarget.dispatch('keydown', { code: 'KeyE', preventDefault: vi.fn() });
    expect(input.consumeInteract()).toBe(true);
    expect(input.consumeInteract()).toBe(false);

    windowTarget.dispatch('keydown', {
      code: 'KeyE',
      repeat: true,
      preventDefault: vi.fn(),
    });
    expect(input.consumeInteract()).toBe(false);

    windowTarget.dispatch('keyup', { code: 'KeyE' });
    windowTarget.dispatch('keydown', { code: 'Space', preventDefault: vi.fn() });
    expect(input.consumeInteract()).toBe(true);
    windowTarget.dispatch('keyup', { code: 'Space' });
    windowTarget.dispatch('keydown', { code: 'Enter', preventDefault: vi.fn() });
    expect(input.consumeInteract()).toBe(true);
  });

  it('clears held keys on window blur, hidden visibility, and file-dialog open', () => {
    const { windowTarget, documentTarget, fileDialogTarget, input } = createHarness();
    windowTarget.dispatch('keydown', { code: 'KeyA', preventDefault: vi.fn() });
    windowTarget.dispatch('keydown', { code: 'ArrowDown', preventDefault: vi.fn() });
    expect(input.getMovementInput()).toMatchObject({ left: true, down: true });

    windowTarget.dispatch('blur');
    expect(input.getMovementInput()).toEqual({
      up: false,
      down: false,
      left: false,
      right: false,
    });

    windowTarget.dispatch('keydown', { code: 'KeyW', preventDefault: vi.fn() });
    expect(input.getMovementInput().up).toBe(true);
    documentTarget.visibilityState = 'visible';
    documentTarget.dispatch('visibilitychange');
    expect(input.getMovementInput().up).toBe(true);
    documentTarget.visibilityState = 'hidden';
    documentTarget.hidden = true;
    documentTarget.dispatch('visibilitychange');
    expect(input.getMovementInput().up).toBe(false);

    windowTarget.dispatch('keydown', { code: 'KeyD', preventDefault: vi.fn() });
    windowTarget.dispatch('keydown', { code: 'KeyE', preventDefault: vi.fn() });
    expect(input.getMovementInput().right).toBe(true);
    fileDialogTarget.dispatch(FILE_DIALOG_OPEN_EVENT);
    expect(input.getMovementInput().right).toBe(false);
    expect(input.consumeInteract()).toBe(false);

    windowTarget.dispatch('keydown', { code: 'KeyS', preventDefault: vi.fn() });
    input.notifyFileDialogOpen();
    expect(input.getMovementInput().down).toBe(false);
  });

  it('removes all listeners on destroy', () => {
    const { windowTarget, documentTarget, fileDialogTarget, input } = createHarness();
    expect(windowTarget.listenerCount('keydown')).toBe(1);
    expect(windowTarget.listenerCount('blur')).toBe(1);
    expect(documentTarget.listenerCount('visibilitychange')).toBe(1);
    expect(fileDialogTarget.listenerCount(FILE_DIALOG_OPEN_EVENT)).toBe(1);
    input.destroy();
    expect(windowTarget.listenerCount('keydown')).toBe(0);
    expect(windowTarget.listenerCount('blur')).toBe(0);
    expect(documentTarget.listenerCount('visibilitychange')).toBe(0);
    expect(fileDialogTarget.listenerCount(FILE_DIALOG_OPEN_EVENT)).toBe(0);
  });
});
