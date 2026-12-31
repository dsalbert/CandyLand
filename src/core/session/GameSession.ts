import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { Clock } from '@core/ports/Clock';
import type { IdGenerator } from '@core/ports/IdGenerator';
import type { SaveStorage } from '@core/ports/SaveStorage';
import type { Command, FrameSyncCommand } from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import { shouldAutosave, canSave } from '@core/engine/save-eligibility';
import { transition } from '@core/engine/transition';
import type { GameEvent } from '@core/events/GameEvent';
import { SaveManager } from '@core/save/SaveManager';
import type { MigrationRegistry } from '@core/save/migrations/migration-registry';
import { SaveError } from '@core/save/errors';
import { carryForwardPlaytime } from '@core/save/playtime';
import type { GameState } from '@core/state/GameState';
import type { SaveEnvelope, SaveSlotId } from '@core/state/SaveEnvelope';
import { isManualSlotId } from '@core/state/SaveEnvelope';
import { createInitialState } from '@core/state/initial-state';

export interface GameSessionDependencies {
  content: ContentRegistry;
  storage: SaveStorage;
  clock: Clock;
  idGenerator: IdGenerator;
  migrationRegistry?: MigrationRegistry;
}

export interface NewGameSessionResult {
  state: GameState;
  events: GameEvent[];
}

export interface SaveSessionResult {
  envelope: SaveEnvelope;
  events: GameEvent[];
}

export interface LoadSessionResult {
  slotId: SaveSlotId;
  state: GameState;
  envelope: SaveEnvelope;
  events: GameEvent[];
  notifications: GameEvent[];
}

export class GameSession {
  private readonly content: ContentRegistry;
  private readonly saveManager: SaveManager;
  private state: GameState | undefined;
  private playtimeMs = 0;
  private currentSlotId: SaveSlotId | undefined;
  private lastAutosaveError: unknown;

  constructor(dependencies: GameSessionDependencies) {
    this.content = dependencies.content;
    this.saveManager = new SaveManager({
      storage: dependencies.storage,
      clock: dependencies.clock,
      idGenerator: dependencies.idGenerator,
      content: dependencies.content,
      ...(dependencies.migrationRegistry
        ? { migrationRegistry: dependencies.migrationRegistry }
        : {}),
    });
  }

  newGame(seed: string): NewGameSessionResult {
    const state = createInitialState(seed, this.content);
    this.state = state;
    this.playtimeMs = 0;
    this.currentSlotId = undefined;
    this.lastAutosaveError = undefined;
    const events: GameEvent[] = [
      { type: 'GameStarted', gameId: state.gameId, seed },
    ];
    return { state, events };
  }

  hasActiveSession(): boolean {
    return this.state !== undefined;
  }

  getState(): GameState {
    if (!this.state) {
      throw new SaveError('no-active-session', 'No active game session.');
    }
    return this.state;
  }

  getPlaytimeMs(): number {
    return this.playtimeMs;
  }

  getLastAutosaveError(): unknown {
    return this.lastAutosaveError;
  }

  canSave(): boolean {
    return this.state !== undefined && canSave(this.state);
  }

  recordPlaytime(activeVisibleMs: number): void {
    this.playtimeMs = carryForwardPlaytime(this.playtimeMs, activeVisibleMs);
  }

  addPlaytime(activeVisibleMs: number): void {
    this.recordPlaytime(activeVisibleMs);
  }

  async dispatch(command: Command): Promise<CommandResult> {
    const previous = this.getState();
    const result = transition(previous, command, { content: this.content });
    if (result.error) {
      return result;
    }
    this.state = result.state;
    if (shouldAutosave(previous, result, command)) {
      try {
        await this.saveManager.autosave(result.state, {
          playtimeMs: this.playtimeMs,
        });
        this.lastAutosaveError = undefined;
      } catch (error) {
        // Storage failure must not block unsaved play; the game remains usable.
        this.lastAutosaveError = error;
      }
    }
    return result;
  }

  /**
   * Synchronously applies a frame-sync command (player transform/facing).
   * Frame sync never advances time, consumes RNG, emits events, or autosaves.
   */
  dispatchFrameSync(command: FrameSyncCommand): CommandResult {
    const previous = this.getState();
    const result = transition(previous, command, { content: this.content });
    if (!result.error) {
      this.state = result.state;
    }
    return result;
  }

  async save(slotId: SaveSlotId): Promise<SaveSessionResult> {
    const state = this.getState();
    const envelope = await this.saveManager.save(slotId, state, {
      playtimeMs: this.playtimeMs,
    });
    this.currentSlotId = slotId;
    return {
      envelope,
      events: [
        {
          type: 'GameSaved',
          slotId,
          saveId: envelope.saveId,
        },
      ],
    };
  }

  async autosaveNow(): Promise<SaveEnvelope> {
    const state = this.getState();
    return this.saveManager.autosave(state, { playtimeMs: this.playtimeMs });
  }

  async load(slotId: SaveSlotId): Promise<LoadSessionResult> {
    const loaded = await this.saveManager.load(slotId);
    return this.applyLoaded(loaded);
  }

  async continue(): Promise<LoadSessionResult | null> {
    const loaded = await this.saveManager.continue();
    if (!loaded) return null;
    return this.applyLoaded(loaded);
  }

  async deleteSave(slotId: SaveSlotId): Promise<void> {
    await this.saveManager.deleteSlot(slotId);
  }

  async exportSave(slotId: SaveSlotId): Promise<string> {
    return this.saveManager.exportSlot(slotId);
  }

  async importSave(
    jsonText: string,
    targetSlotId: SaveSlotId,
  ): Promise<SaveEnvelope> {
    return this.saveManager.importSave(jsonText, targetSlotId);
  }

  exportActiveSession(): string {
    const state = this.getState();
    const slotId =
      this.currentSlotId && isManualSlotId(this.currentSlotId)
        ? this.currentSlotId
        : 'slot-1';
    return this.saveManager.exportActiveSession(state, {
      slotId,
      playtimeMs: this.playtimeMs,
    });
  }

  async listSlots() {
    return this.saveManager.listSlots();
  }

  private applyLoaded(loaded: {
    slotId: SaveSlotId;
    envelope: SaveEnvelope;
    state: GameState;
    notifications: GameEvent[];
  }): LoadSessionResult {
    this.state = loaded.state;
    this.playtimeMs = loaded.envelope.playtimeMs;
    this.currentSlotId = loaded.slotId;
    this.lastAutosaveError = undefined;
    const loadedEvent: GameEvent = {
      type: 'GameLoaded',
      slotId: loaded.slotId,
      saveId: loaded.envelope.saveId,
      contentVersion: loaded.envelope.contentVersion,
    };
    const events: GameEvent[] = [loadedEvent, ...loaded.notifications];
    return {
      slotId: loaded.slotId,
      state: loaded.state,
      envelope: loaded.envelope,
      events,
      notifications: loaded.notifications,
    };
  }
}
