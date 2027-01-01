import Phaser from 'phaser';
import type { Command } from '@core/commands/Command';
import type { CommandResult } from '@core/engine/CommandResult';
import type { GameEvent } from '@core/events/GameEvent';
import { isPlaytimeActive } from '@core/save/playtime';
import { SaveStorageError } from '@core/save/errors';
import type { SaveSlotId } from '@core/state/SaveEnvelope';
import {
  buildingId as makeBuildingId,
  channelId as makeChannelId,
  cityObjectId as makeCityObjectId,
  interactionId,
  itemId,
  npcId as makeNpcId,
  type BuildingId,
  type ChannelId,
  type CityObjectId,
  type DistrictId,
  type ItemId,
  type SkillId,
} from '@core/types/ids';
import { downloadJsonFile } from '@platform/browser/download-file';
import { isBrowserDocumentHidden } from '@platform/browser/visibility';
import {
  ACTION_KEY_CODES,
  PostCloseSuppressor,
  resolveInputAction,
  type InputContext,
  type PrecedenceAction,
} from '../input/InputPrecedence';
import { getGameContext, type GameContext } from '../gameContext';
import { BRIDGE_EVENT_NAMES } from '../PhaserEventBridge';
import type { InteractionActivation } from '../world/InteractionController';
import type { WorldScene } from './WorldScene';
import { ModalStack, type ModalEntry, type ModalKind } from '@ui/ModalStack';
import { DialogueController } from '@ui/DialogueController';
import { ToastQueue, type ToastKind } from '@ui/ToastQueue';
import { HudScreen } from '@ui/screens/HudScreen';
import { DialogueScreen } from '@ui/screens/DialogueScreen';
import { SaleScreen } from '@ui/screens/SaleScreen';
import { SupplierScreen } from '@ui/screens/SupplierScreen';
import { InventoryScreen } from '@ui/screens/InventoryScreen';
import { CharityScreen } from '@ui/screens/CharityScreen';
import { PauseMenuScreen } from '@ui/screens/PauseMenuScreen';
import { CityMapScreen } from '@ui/screens/CityMapScreen';
import { SkillsScreen } from '@ui/screens/SkillsScreen';
import { ChannelsScreen } from '@ui/screens/ChannelsScreen';
import { CityObjectScreen } from '@ui/screens/CityObjectScreen';
import { SaveLoadScreen } from '@ui/screens/SaveLoadScreen';
import { PoliceEncounterScreen } from '@ui/screens/PoliceEncounterScreen';
import {
  BribeScreen,
  type BribeActionResult,
} from '@ui/screens/BribeScreen';
import { JailScreen } from '@ui/screens/JailScreen';
import {
  CourtScreen,
  type CourtActionResult,
} from '@ui/screens/CourtScreen';
import { Toast } from '@ui/widgets/Toast';
import type { DialogueAction } from '@core/content/content-schemas';
import type { ScreenBase } from '@ui/screens/ScreenBase';

interface UiModalEntry extends ModalEntry {
  screen: ScreenBase;
}

export class UIScene extends Phaser.Scene {
  private context!: GameContext;
  private store!: GameContext['store'];
  private content!: GameContext['content'];
  private inputMap!: GameContext['inputMap'];
  private worldInput!: GameContext['worldInput'];
  private audio!: GameContext['audio'];
  private hud!: HudScreen;
  private toast!: Toast;
  private readonly toastQueue = new ToastQueue();
  private readonly modalStack = new ModalStack<UiModalEntry>();
  private dialogueController!: DialogueController;
  private readonly suppressor = new PostCloseSuppressor();
  private readonly screenCleanup: Array<() => void> = [];
  private activeTriggerKey: string | undefined;
  private lastUpdateTime = 0;
  private lastAutosaveError: unknown;
  private disposed = false;
  private leaving = false;
  private modalSeq = 0;

  constructor() {
    super({ key: 'UIScene' });
  }

