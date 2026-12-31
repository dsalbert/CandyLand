import {
  createBrowserVisibility,
  type BrowserVisibility,
} from '@platform/browser/visibility';

export interface AudioParamLike {
  value: number;
  setValueAtTime?(value: number, time: number): void;
  linearRampToValueAtTime?(value: number, time: number): void;
  exponentialRampToValueAtTime?(value: number, time: number): void;
}

export interface AudioNodeLike {
  connect?(destination: AudioNodeLike | unknown): void;
  disconnect?(): void;
  start?(time?: number): void;
  stop?(time?: number): void;
  type?: string;
  frequency?: AudioParamLike;
  gain?: AudioParamLike;
}

export interface AudioContextLike {
  state?: string;
  currentTime?: number;
  destination?: unknown;
  createOscillator?(): AudioNodeLike;
  createGain?(): AudioNodeLike;
  resume?(): Promise<void> | void;
  suspend?(): Promise<void> | void;
  close?(): Promise<void> | void;
}

export type AudioTone = 'confirm' | 'cancel' | 'error';

export interface AudioManagerOptions {
  createContext?: () => AudioContextLike | null;
  visibility?: BrowserVisibility;
  now?: () => number;
}

interface ToneSpec {
  frequency: number;
  durationSeconds: number;
  gain: number;
  wave: OscillatorTypeLike;
}

type OscillatorTypeLike = 'sine' | 'square' | 'triangle' | 'sawtooth';

const TONES: Readonly<Record<AudioTone, ToneSpec>> = {
  confirm: { frequency: 660, durationSeconds: 0.08, gain: 0.08, wave: 'square' },
  cancel: { frequency: 330, durationSeconds: 0.09, gain: 0.06, wave: 'triangle' },
  error: { frequency: 170, durationSeconds: 0.18, gain: 0.09, wave: 'sawtooth' },
};

function defaultCreateContext(): AudioContextLike | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = scope.AudioContext ?? scope.webkitAudioContext;
  if (!Ctor) return null;
  return new Ctor();
}

/**
 * Minimal gesture-unlocked Web Audio feedback manager.
 *
 * - No AudioContext is constructed until `unlock()` is called from the title
 *   screen's first trusted user gesture.
 * - Tones are synthesized in code (no audio assets required).
 * - Unsupported / throwing Web Audio environments degrade silently.
 */
export class AudioManager {
  private readonly factory: () => AudioContextLike | null;
  private readonly visibility: BrowserVisibility | undefined;
  private readonly now: () => number;
  private context: AudioContextLike | undefined;
  private unlocked = false;
  private available = true;
  private muted = false;
  private hidden = false;
  private readonly unsubscribeVisibility: (() => void) | undefined;

  constructor(options: AudioManagerOptions = {}) {
    this.factory = options.createContext ?? defaultCreateContext;
    this.visibility =
      options.visibility ??
      (typeof document !== 'undefined' ? createBrowserVisibility() : undefined);
    this.now =
      options.now ??
      (() =>
        typeof performance !== 'undefined' && typeof performance.now === 'function'
          ? performance.now()
          : Date.now());
    if (this.visibility) {
      this.hidden = this.visibility.isHidden();
      this.unsubscribeVisibility = this.visibility.onChange((hidden) => {
        this.handleVisibilityChange(hidden);
      });
    }
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  isMuted(): boolean {
    return this.muted;
  }

  isAvailable(): boolean {
    return this.available;
  }

  hasContext(): boolean {
    return this.context !== undefined;
  }

  /**
   * Creates/resumes the AudioContext. Call only from the title screen's first
   * trusted pointer/key handler. Returns true when audio is ready.
   */
  unlock(): boolean {
    if (this.unlocked && this.context) return true;
    if (!this.available) return false;
    try {
      const context = this.context ?? this.factory();
      if (!context) {
        this.available = false;
        return false;
      }
      this.context = context;
      this.unlocked = true;
      if (!this.hidden) {
        try {
          const resumed = context.resume?.();
          if (resumed && typeof (resumed as Promise<void>).catch === 'function') {
            (resumed as Promise<void>).catch(() => {});
          }
        } catch {
          // A context that cannot resume still degrades silently.
        }
      }
      return true;
    } catch {
      this.available = false;
      this.context = undefined;
      this.unlocked = false;
      return false;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  playConfirm(): void {
    this.playTone('confirm');
  }

  playCancel(): void {
    this.playTone('cancel');
  }

  playError(): void {
    this.playTone('error');
  }

  playTone(tone: AudioTone): void {
    if (!this.unlocked || this.muted || this.hidden || !this.available) return;
    const context = this.context;
    if (!context || context.state === 'closed') {
      return;
    }
    try {
      const oscillator = context.createOscillator?.();
      const gainNode = context.createGain?.();
      if (!oscillator || !gainNode) return;
      const spec = TONES[tone];
      const startTime = context.currentTime ?? this.now() / 1000;
      const endTime = startTime + spec.durationSeconds;
      if (oscillator.frequency) {
        oscillator.frequency.value = spec.frequency;
        oscillator.frequency.setValueAtTime?.(spec.frequency, startTime);
      }
      oscillator.type = spec.wave;
      if (gainNode.gain) {
        gainNode.gain.value = spec.gain;
        gainNode.gain.setValueAtTime?.(spec.gain, startTime);
        gainNode.gain.exponentialRampToValueAtTime?.(
          0.0001,
          Math.max(startTime + 0.001, endTime),
        );
      }
      oscillator.connect?.(gainNode);
      gainNode.connect?.(context.destination);
      oscillator.start?.(startTime);
      oscillator.stop?.(endTime);
    } catch {
      // Silent degradation: audio must never break gameplay.
    }
  }

  suspend(): void {
    const context = this.context;
    if (!context) return;
    try {
      const result = context.suspend?.();
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  resume(): void {
    const context = this.context;
    if (!context || this.hidden || !this.unlocked) return;
    try {
      const result = context.resume?.();
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => {});
      }
    } catch {
      // ignore
    }
  }

  handleVisibilityChange(hidden: boolean): void {
    this.hidden = hidden;
    if (hidden) {
      this.suspend();
    } else {
      this.resume();
    }
  }

  destroy(): void {
    this.unsubscribeVisibility?.();
    const context = this.context;
    this.context = undefined;
    this.unlocked = false;
    try {
      const result = context?.close?.();
      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch(() => {});
      }
    } catch {
      // ignore
    }
  }
}
