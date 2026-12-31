import type { Command, FrameSyncCommand } from '@core/commands/Command';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { CommandResult } from '@core/engine/CommandResult';
import type { GameEvent } from '@core/events/GameEvent';
import type {
  GameSession,
  LoadSessionResult,
  NewGameSessionResult,
  SaveSessionResult,
} from '@core/session/GameSession';
import type { GameState } from '@core/state/GameState';
import type { SaveEnvelope, SaveSlotId } from '@core/state/SaveEnvelope';
import type { SaveSlotMetadata } from '@core/save/SaveSlotMetadata';
import type { Facing } from '@core/types/common';

export type StoreListener = (state: GameState, previous: GameState) => void;
export type Selector<T> = (state: GameState) => T;
export type SelectorListener<T> = (value: T, previous: T) => void;
export type EqualityFn<T> = (a: T, b: T) => boolean;

export interface GameStoreDependencies {
  session: GameSession;
  content: ContentRegistry;
}

export interface PlayerTransformSnapshot {
  x: number;
  y: number;
  facing: Facing;
}

interface SelectorSubscription {
  selector: Selector<unknown>;
  listener: SelectorListener<unknown>;
  equals: EqualityFn<unknown>;
  lastValue: unknown;
  active: boolean;
}

/** Shallow equality for HUD/view-model selectors. */
export function shallowEqual<T>(a: T, b: T): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) {
    return false;
  }
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) {
      return false;
    }
    return a.every((value, index) => Object.is(value, b[index]));
  }
  const aRecord = a as Record<string, unknown>;
  const bRecord = b as Record<string, unknown>;
  const aKeys = Object.keys(aRecord);
  const bKeys = Object.keys(bRecord);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (
      !Object.prototype.hasOwnProperty.call(bRecord, key) ||
      !Object.is(aRecord[key], bRecord[key])
    ) {
      return false;
    }
  }
  return true;
}

function isFrameSyncCommand(command: Command): command is FrameSyncCommand {
  return (
    command.type === 'SYNC_PLAYER_TRANSFORM' ||
    command.type === 'SET_PLAYER_FACING'
  );
}

/**
 * Presentation-facing state facade. Owns selector subscriptions, frame-sync
 * transform buffering, and event forwarding without mutating state directly.
 */
export class GameStore {
  private readonly session: GameSession;
  private readonly content: ContentRegistry;
  private state: GameState | undefined;
  private readonly stateListeners = new Set<StoreListener>();
  private readonly selectorSubscriptions = new Set<SelectorSubscription>();
  private readonly eventListeners = new Set<(event: GameEvent) => void>();
  private pendingTransform: PlayerTransformSnapshot | undefined;

  constructor(dependencies: GameStoreDependencies) {
    this.session = dependencies.session;
    this.content = dependencies.content;
    if (this.session.hasActiveSession()) {
      this.state = this.session.getState();
    }
  }

  getContent(): ContentRegistry {
    return this.content;
  }

  hasActiveSession(): boolean {
    return this.state !== undefined || this.session.hasActiveSession();
  }

  getState(): GameState {
    if (!this.state) {
      if (!this.session.hasActiveSession()) {
        throw new Error('GameStore has no active game session.');
      }
      this.state = this.session.getState();
    }
    return this.state;
  }

