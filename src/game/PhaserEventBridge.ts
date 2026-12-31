import type { GameEvent } from '@core/events/GameEvent';
import type { GameStore } from './GameStore';
import type { InteractionActivation } from './world/InteractionController';

export interface EventEmitterLike {
  emit(event: string, ...args: unknown[]): unknown;
}

export const BRIDGE_EVENT_NAMES = {
  CORE_EVENT: 'candyland:core-event',
  CORE_EVENT_PREFIX: 'candyland:core:',
  INTERACTION_ACTIVATED: 'candyland:interaction-activated',
  INTERACTION_ACTIVATED_PREFIX: 'candyland:interaction:',
  INPUT_BLOCKED_CHANGED: 'candyland:input-blocked-changed',
  PROMPT_CHANGED: 'candyland:prompt-changed',
} as const;

/**
 * Forwards core domain events and interaction activations into Phaser scene
 * events (or any compatible event emitter) for the UI layer to consume.
 */
export class PhaserEventBridge {
  private readonly events: EventEmitterLike;
  private inputBlocked = false;

  constructor(events: EventEmitterLike) {
    this.events = events;
  }

  emitCoreEvent(event: GameEvent): void {
    this.events.emit(BRIDGE_EVENT_NAMES.CORE_EVENT, event);
    this.events.emit(
      `${BRIDGE_EVENT_NAMES.CORE_EVENT_PREFIX}${event.type}`,
      event,
    );
  }

  emitInteractionActivated(activation: InteractionActivation): void {
    this.events.emit(BRIDGE_EVENT_NAMES.INTERACTION_ACTIVATED, activation);
    this.events.emit(
      `${BRIDGE_EVENT_NAMES.INTERACTION_ACTIVATED_PREFIX}${activation.targetType}`,
      activation,
    );
  }

  connectStore(store: Pick<GameStore, 'onEvent'>): () => void {
    return store.onEvent((event) => {
      this.emitCoreEvent(event);
    });
  }

  createInteractionHandler(): (activation: InteractionActivation) => void {
    return (activation) => {
      this.emitInteractionActivated(activation);
    };
  }

  emitPromptChanged(text: string): void {
    this.events.emit(BRIDGE_EVENT_NAMES.PROMPT_CHANGED, text);
  }

  isInputBlocked(): boolean {
    return this.inputBlocked;
  }

  setInputBlocked(blocked: boolean): void {
    if (this.inputBlocked === blocked) return;
    this.inputBlocked = blocked;
    this.events.emit(BRIDGE_EVENT_NAMES.INPUT_BLOCKED_CHANGED, blocked);
  }
}