  create(): void {
    this.context = getGameContext(this.registry);
    this.store = this.context.store;
    this.content = this.context.content;
    this.inputMap = this.context.inputMap;
    this.worldInput = this.context.worldInput;
    this.audio = this.context.audio;
    this.disposed = false;
    this.leaving = false;
    this.dialogueController = new DialogueController(this.content);

    this.hud = new HudScreen(this, this.store, this.content);
    this.toast = new Toast(this);

    const unsubscribeStore = this.store.onEvent((event) => {
      this.handleStoreEvent(event);
    });
    this.screenCleanup.push(unsubscribeStore);

    const worldEvents = this.scene.get('WorldScene').events;
    const onInteraction = (activation: InteractionActivation): void => {
      this.handleInteraction(activation);
    };
    const onPrompt = (text: unknown): void => {
      if (this.disposed) return;
      this.hud.setPrompt(typeof text === 'string' && text.length > 0 ? text : undefined);
    };
    worldEvents.on(BRIDGE_EVENT_NAMES.INTERACTION_ACTIVATED, onInteraction);
    worldEvents.on(BRIDGE_EVENT_NAMES.PROMPT_CHANGED, onPrompt);
    this.screenCleanup.push(() => {
      worldEvents.off(BRIDGE_EVENT_NAMES.INTERACTION_ACTIVATED, onInteraction);
      worldEvents.off(BRIDGE_EVENT_NAMES.PROMPT_CHANGED, onPrompt);
    });

    this.events.once('shutdown', () => this.dispose());

    this.lastAutosaveError = this.store.getLastAutosaveError();
    this.enterSessionWorld();
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------

  override update(time: number, delta: number): void {
    if (this.disposed || this.leaving) return;
    this.lastUpdateTime = time;
    this.suppressor.prune(time);

    // Visible active playtime accumulates while playing/encounter, not paused,
    // jailed, on title, or when the tab is hidden.
    const state = this.store.hasActiveSession() ? this.store.getState() : undefined;
    if (
      state &&
      !isBrowserDocumentHidden() &&
      !this.modalStack.hasKind('pause') &&
      isPlaytimeActive(state.status, true) &&
      Number.isFinite(delta) &&
      delta > 0
    ) {
      this.store.recordPlaytime(Math.min(delta, 1000));
    }

    this.toast.showToast(this.toastQueue.advance(delta));
    this.checkAutosaveError();
    this.processInput(time);
  }

  private processInput(time: number): void {
    const input = this.inputMap;
    for (const code of input.consumeReleasedKeys()) {
      this.suppressor.handleKeyUp(code);
    }

    const initialScreen = this.modalStack.top()?.screen;
    if (initialScreen?.isTextEntryFocused()) {
      let token = input.consumeTextInput();
      while (token !== undefined) {
        initialScreen.handleTextToken(token);
        token = input.consumeTextInput();
      }
    } else {
      input.discardTextInput();
    }

    let key = input.consumePressedKey();
    while (key !== undefined) {
      if (this.disposed || this.leaving) break;
      const screen = this.modalStack.top()?.screen;
      const context = this.currentInputContext();
      const action = resolveInputAction(key, context);
      const textEntryFocused = screen?.isTextEntryFocused() ?? false;
      if (textEntryFocused && action.type === 'activate') {
        const handled = screen?.handleTextEntryActivation(action.key) ?? false;
        if (!handled) {
          key = input.consumePressedKey();
          continue;
        }
        if (this.disposed || this.leaving) break;
        key = input.consumePressedKey();
        continue;
      }
      this.activeTriggerKey = key;
      try {
        this.applyAction(action, screen, time);
      } finally {
        this.activeTriggerKey = undefined;
      }
      if (this.disposed || this.leaving) break;
      key = input.consumePressedKey();
    }
  }

  private currentInputContext(): InputContext {
    const topKind = this.modalStack.topKind();
    if (topKind === 'pause') return 'pause';
    if (topKind === 'policeEncounter') return 'policeEncounter';
    if (topKind === 'jail') return 'jailed';
    if (topKind === 'court') return 'court';
    if (topKind) return 'modal';
    const state = this.store.getState();
    if (state.status === 'policeEncounter') return 'policeEncounter';
    if (state.status === 'jailed') return 'jailed';
    if (state.status === 'court') return 'court';
    return 'world';
  }

  private applyAction(
    action: PrecedenceAction,
    screen: ScreenBase | undefined,
    time: number,
  ): void {
    switch (action.type) {
      case 'openPause':
        this.openPauseScreen();
        break;
      case 'toggleInventory':
        this.openInventoryScreen();
        break;
      case 'worldInteract':
        if (!this.suppressor.isSuppressed(action.key, time)) {
          const world = this.scene.get('WorldScene') as WorldScene;
          world.activateNearbyInteraction();
        }
        break;
      case 'closeModal':
      case 'closePause':
        if (screen) {
          screen.handleBack();
        } else {
          this.cancelAndCloseTop();
        }
        break;
      case 'activate':
        screen?.activateFocused();
        break;
      case 'moveFocus':
        screen?.moveFocus(action.direction);
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // Modal stack and session lifecycle
  // ---------------------------------------------------------------------------

  private updateWorldInputBlocked(): void {
    const state = this.store.hasActiveSession() ? this.store.getState() : undefined;
    const blocked =
      !state ||
      state.status !== 'playing' ||
      !this.modalStack.isEmpty();
    this.worldInput.setBlocked(blocked);
  }

  private pushModal(kind: ModalKind, id: string, screen: ScreenBase): void {
    const previousFocus = this.modalStack.top()?.screen.getFocusToken();
    const wasBlocked = this.worldInput.isBlocked();
    this.modalStack.push(
      {
        id,
        kind,
        dismissible:
          kind !== 'policeEncounter' && kind !== 'jail' && kind !== 'court',
        screen,
      },
      previousFocus,
    );
    if (!wasBlocked) {
      this.inputMap.clearHeldKeys();
    }
    this.updateWorldInputBlocked();
  }

  private replaceTopModal(
    kind: ModalKind,
    id: string,
    screen: ScreenBase,
  ): void {
    const previousFrame = this.modalStack.topFrame();
    if (!previousFrame) {
      this.pushModal(kind, id, screen);
      return;
    }
    this.modalStack.replaceTop({
      id,
      kind,
      dismissible:
        kind !== 'policeEncounter' && kind !== 'jail' && kind !== 'court',
      screen,
    });
    const oldScreen = previousFrame.entry.screen;
    if (!oldScreen.isDestroyed()) {
      oldScreen.destroy();
    }
    this.updateWorldInputBlocked();
  }

  private closeTopModal(triggerKey?: string): void {
    const popped = this.modalStack.pop();
    if (!popped) return;
    const screen = popped.entry.screen;
    if (!screen.isDestroyed()) screen.destroy();
    this.inputMap.clearHeldKeys();
    const nextTop = this.modalStack.top();
    if (nextTop) {
      nextTop.screen.restoreFocus(popped.previousFocusToken);
    }
    const key = triggerKey ?? this.activeTriggerKey;
    if (key && ACTION_KEY_CODES.includes(key)) {
      this.suppressor.suppress(key, this.lastUpdateTime);
    } else if (!key) {
      this.suppressor.suppressActionKeys(this.lastUpdateTime);
    } else {
      this.suppressor.suppress(key, this.lastUpdateTime);
    }
    this.updateWorldInputBlocked();
  }

  private cancelAndCloseTop(): void {
    this.audio.playCancel();
    this.closeTopModal();
  }

  private clearAllModals(): void {
    const removed = this.modalStack.clear();
    for (const frame of removed) {
      if (!frame.entry.screen.isDestroyed()) {
        frame.entry.screen.destroy();
      }
    }
    this.dialogueController.reset();
    this.inputMap.clearHeldKeys();
  }

  private syncStatusScreens(): void {
    if (this.disposed || !this.store.hasActiveSession()) return;
    const state = this.store.getState();
    const topKind = this.modalStack.topKind();
    if (state.status === 'policeEncounter') {
      if (topKind !== 'policeEncounter') {
        this.clearAllModals();
        this.openPoliceScreen();
      }
    } else if (state.status === 'jailed') {
      if (topKind !== 'jail') {
        this.clearAllModals();
        this.openJailScreen();
      }
    } else if (state.status === 'court') {
      if (topKind !== 'court') {
        this.clearAllModals();
        this.openCourtScreen();
      }
    } else if (
      topKind === 'policeEncounter' ||
      topKind === 'jail' ||
      topKind === 'court'
    ) {
      this.closeTopModal();
    }
    this.updateWorldInputBlocked();
  }

  private enterSessionWorld(): void {
    this.clearAllModals();
    this.dialogueController.reset();
    this.hud.setPrompt(undefined);
    this.lastAutosaveError = this.store.getLastAutosaveError();
    const world = this.scene.get('WorldScene') as WorldScene;
    world.syncFromState?.();
    this.syncStatusScreens();
    this.updateWorldInputBlocked();
  }

  private handleSessionEntered(slotId: SaveSlotId): void {
    void slotId;
    this.enterSessionWorld();
  }

  // ---------------------------------------------------------------------------
  // World interaction and screens
  // ---------------------------------------------------------------------------

  private handleInteraction(activation: InteractionActivation): void {
    if (this.disposed) return;
    const state = this.store.getState();
    if (state.status !== 'playing' || !this.modalStack.isEmpty()) return;
    switch (activation.targetType) {
      case 'npc': {
        this.dialogueController.reset();
        if (!this.dialogueController.openNpc(makeNpcId(activation.targetId))) {
          this.enqueueToast('That NPC has no available dialogue.', 'error');
          return;
        }
        const screen = new DialogueScreen(this, {
          controller: this.dialogueController,
          content: this.content,
          onAction: (action) => this.handleDialogueAction(action),
          onClose: () => {
            this.cancelAndCloseTop();
          },
        });
        this.pushModal('dialogue', `dialogue:${activation.targetId}`, screen);
        break;
      }
      case 'supplier':
        this.openSupplierScreen(interactionId(activation.targetId));
        break;
      case 'charity':
        this.openCharityScreen(interactionId(activation.targetId));
        break;
      case 'object':
        this.openCityObjectScreen(makeCityObjectId(activation.targetId));
        break;
      case 'building':
        void this.enterBuilding(makeBuildingId(activation.targetId));
        break;
      case 'exit':
        void this.exitBuilding();
        break;
      default:
        break;
    }
  }

  private async enterBuilding(buildingId: BuildingId): Promise<void> {
    const result = await this.dispatchDomain({
      type: 'ENTER_BUILDING',
      buildingId,
    });
    if (result.error) {
      this.enqueueToast(result.error.message, 'error');
    }
  }

  private async exitBuilding(): Promise<void> {
    const result = await this.dispatchDomain({ type: 'EXIT_BUILDING' });
    if (result.error) {
      this.enqueueToast(result.error.message, 'error');
    }
  }

  private openCityObjectScreen(cityObjectId: CityObjectId): void {
    const screen = new CityObjectScreen(this, {
      cityObjectId,
      content: this.content,
      getState: () => this.store.getState(),
      onRest: () => this.confirmCityObjectRest(),
      onClose: () => this.cancelAndCloseTop(),
    });
    this.pushModal('cityObject', `cityObject:${String(cityObjectId)}`, screen);
  }

  private async confirmCityObjectRest(): Promise<string | undefined> {
    const result = await this.dispatchDomain({ type: 'REST_OR_ADVANCE_TIME' });
    if (result.error) return result.error.message;
    if (this.disposed) return undefined;
    this.closeTopModal();
    this.syncStatusScreens();
    this.enqueueToast(
      `Rested for ${this.content.balance.restTimeCostMinutes} minutes.`,
      'info',
    );
    this.audio.playConfirm();
    return undefined;
  }

  private handleDialogueAction(action: DialogueAction): void {
    this.dialogueController.reset();
    if (action.type === 'OPEN_STREET_SALE') {
      const screen = this.createSaleScreen(action.channelId, action.npcId);
      this.replaceTopModal('sale', 'sale', screen);
      return;
    }
    if (action.type === 'OPEN_SUPPLIER') {
      const screen = this.createSupplierScreen(action.supplierId);
      this.replaceTopModal('supplier', `supplier:${action.supplierId}`, screen);
      return;
    }
    // CLOSE action ends the conversation and restores world input.
    this.cancelAndCloseTop();
  }

  private openInventoryScreen(): void {
    if (this.modalStack.hasKind('pause')) return;
    if (!this.modalStack.isEmpty()) return;
    const state = this.store.getState();
    if (state.status !== 'playing') return;
    this.store.flushPlayerTransform();
    const screen = new InventoryScreen(this, {
      state: this.store.getState(),
      content: this.content,
      onClose: () => this.cancelAndCloseTop(),
    });
    this.pushModal('inventory', 'inventory', screen);
  }

  private createSaleScreen(
    channel: ReturnType<typeof makeChannelId>,
    npc: ReturnType<typeof makeNpcId>,
  ): SaleScreen {
    return new SaleScreen(this, {
      channelId: channel,
      npcId: npc,
      content: this.content,
      getState: () => this.store.getState(),
      onConfirm: (candyId, quantity) =>
        this.confirmSale(channel, npc, candyId, quantity),
      onClose: () => this.cancelAndCloseTop(),
    });
  }

  private async confirmSale(
    channel: ReturnType<typeof makeChannelId>,
    npc: ReturnType<typeof makeNpcId>,
    candyId: ItemId,
    quantity: number,
  ): Promise<string | undefined> {
    const result = await this.dispatchDomain({
      type: 'SELL_CANDY',
      candyId,
      channelId: channel,
      npcId: npc,
      quantity,
    });
    if (result.error) return result.error.message;
    if (this.disposed) return undefined;
    this.closeTopModal();
    this.syncStatusScreens();
    return undefined;
  }

  private createSupplierScreen(
    supplierId: ReturnType<typeof interactionId>,
  ): SupplierScreen {
    return new SupplierScreen(this, {
      supplierId,
      content: this.content,
      getState: () => this.store.getState(),
      onConfirm: (quantity) => this.confirmSupplier(supplierId, quantity),
      onClose: () => this.cancelAndCloseTop(),
    });
  }

  private openSupplierScreen(supplierId: ReturnType<typeof interactionId>): void {
    const screen = this.createSupplierScreen(supplierId);
    this.pushModal('supplier', `supplier:${supplierId}`, screen);
  }

  private async confirmSupplier(
    supplierId: ReturnType<typeof interactionId>,
    quantity: number,
  ): Promise<string | undefined> {
    const result = await this.dispatchDomain({
      type: 'BUY_CANDY_STOCK',
      supplierId,
      quantity,
    });
    if (result.error) return result.error.message;
    if (this.disposed) return undefined;
    this.closeTopModal();
    this.syncStatusScreens();
    return undefined;
  }

  private openCharityScreen(charityId: ReturnType<typeof interactionId>): void {
    const screen = new CharityScreen(this, {
      charityId,
      content: this.content,
      getState: () => this.store.getState(),
      onConfirm: (amount) => this.confirmCharity(charityId, amount),
      onClose: () => this.cancelAndCloseTop(),
    });
    this.pushModal('charity', `charity:${charityId}`, screen);
  }

  private async confirmCharity(
    charityId: ReturnType<typeof interactionId>,
    amount: number,
  ): Promise<string | undefined> {
    const result = await this.dispatchDomain({
      type: 'DONATE_CHARITY',
      charityId,
      amount,
    });
    if (result.error) return result.error.message;
    if (this.disposed) return undefined;
    this.closeTopModal();
    this.syncStatusScreens();
    return undefined;
  }

  private openPauseScreen(): void {
    if (this.modalStack.hasKind('pause')) return;
    if (!this.modalStack.isEmpty()) return;
    const state = this.store.getState();
    if (state.status !== 'playing') return;
    this.store.enterPause();
    const screen = new PauseMenuScreen(this, {
      canSave: this.store.canSave(),
      muted: this.audio.isMuted(),
      onResume: () => this.cancelAndCloseTop(),
      onCityMap: () => this.openCityMapScreen(),
      onSkills: () => this.openSkillsScreen(),
      onChannels: () => this.openChannelsScreen(),
      onBribe: () => this.openBribeScreen(),
      onSaveGame: () => this.openSaveLoadScreen(true),
      onLoadGame: () => this.openSaveLoadScreen(true),
      onToggleMute: () => this.audio.toggleMute(),
      onReturnToTitle: () => this.returnToTitle(),
    });
    this.pushModal('pause', 'pause', screen);
  }

  private openCityMapScreen(): void {
    if (this.modalStack.topKind() !== 'pause') return;
    const screen = new CityMapScreen(this, {
      content: this.content,
      getState: () => this.store.getState(),
      onTravel: (districtId) => this.confirmTravel(districtId),
      onClose: () => this.cancelAndCloseTop(),
    });
    this.pushModal('cityMap', 'city-map', screen);
  }

  private async confirmTravel(
    districtId: DistrictId,
  ): Promise<string | undefined> {
    const result = await this.dispatchDomain({
      type: 'TRAVEL_TO_DISTRICT',
      districtId,
    });
    if (result.error) return result.error.message;
    if (this.disposed) return undefined;
    // Close City Map and its parent Pause only after successful travel.
    if (this.modalStack.topKind() === 'cityMap') this.closeTopModal();
    if (this.modalStack.topKind() === 'pause') this.closeTopModal();
    this.syncStatusScreens();
    const world = this.scene.get('WorldScene') as WorldScene;
    world.syncFromState?.();
    return undefined;
  }

  private openSkillsScreen(): void {
    if (this.modalStack.topKind() !== 'pause') return;
    const screen = new SkillsScreen(this, {
      content: this.content,
      getState: () => this.store.getState(),
      onLearn: (skillId) => this.confirmLearnSkill(skillId),
      onClose: () => this.cancelAndCloseTop(),
    });
    this.pushModal('skills', 'skills', screen);
  }

  private async confirmLearnSkill(skillId: SkillId): Promise<string | undefined> {
    const result = await this.dispatchDomain({
      type: 'LEARN_SKILL',
      skillId,
    });
    if (result.error) return result.error.message;
    return undefined;
  }

  private openChannelsScreen(): void {
    if (this.modalStack.topKind() !== 'pause') return;
    const screen = new ChannelsScreen(this, {
      content: this.content,
      getState: () => this.store.getState(),
      onUnlock: (channelId) => this.confirmUnlockChannel(channelId),
      onRunOrder: (channelId, candyId, quantity) =>
        this.confirmPassiveSale(channelId, candyId, quantity),
      onClose: () => this.cancelAndCloseTop(),
    });
    this.pushModal('channels', 'channels', screen);
  }

  private async confirmUnlockChannel(
    channelId: ChannelId,
  ): Promise<string | undefined> {
    const result = await this.dispatchDomain({
      type: 'UNLOCK_CHANNEL',
      channelId,
    });
    if (result.error) return result.error.message;
    return undefined;
  }

  private async confirmPassiveSale(
    channelId: ChannelId,
    candyId: ItemId,
    quantity: number,
  ): Promise<string | undefined> {
    const result = await this.dispatchDomain({
      type: 'RUN_PASSIVE_SALE',
      channelId,
      candyId,
      quantity,
    });
    if (result.error) return result.error.message;
    if (this.disposed) return undefined;
    this.syncStatusScreens();
    return undefined;
  }

  private openBribeScreen(): void {
    if (this.modalStack.topKind() !== 'pause') return;
    const screen = new BribeScreen(this, {
      content: this.content,
      getState: () => this.store.getState(),
      onOfferBribe: () => this.confirmProactiveBribe(),
      onClose: () => this.cancelAndCloseTop(),
    });
    this.pushModal('bribe', 'bribe', screen);
  }

  private async confirmProactiveBribe(): Promise<BribeActionResult | undefined> {
    const result = await this.dispatchDomain({ type: 'BRIBE_POLICE' });
    if (result.error) return { error: result.error.message, tone: 'danger' };
    if (this.disposed) return undefined;
    this.syncStatusScreens();
    if (this.modalStack.topKind() !== 'bribe') return undefined;
    const accepted = result.events.find(
      (event) => event.type === 'ProactiveBribeAccepted',
    );
    if (accepted) {
      return {
        message: `Bribe accepted: paid $${accepted.cost}, heat -${accepted.heatReduction}.`,
        tone: 'success',
      };
    }
    const rejected = result.events.find(
      (event) => event.type === 'ProactiveBribeRejected',
    );
    if (rejected) {
      return {
        message: `${rejected.message} Heat +${rejected.heatIncrease} (now ${rejected.heat}).`,
        tone: 'danger',
      };
    }
    return { message: 'Bribe attempt resolved.', tone: 'muted' };
  }

  private openSaveLoadScreen(allowSave: boolean): void {
    this.modalSeq += 1;
    const screen = new SaveLoadScreen(this, {
      filePicker: this.context.filePicker,
      downloadJson: (filename, json) => downloadJsonFile(filename, json),
      listSlots: () => this.store.listSlots(),
      saveSlot: (slotId) => this.store.save(slotId),
      loadSlot: (slotId) => this.store.load(slotId),
      deleteSlot: (slotId) => this.store.deleteSave(slotId),
      exportSlot: (slotId) => this.store.exportSave(slotId),
      importSlot: (json, slotId) => this.store.importSave(json, slotId),
      exportActiveSession: () => this.store.exportActiveSession(),
      canSave: () => this.store.canSave(),
      hasActiveSession: () => this.store.hasActiveSession(),
      allowSave,
      onClose: () => this.cancelAndCloseTop(),
      onLoaded: (slotId) => this.handleSessionEntered(slotId),
      onContinueLatest: async () => {
        const result = await this.store.continue();
        if (!result) throw new Error('No valid save found.');
        this.handleSessionEntered(result.slotId);
      },
      discardQueuedKey: (code) => this.inputMap.discardQueuedKey(code),
    });
    this.pushModal('saveLoad', `saveLoad:${this.modalSeq}`, screen);
  }

  private openPoliceScreen(): void {
    const screen = new PoliceEncounterScreen(this, {
      content: this.content,
      getState: () => this.store.getState(),
      onBribe: () => this.confirmBribe(),
      onAcceptArrest: () => this.confirmAcceptArrest(),
    });
    this.pushModal('policeEncounter', 'police', screen);
  }

  private async confirmBribe(): Promise<string | undefined> {
    const result = await this.dispatchDomain({ type: 'OFFER_BRIBE' });
    if (result.error) return result.error.message;
    if (this.disposed) return undefined;
    this.syncStatusScreens();
    return undefined;
  }

  private async confirmAcceptArrest(): Promise<string | undefined> {
    const result = await this.dispatchDomain({ type: 'ACCEPT_ARREST' });
    if (result.error) return result.error.message;
    if (this.disposed) return undefined;
    this.syncStatusScreens();
    return undefined;
  }

  private openJailScreen(): void {
    const screen = new JailScreen(this, {
      content: this.content,
      getState: () => this.store.getState(),
      onPayBail: () => this.confirmPayBail(),
      onServeTime: () => this.confirmServeJailTime(),
      onRequestTrial: () => this.confirmRequestTrial(),
      onLoadGame: () => this.openSaveLoadScreen(false),
      onNewGame: () => {
        this.store.newGame(this.context.defaultSeed);
        this.audio.playConfirm();
        this.enterSessionWorld();
      },
    });
    this.pushModal('jail', 'jail', screen);
  }

  private async confirmPayBail(): Promise<string | undefined> {
    const result = await this.dispatchDomain({ type: 'PAY_BAIL' });
    if (result.error) return result.error.message;
    if (this.disposed) return undefined;
    this.syncStatusScreens();
    return undefined;
  }

  private async confirmServeJailTime(): Promise<string | undefined> {
    const result = await this.dispatchDomain({ type: 'SERVE_JAIL_TIME' });
    if (result.error) return result.error.message;
    if (this.disposed) return undefined;
    this.syncStatusScreens();
    return undefined;
  }

  private async confirmRequestTrial(): Promise<string | undefined> {
    const result = await this.dispatchDomain({ type: 'REQUEST_TRIAL' });
    if (result.error) return result.error.message;
    if (this.disposed) return undefined;
    this.syncStatusScreens();
    return undefined;
  }

  private openCourtScreen(): void {
    const screen = new CourtScreen(this, {
      content: this.content,
      getState: () => this.store.getState(),
      onPresentArgument: (approachId) =>
        this.confirmPresentArgument(approachId),
    });
    this.pushModal('court', 'court', screen);
  }

  private async confirmPresentArgument(
    approachId: string,
  ): Promise<CourtActionResult | undefined> {
    const result = await this.dispatchDomain({
      type: 'PRESENT_ARGUMENT',
      approachId,
    });
    if (result.error) return { message: result.error.message, tone: 'danger' };
    if (this.disposed) return undefined;
    this.syncStatusScreens();
    if (this.modalStack.topKind() !== 'court') return undefined;
    const presented = result.events.find(
      (event) => event.type === 'TrialArgumentPresented',
    );
    if (presented) {
      const approachName = this.content.hasTrialApproach(presented.approachId)
        ? this.content.getTrialApproach(presented.approachId).name
        : presented.approachId;
      return {
        message: presented.success
          ? `${approachName} succeeded: +${presented.persuasionGained} persuasion (now ${presented.persuasion}).`
          : `${approachName} failed (${Math.round(presented.chance * 100)}% chance); persuasion stays ${presented.persuasion}.`,
        tone: presented.success ? 'success' : 'danger',
      };
    }
    return undefined;
  }

  private returnToTitle(): void {
    if (this.leaving) return;
    this.leaving = true;
    this.audio.playCancel();
    this.clearAllModals();
    this.context.worldInput.setBlocked(true);
    this.scene.stop('WorldScene');
    this.scene.start('MainMenuScene');
  }

  private async dispatchDomain(command: Command): Promise<CommandResult> {
    const result = await this.store.dispatch(command);
    if (result.error) {
      this.audio.playError();
    }
    this.checkAutosaveError();
    return result;
  }

  // ---------------------------------------------------------------------------
  // Events, toasts, audio
  // ---------------------------------------------------------------------------

  private enqueueToast(text: string, kind: ToastKind): void {
    this.toastQueue.enqueue(text, kind);
  }

  private candyName(candyId: string): string {
    return this.content.hasItem(candyId)
      ? this.content.getItem(itemId(candyId)).name
      : candyId;
  }

  private channelName(channelId: string): string {
    return this.content.hasChannel(channelId)
      ? this.content.getChannel(makeChannelId(channelId)).name
      : channelId;
  }

  private handleStoreEvent(event: GameEvent): void {
    if (this.disposed) return;
    switch (event.type) {
      case 'GameLoaded':
        this.enqueueToast('Game loaded.', 'success');
        this.audio.playConfirm();
        break;
      case 'GameSaved':
        this.enqueueToast('Game saved.', 'success');
        this.audio.playConfirm();
        break;
      case 'SaleCompleted':
        this.enqueueToast(
          `Sold ${event.quantity} ${this.candyName(event.candyId)} for $${event.totalProceeds}. Heat +${event.riskAdded}.`,
          'success',
        );
        this.audio.playConfirm();
        break;
      case 'SaleRejected':
        this.enqueueToast(
          `Sale rejected. Heat +${event.riskAdded}; time advanced.`,
          'error',
        );
        this.audio.playError();
        break;
      case 'StockPurchased':
        this.enqueueToast(
          `Bought ${event.quantity} ${this.candyName(event.candyId)} for $${event.totalCost}.`,
          'success',
        );
        this.audio.playConfirm();
        break;
      case 'CharityDonated':
        this.enqueueToast(
          `Donated $${event.amount}: heat -${event.heatReduced}, reputation +${event.reputationGained}.`,
          'success',
        );
        this.audio.playConfirm();
        break;
      case 'BribeAccepted':
        this.enqueueToast(
          `Bribe accepted: paid $${event.cost}, heat -${event.heatReduction}.`,
          'success',
        );
        this.audio.playConfirm();
        break;
      case 'BribeRejected':
        this.enqueueToast('Bribe rejected.', 'error');
        this.audio.playError();
        break;
      case 'PlayerArrested':
        this.enqueueToast(event.message || 'You were arrested.', 'error');
        this.audio.playError();
        break;
      case 'JailBooked':
        this.enqueueToast(
          `${event.message || 'You were booked into jail.'} Bail: $${event.bailAmount}; release Day ${event.releaseDay}.`,
          'error',
        );
        break;
      case 'BailPaid':
        this.enqueueToast(
          `Bail paid: $${event.amount}. You are free.`,
          'success',
        );
        this.audio.playConfirm();
        break;
      case 'JailTimeServed':
        this.enqueueToast(
          event.daysServed > 0
            ? `Served ${event.daysServed} day${event.daysServed === 1 ? '' : 's'}. Released on Day ${event.releaseDay}.`
            : `Released on Day ${event.releaseDay}.`,
          'success',
        );
        this.audio.playConfirm();
        break;
      case 'TrialRequested':
        this.enqueueToast(
          `Trial requested: ${event.rounds} rounds, $${event.bailAmount} bail, release Day ${event.releaseDay}.`,
          'info',
        );
        this.audio.playConfirm();
        break;
      case 'TrialArgumentPresented': {
        const approachName = this.content.hasTrialApproach(event.approachId)
          ? this.content.getTrialApproach(event.approachId).name
          : event.approachId;
        if (event.success) {
          this.enqueueToast(
            `${approachName} succeeded: +${event.persuasionGained} persuasion (now ${event.persuasion}).`,
            'success',
          );
          this.audio.playConfirm();
        } else {
          this.enqueueToast(
            `${approachName} failed (${Math.round(event.chance * 100)}% chance).`,
            'error',
          );
          this.audio.playError();
        }
        break;
      }
      case 'TrialVerdictReached': {
        const kind: ToastKind =
          event.verdict === 'dismissed' || event.verdict === 'reduced'
            ? 'success'
            : 'error';
        this.enqueueToast(event.message, kind);
        if (event.verdict === 'dismissed' || event.verdict === 'reduced') {
          this.audio.playConfirm();
        } else {
          this.audio.playError();
        }
        break;
      }
      case 'ProactiveBribeAccepted':
        this.enqueueToast(
          `Proactive bribe accepted: paid $${event.cost}, heat -${event.heatReduction}.`,
          'success',
        );
        this.audio.playConfirm();
        break;
      case 'ProactiveBribeRejected':
        this.enqueueToast(
          `${event.message} Heat +${event.heatIncrease} (now ${event.heat}).`,
          'error',
        );
        this.audio.playError();
        break;
      case 'HeatDecayed':
        this.enqueueToast(
          `Heat cooled by ${event.amount} to ${event.heat}.`,
          'info',
        );
        break;
      case 'PoliceEncounterStarted':
        this.enqueueToast('Police encounter! Heat is at the limit.', 'error');
        this.audio.playError();
        break;
      case 'NotificationRaised':
        if (
          event.code !== 'SALE_REJECTED' &&
          event.code !== 'PASSIVE_SALE_REJECTED'
        ) {
          this.enqueueToast(event.message, 'info');
        }
        break;
      case 'ChannelUnlocked':
        this.enqueueToast(
          `Unlocked ${this.channelName(event.channelId)}.`,
          'info',
        );
        break;
      case 'ChannelLocked':
        this.enqueueToast(
          `${this.channelName(event.channelId)} locked: ${event.reason}`,
          'error',
        );
        this.audio.playError();
        break;
      case 'UpkeepCharged':
        this.enqueueToast(
          `Paid $${event.amount} upkeep for ${this.channelName(event.channelId)}.`,
          'info',
        );
        break;
      case 'PassiveSaleCompleted':
        this.enqueueToast(
          `Sold ${event.quantity} ${this.candyName(event.candyId)} via ${this.channelName(event.channelId)} for $${event.totalProceeds}. Heat +${event.riskAdded}.`,
          'success',
        );
        this.audio.playConfirm();
        break;
      case 'PassiveSaleRejected':
        this.enqueueToast(
          `Order via ${this.channelName(event.channelId)} rejected. Heat +${event.riskAdded}; time advanced.`,
          'error',
        );
        this.audio.playError();
        break;
      case 'LevelUp':
        this.enqueueToast(
          `Level up! You are now level ${event.level} and gained a skill point.`,
          'success',
        );
        this.audio.playConfirm();
        break;
      case 'SkillLearned': {
        const skillName = this.content.hasSkill(event.skillId)
          ? this.content.getSkill(event.skillId).name
          : String(event.skillId);
        this.enqueueToast(
          `Learned ${skillName} (rank ${event.rank}).`,
          'success',
        );
        this.audio.playConfirm();
        break;
      }
      case 'DistrictTraveled': {
        const destination = this.content.hasDistrict(event.toDistrictId)
          ? this.content.getDistrict(event.toDistrictId).name
          : String(event.toDistrictId);
        this.enqueueToast(
          `Traveled to ${destination}. Time +${this.content.balance.travelTimeCostMinutes} min.`,
          'success',
        );
        this.audio.playConfirm();
        break;
      }
      case 'BuildingEntered': {
        const building = this.content.hasBuilding(event.buildingId)
          ? this.content.getBuilding(event.buildingId).name
          : String(event.buildingId);
        this.enqueueToast(`Entered ${building}.`, 'info');
        this.audio.playConfirm();
        break;
      }
      case 'BuildingExited': {
        const building = this.content.hasBuilding(event.buildingId)
          ? this.content.getBuilding(event.buildingId).name
          : String(event.buildingId);
        this.enqueueToast(`Left ${building}.`, 'info');
        this.audio.playCancel();
        break;
      }
      default:
        break;
    }
  }

  private checkAutosaveError(): void {
    const error = this.store.getLastAutosaveError();
    if (error && error !== this.lastAutosaveError) {
      this.lastAutosaveError = error;
      const message =
        error instanceof SaveStorageError
          ? error.message
          : error instanceof Error
            ? error.message
            : String(error);
      this.enqueueToast(`Autosave failed: ${message}`, 'error');
      this.audio.playError();
    } else if (!error) {
      this.lastAutosaveError = undefined;
    }
  }

  private dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const cleanup of this.screenCleanup) cleanup();
    this.screenCleanup.length = 0;
    this.clearAllModals();
    this.dialogueController?.reset();
    this.hud?.destroy();
    this.toast?.destroy(true);
    this.toastQueue.clear();
    this.suppressor.clear();
  }
}
