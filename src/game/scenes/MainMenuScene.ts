import Phaser from 'phaser';
import { SaveStorageError } from '@core/save/errors';
import { downloadJsonFile } from '@platform/browser/download-file';
import { getGameContext, type GameContext } from '../gameContext';
import { resolveInputAction } from '../input/InputPrecedence';
import { MainMenuScreen } from '@ui/screens/MainMenuScreen';
import { SaveLoadScreen } from '@ui/screens/SaveLoadScreen';

export class MainMenuScene extends Phaser.Scene {
  private context!: GameContext;
  private titleScreen!: MainMenuScreen;
  private overlay: SaveLoadScreen | undefined;
  private overlayFocusToken: string | undefined;
  private transitioning = false;
  private readonly onWindowGesture = (): void => {
    this.context?.audio.unlock();
  };

  constructor() {
    super({ key: 'MainMenuScene' });
  }

  create(): void {
    this.context = getGameContext(this.registry);
    this.transitioning = false;
    this.overlay = undefined;
    this.overlayFocusToken = undefined;
    this.context.worldInput.setBlocked(true);

    this.titleScreen = new MainMenuScreen(this, {
      defaultSeed: this.context.defaultSeed,
      devMode: import.meta.env.DEV === true,
      onNewGame: (seed) => this.startNewGame(seed),
      onContinue: () => {
        this.unlockAudio();
        void this.continueLatest();
      },
      onLoadGame: () => {
        this.unlockAudio();
        this.openLoadOverlay();
      },
    });

    // Any first pointer/key gesture on the title screen unlocks audio.
    this.input.on('pointerdown', this.unlockAudio);
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onWindowGesture);
      window.addEventListener('pointerdown', this.onWindowGesture);
    }
    this.events.once('shutdown', this.handleShutdown);

    void this.refreshSaveInfo();
  }

  private readonly unlockAudio = (): void => {
    this.context.audio.unlock();
  };

  private handleShutdown = (): void => {
    this.input.off('pointerdown', this.unlockAudio);
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onWindowGesture);
      window.removeEventListener('pointerdown', this.onWindowGesture);
    }
    this.titleScreen?.destroy();
    this.overlay?.destroy();
    this.overlay = undefined;
  };

  private startNewGame(seed: string): void {
    if (this.transitioning) return;
    this.unlockAudio();
    this.context.store.newGame(seed);
    this.context.audio.playConfirm();
    this.enterWorld();
  }

  private enterWorld(): void {
    this.transitioning = true;
    this.context.inputMap.clearHeldKeys();
    this.scene.start('WorldScene');
  }

  private async refreshSaveInfo(): Promise<void> {
    if (this.transitioning) return;
    try {
      const slots = await this.context.store.listSlots();
      if (this.transitioning || !this.scene.isActive()) return;
      this.titleScreen.setSaveStatus({ slots });
    } catch (error) {
      if (this.transitioning || !this.scene.isActive()) return;
      const message = error instanceof Error ? error.message : String(error);
      if (error instanceof SaveStorageError && error.code === 'unavailable') {
        this.titleScreen.setSaveStatus({
          storageUnavailable: true,
          errorMessage: message,
        });
      } else {
        this.titleScreen.setSaveStatus({ errorMessage: message });
      }
    }
  }

  private async continueLatest(): Promise<void> {
    if (this.transitioning || this.overlay) return;
    this.titleScreen.setSaveStatus({ message: 'Loading latest save...' });
    try {
      const result = await this.context.store.continue();
      if (this.transitioning || !this.scene.isActive()) return;
      if (!result) {
        this.titleScreen.setSaveStatus({
          message: 'No valid saves found. Start a new game.',
        });
        return;
      }
      this.context.audio.playConfirm();
      this.enterWorld();
    } catch (error) {
      if (this.transitioning || !this.scene.isActive()) return;
      const message = error instanceof Error ? error.message : String(error);
      this.titleScreen.setSaveStatus({
        storageUnavailable:
          error instanceof SaveStorageError && error.code === 'unavailable',
        errorMessage: message,
      });
    }
  }

  private openLoadOverlay(): void {
    if (this.overlay || this.transitioning) return;
    this.titleScreen.setPointerEnabled(false);
    this.overlayFocusToken = this.titleScreen.getFocusToken();
    this.overlay = new SaveLoadScreen(this, {
      filePicker: this.context.filePicker,
      downloadJson: downloadJsonFile,
      listSlots: () => this.context.store.listSlots(),
      saveSlot: (slotId) => this.context.store.save(slotId),
      loadSlot: (slotId) => this.context.store.load(slotId),
      deleteSlot: (slotId) => this.context.store.deleteSave(slotId),
      exportSlot: (slotId) => this.context.store.exportSave(slotId),
      importSlot: (json, slotId) => this.context.store.importSave(json, slotId),
      exportActiveSession: () => this.context.store.exportActiveSession(),
      canSave: () => this.context.store.canSave(),
      hasActiveSession: () => this.context.store.hasActiveSession(),
      allowSave: false,
      onClose: () => this.closeOverlay(),
      onLoaded: () => this.handleLoaded(),
      onContinueLatest: async () => {
        const result = await this.context.store.continue();
        if (!result) throw new Error('No valid saves found.');
        this.handleLoaded();
      },
      onSlotsChanged: () => {
        void this.refreshSaveInfo();
      },
      discardQueuedKey: (code) => this.context.inputMap.discardQueuedKey(code),
    });
    this.overlay.setRequestClose(() => this.closeOverlay());
  }

  private handleLoaded(): void {
    if (this.transitioning) return;
    this.context.audio.playConfirm();
    this.overlay?.destroy();
    this.overlay = undefined;
    this.enterWorld();
  }

  private closeOverlay(): void {
    if (!this.overlay) return;
    this.overlay.destroy();
    this.overlay = undefined;
    this.titleScreen.setPointerEnabled(true);
    this.titleScreen.restoreFocus(this.overlayFocusToken);
    this.overlayFocusToken = undefined;
    void this.refreshSaveInfo();
  }

  override update(time: number, delta: number): void {
    void delta;
    if (!this.context) return;
    const input = this.context.inputMap;
    const activeScreen = this.overlay ?? this.titleScreen;
    if (!activeScreen) return;
    const contextKind = this.overlay ? 'modal' : 'title';

    if (activeScreen.isTextEntryFocused()) {
      let token = input.consumeTextInput();
      while (token !== undefined) {
        activeScreen.handleTextToken(token);
        token = input.consumeTextInput();
      }
    } else {
      input.discardTextInput();
    }

    let key = input.consumePressedKey();
    while (key !== undefined) {
      this.unlockAudio();
      if (activeScreen.isDestroyed()) break;
      const action = resolveInputAction(key, contextKind);
      const textEntry = activeScreen.isTextEntryFocused();
      if (textEntry && action.type === 'activate') {
        key = input.consumePressedKey();
        continue;
      }
      this.applyAction(action, activeScreen, time);
      if (this.transitioning) break;
      const current = this.overlay ?? this.titleScreen;
      if (!current || current.isDestroyed()) break;
      key = input.consumePressedKey();
    }
  }

  private applyAction(
    action: ReturnType<typeof resolveInputAction>,
    screen: MainMenuScreen | SaveLoadScreen,
    time: number,
  ): void {
    switch (action.type) {
      case 'moveFocus':
        screen.moveFocus(action.direction);
        break;
      case 'activate':
        screen.activateFocused();
        break;
      case 'closeModal':
        this.context.audio.playCancel();
        screen.handleBack();
        void time;
        break;
      default:
        break;
    }
  }
}