  subscribe(listener: StoreListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  select<T>(
    selector: Selector<T>,
    listener: SelectorListener<T>,
    equals: EqualityFn<T> = Object.is,
  ): () => void {
    const subscription: SelectorSubscription = {
      selector: selector as Selector<unknown>,
      listener: listener as SelectorListener<unknown>,
      equals: equals as EqualityFn<unknown>,
      lastValue: selector(this.getState()),
      active: true,
    };
    this.selectorSubscriptions.add(subscription);
    return () => {
      subscription.active = false;
      this.selectorSubscriptions.delete(subscription);
    };
  }

  onEvent(listener: (event: GameEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => {
      this.eventListeners.delete(listener);
    };
  }

  newGame(seed: string): NewGameSessionResult {
    const result = this.session.newGame(seed);
    this.pendingTransform = undefined;
    this.applyState(result.state);
    this.emitEvents(result.events);
    return result;
  }

  dispatch(command: Command): Promise<CommandResult> {
    if (isFrameSyncCommand(command)) {
      return Promise.resolve(this.dispatchFrameSync(command));
    }

    this.getState();
    const pendingResult = this.session.dispatch(command);
    // GameSession applies pure transitions synchronously before any autosave await.
    if (this.session.hasActiveSession()) {
      const immediateState = this.session.getState();
      if (immediateState !== this.state) {
        this.applyState(immediateState);
      }
    }
    return pendingResult.then((result) => {
      if (!result.error && this.session.hasActiveSession()) {
        const latestState = this.session.getState();
        if (latestState !== this.state) {
          this.applyState(latestState);
        }
        this.emitEvents(result.events);
      }
      return result;
    });
  }

  dispatchFrameSync(command: FrameSyncCommand): CommandResult {
    this.getState();
    const result = this.session.dispatchFrameSync(command);
    if (!result.error) {
      if (command.type === 'SYNC_PLAYER_TRANSFORM') {
        this.pendingTransform = {
          x: command.x,
          y: command.y,
          facing: command.facing,
        };
      } else if (this.pendingTransform) {
        this.pendingTransform = {
          ...this.pendingTransform,
          facing: command.facing,
        };
      }
      this.applyState(result.state);
    }
    return result;
  }

  queuePlayerTransform(transform: PlayerTransformSnapshot): void {
    if (!Number.isFinite(transform.x) || !Number.isFinite(transform.y)) {
      throw new Error('Player transform coordinates must be finite.');
    }
    this.pendingTransform = {
      x: transform.x,
      y: transform.y,
      facing: transform.facing,
    };
  }

  setTransientPlayerTransform(transform: PlayerTransformSnapshot): void {
    this.queuePlayerTransform(transform);
  }

  setPlayerFacing(facing: Facing): void {
    if (this.pendingTransform) {
      this.pendingTransform = { ...this.pendingTransform, facing };
    }
    const currentFacing = this.getState().player.facing;
    if (currentFacing === facing) return;
    this.dispatchFrameSync({ type: 'SET_PLAYER_FACING', facing });
  }

  syncPlayerTransform(transform: PlayerTransformSnapshot): void {
    this.pendingTransform = undefined;
    const player = this.getState().player;
    if (
      player.x === transform.x &&
      player.y === transform.y &&
      player.facing === transform.facing
    ) {
      return;
    }
    this.dispatchFrameSync({
      type: 'SYNC_PLAYER_TRANSFORM',
      x: transform.x,
      y: transform.y,
      facing: transform.facing,
    });
  }

  /**
   * Synchronously commits the latest transient world-pixel position/facing into
   * simulation state before interaction, pause, save, or scene shutdown.
   */
  flushPlayerTransform(): void {
    const pending = this.pendingTransform;
    if (!pending) return;
    const player = this.getState().player;
    if (
      player.x === pending.x &&
      player.y === pending.y &&
      player.facing === pending.facing
    ) {
      this.pendingTransform = undefined;
      return;
    }
    const result = this.session.dispatchFrameSync({
      type: 'SYNC_PLAYER_TRANSFORM',
      x: pending.x,
      y: pending.y,
      facing: pending.facing,
    });
    this.pendingTransform = undefined;
    if (!result.error) {
      this.applyState(result.state);
    }
  }

  enterPause(): void {
    this.flushPlayerTransform();
  }

  async save(slotId: SaveSlotId): Promise<SaveSessionResult> {
    this.flushPlayerTransform();
    const result = await this.session.save(slotId);
    this.emitEvents(result.events);
    return result;
  }

  exportActiveSession(): string {
    this.flushPlayerTransform();
    return this.session.exportActiveSession();
  }

  async load(slotId: SaveSlotId): Promise<LoadSessionResult> {
    const result = await this.session.load(slotId);
    this.pendingTransform = undefined;
    this.applyState(result.state);
    this.emitEvents(result.events);
    return result;
  }

  async continue(): Promise<LoadSessionResult | null> {
    const result = await this.session.continue();
    if (!result) return null;
    this.pendingTransform = undefined;
    this.applyState(result.state);
    this.emitEvents(result.events);
    return result;
  }

  async deleteSave(slotId: SaveSlotId): Promise<void> {
    await this.session.deleteSave(slotId);
  }

  async exportSave(slotId: SaveSlotId): Promise<string> {
    return this.session.exportSave(slotId);
  }

  async importSave(
    jsonText: string,
    targetSlotId: SaveSlotId,
  ): Promise<SaveEnvelope> {
    return this.session.importSave(jsonText, targetSlotId);
  }

  async listSlots(): Promise<SaveSlotMetadata[]> {
    return this.session.listSlots();
  }

  recordPlaytime(activeVisibleMs: number): void {
    if (this.session.hasActiveSession()) {
      this.session.recordPlaytime(activeVisibleMs);
    }
  }

  getPlaytimeMs(): number {
    return this.session.getPlaytimeMs();
  }

  getLastAutosaveError(): unknown {
    return this.session.getLastAutosaveError();
  }

  canSave(): boolean {
    return this.session.canSave();
  }

  private applyState(nextState: GameState): void {
    const previous = this.state;
    if (previous === nextState) return;
    this.state = nextState;
    if (!previous) return;

    for (const listener of [...this.stateListeners]) {
      listener(nextState, previous);
    }
    for (const subscription of [...this.selectorSubscriptions]) {
      if (!subscription.active) continue;
      const nextValue = subscription.selector(nextState);
      if (!subscription.equals(nextValue, subscription.lastValue)) {
        const previousValue = subscription.lastValue;
        subscription.lastValue = nextValue;
        subscription.listener(nextValue, previousValue);
      }
    }
  }

  private emitEvents(events: readonly GameEvent[]): void {
    for (const event of events) {
      for (const listener of [...this.eventListeners]) {
        listener(event);
      }
    }
  }
}
