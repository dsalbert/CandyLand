import { describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@game/audio/AudioManager';
import type {
  AudioContextLike,
  AudioNodeLike,
  AudioParamLike,
} from '@game/audio/AudioManager';
import type { BrowserVisibility } from '@platform/browser/visibility';

class FakeParam implements AudioParamLike {
  value = 0;
  setValueAtTime = vi.fn((value: number) => {
    this.value = value;
  });
  linearRampToValueAtTime = vi.fn((value: number) => {
    this.value = value;
  });
  exponentialRampToValueAtTime = vi.fn((value: number) => {
    this.value = value;
  });
}

class FakeNode implements AudioNodeLike {
  type = '';
  frequency = new FakeParam();
  gain = new FakeParam();
  connect = vi.fn();
  disconnect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}

class FakeAudioContext implements AudioContextLike {
  state = 'running';
  currentTime = 2;
  destination = { name: 'destination' };
  oscillators: FakeNode[] = [];
  gainNodes: FakeNode[] = [];
  suspendCount = 0;
  resumeCount = 0;
  closeCount = 0;

  createOscillator(): AudioNodeLike {
    const node = new FakeNode();
    this.oscillators.push(node);
    return node;
  }
  createGain(): AudioNodeLike {
    const node = new FakeNode();
    this.gainNodes.push(node);
    return node;
  }
  suspend(): Promise<void> {
    this.suspendCount += 1;
    this.state = 'suspended';
    return Promise.resolve();
  }
  resume(): Promise<void> {
    this.resumeCount += 1;
    this.state = 'running';
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.closeCount += 1;
    this.state = 'closed';
    return Promise.resolve();
  }
}

class FakeVisibility implements BrowserVisibility {
  hidden = false;
  private readonly listeners = new Set<(hidden: boolean) => void>();
  isHidden(): boolean {
    return this.hidden;
  }
  onChange(listener: (hidden: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    for (const listener of [...this.listeners]) listener(hidden);
  }
}

describe('gesture-unlocked AudioManager', () => {
  it('creates no audio context and plays nothing before unlock', () => {
    const createContext = vi.fn(() => new FakeAudioContext());
    const manager = new AudioManager({ createContext });
    expect(manager.isUnlocked()).toBe(false);
    expect(manager.hasContext()).toBe(false);
    manager.playConfirm();
    manager.playCancel();
    manager.playError();
    expect(createContext).not.toHaveBeenCalled();
    expect(manager.isAvailable()).toBe(true);
  });

  it('unlocks on demand and plays synthesized confirm/cancel/error tones', () => {
    const context = new FakeAudioContext();
    const createContext = vi.fn(() => context);
    const manager = new AudioManager({ createContext });
    expect(manager.unlock()).toBe(true);
    expect(manager.isUnlocked()).toBe(true);
    expect(createContext).toHaveBeenCalledTimes(1);
    expect(context.resumeCount).toBe(1);

    manager.playConfirm();
    expect(context.oscillators).toHaveLength(2);
    expect(context.oscillators[0]!.frequency.value).toBe(660);
    expect(context.oscillators[0]!.type).toBe('triangle');
    expect(context.oscillators[0]!.start).toHaveBeenCalledWith(2);
    expect(context.oscillators[0]!.stop).toHaveBeenCalledWith(expect.closeTo(2.055, 10));
    expect(context.oscillators[0]!.connect).toHaveBeenCalledWith(context.gainNodes[0]);
    expect(context.gainNodes[0]!.connect).toHaveBeenCalledWith(context.destination);
    expect(context.oscillators[1]!.frequency.value).toBe(880);
    expect(context.oscillators[1]!.type).toBe('triangle');
    expect(context.oscillators[1]!.start).toHaveBeenCalledWith(expect.closeTo(2.055, 10));
    expect(context.oscillators[1]!.stop).toHaveBeenCalledWith(expect.closeTo(2.15, 10));
    expect(context.gainNodes[0]!.gain.setValueAtTime).toHaveBeenCalledWith(0.0001, 2);
    expect(context.gainNodes[0]!.gain.linearRampToValueAtTime).toHaveBeenCalledWith(
      0.045,
      expect.closeTo(2.006, 10),
    );
    expect(context.gainNodes[0]!.gain.exponentialRampToValueAtTime).toHaveBeenCalledWith(
      0.0001,
      expect.closeTo(2.055, 10),
    );

    manager.playCancel();
    expect(context.oscillators).toHaveLength(4);
    expect(context.oscillators[2]!.frequency.value).toBe(440);
    expect(context.oscillators[2]!.type).toBe('triangle');
    expect(context.oscillators[2]!.start).toHaveBeenCalledWith(2);
    expect(context.oscillators[2]!.stop).toHaveBeenCalledWith(expect.closeTo(2.06, 10));
    expect(context.oscillators[3]!.frequency.value).toBe(330);
    expect(context.oscillators[3]!.type).toBe('triangle');
    expect(context.oscillators[3]!.start).toHaveBeenCalledWith(expect.closeTo(2.06, 10));
    expect(context.oscillators[3]!.stop).toHaveBeenCalledWith(expect.closeTo(2.145, 10));

    manager.playError();
    expect(context.oscillators).toHaveLength(5);
    const errorOscillator = context.oscillators[4]!;
    expect(errorOscillator.frequency.setValueAtTime).toHaveBeenCalledWith(220, 2);
    expect(errorOscillator.type).toBe('square');
    expect(errorOscillator.frequency.exponentialRampToValueAtTime).toHaveBeenCalledWith(
      155,
      expect.closeTo(2.17, 10),
    );
    expect(errorOscillator.start).toHaveBeenCalledWith(2);
    expect(errorOscillator.stop).toHaveBeenCalledWith(expect.closeTo(2.17, 10));
  });

  it('mute silences tones until unmuted', () => {
    const context = new FakeAudioContext();
    const manager = new AudioManager({ createContext: () => context });
    manager.unlock();
    manager.setMuted(true);
    expect(manager.isMuted()).toBe(true);
    manager.playConfirm();
    expect(context.oscillators).toHaveLength(0);
    expect(manager.toggleMute()).toBe(false);
    manager.playConfirm();
    expect(context.oscillators).toHaveLength(2);
    expect(manager.toggleMute()).toBe(true);
    manager.playCancel();
    expect(context.oscillators).toHaveLength(2);
  });

  it('suspends when hidden and resumes when visible', () => {
    const context = new FakeAudioContext();
    const visibility = new FakeVisibility();
    const manager = new AudioManager({
      createContext: () => context,
      visibility,
    });
    manager.unlock();
    expect(context.resumeCount).toBe(1);
    visibility.setHidden(true);
    expect(context.suspendCount).toBe(1);
    expect(context.state).toBe('suspended');
    manager.playConfirm();
    expect(context.oscillators).toHaveLength(0);
    visibility.setHidden(false);
    expect(context.resumeCount).toBe(2);
    expect(context.state).toBe('running');
    manager.playConfirm();
    expect(context.oscillators).toHaveLength(2);
    manager.destroy();
    expect(context.closeCount).toBe(1);
  });

  it('degrades silently when Web Audio is missing or throws', () => {
    const missing = new AudioManager({ createContext: () => null });
    expect(missing.unlock()).toBe(false);
    expect(missing.isAvailable()).toBe(false);
    expect(() => missing.playConfirm()).not.toThrow();

    const throwingFactory = new AudioManager({
      createContext: () => {
        throw new Error('no audio');
      },
    });
    expect(throwingFactory.unlock()).toBe(false);
    expect(throwingFactory.isAvailable()).toBe(false);
    expect(() => throwingFactory.playError()).not.toThrow();

    const brokenContext: AudioContextLike = {
      state: 'running',
      currentTime: 0,
      destination: {},
      createOscillator() {
        throw new Error('broken oscillator');
      },
      createGain() {
        return new FakeNode();
      },
    };
    const broken = new AudioManager({ createContext: () => brokenContext });
    expect(broken.unlock()).toBe(true);
    expect(() => broken.playConfirm()).not.toThrow();
  });
});
