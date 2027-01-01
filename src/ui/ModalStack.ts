export type ModalKind =
  | 'dialogue'
  | 'sale'
  | 'inventory'
  | 'supplier'
  | 'charity'
  | 'saveLoad'
  | 'pause'
  | 'cityMap'
  | 'skills'
  | 'channels'
  | 'cityObject'
  | 'bribe'
  | 'policeEncounter'
  | 'jail'
  | 'court';

export interface ModalEntry {
  id: string;
  kind: ModalKind;
  dismissible: boolean;
}

export interface ModalStackFrame<T extends ModalEntry> {
  entry: T;
  previousFocusToken?: string;
}

export interface ModalPopResult<T extends ModalEntry> {
  entry: T;
  previousFocusToken?: string;
}

/**
 * Pure modal stack with focus-token restoration. The active screen/focus
 * manager captures the currently focused control token before pushing and
 * restores the returned token when the modal is popped.
 */
export class ModalStack<T extends ModalEntry = ModalEntry> {
  private readonly frames: Array<ModalStackFrame<T>> = [];

  push(entry: T, previousFocusToken?: string): void {
    this.frames.push({
      entry,
      ...(previousFocusToken !== undefined ? { previousFocusToken } : {}),
    });
  }

  pop(): ModalPopResult<T> | undefined {
    return this.frames.pop();
  }

  replaceTop(entry: T): ModalPopResult<T> | undefined {
    const previous = this.frames[this.frames.length - 1];
    if (!previous) {
      this.push(entry);
      return undefined;
    }
    const preservedPreviousFocus = previous.previousFocusToken;
    this.frames[this.frames.length - 1] = {
      entry,
      ...(preservedPreviousFocus !== undefined
        ? { previousFocusToken: preservedPreviousFocus }
        : {}),
    };
    return {
      entry: previous.entry,
      ...(previous.previousFocusToken !== undefined
        ? { previousFocusToken: previous.previousFocusToken }
        : {}),
    };
  }

  top(): T | undefined {
    return this.frames[this.frames.length - 1]?.entry;
  }

  topFrame(): ModalStackFrame<T> | undefined {
    return this.frames[this.frames.length - 1];
  }

  topKind(): ModalKind | undefined {
    return this.top()?.kind;
  }

  size(): number {
    return this.frames.length;
  }

  isEmpty(): boolean {
    return this.frames.length === 0;
  }

  hasKind(kind: ModalKind): boolean {
    return this.frames.some((frame) => frame.entry.kind === kind);
  }

  clear(): Array<ModalPopResult<T>> {
    const removed: Array<ModalPopResult<T>> = [];
    while (this.frames.length > 0) {
      const frame = this.frames.pop()!;
      removed.push({
        entry: frame.entry,
        ...(frame.previousFocusToken !== undefined
          ? { previousFocusToken: frame.previousFocusToken }
          : {}),
      });
    }
    return removed;
  }
}
