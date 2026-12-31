export type ToastKind = 'info' | 'success' | 'error';

export interface ToastEntry {
  id: number;
  text: string;
  kind: ToastKind;
  durationMs: number;
}

/**
 * Pure toast queue: shows one message at a time without blocking input and
 * rotates queued messages as their timers expire.
 */
export class ToastQueue {
  private readonly pending: ToastEntry[] = [];
  private current: ToastEntry | undefined;
  private remainingMs = 0;
  private nextId = 1;
  private readonly defaultDurationMs: number;

  constructor(defaultDurationMs = 2400) {
    this.defaultDurationMs = defaultDurationMs;
  }

  enqueue(text: string, kind: ToastKind = 'info', durationMs = this.defaultDurationMs): ToastEntry {
    const entry: ToastEntry = {
      id: this.nextId++,
      text,
      kind,
      durationMs,
    };
    this.pending.push(entry);
    if (!this.current) {
      this.current = this.pending.shift();
      this.remainingMs = this.current?.durationMs ?? 0;
    }
    return entry;
  }

  /** Advances timers by deltaMs and returns the currently visible toast. */
  advance(deltaMs: number): ToastEntry | undefined {
    const delta = Number.isFinite(deltaMs) && deltaMs > 0 ? deltaMs : 0;
    if (this.current) {
      this.remainingMs -= delta;
      if (this.remainingMs <= 0) {
        this.current = undefined;
      }
    }
    if (!this.current && this.pending.length > 0) {
      this.current = this.pending.shift();
      this.remainingMs = this.current?.durationMs ?? 0;
    }
    return this.current;
  }

  dismissCurrent(): void {
    this.current = undefined;
    this.remainingMs = 0;
  }

  clear(): void {
    this.pending.length = 0;
    this.current = undefined;
    this.remainingMs = 0;
  }

  get currentToast(): ToastEntry | undefined {
    return this.current;
  }

  get pendingCount(): number {
    return this.pending.length;
  }
}
