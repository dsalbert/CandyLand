import Phaser from 'phaser';
import type { SaveSlotMetadata } from '@core/save/SaveSlotMetadata';
import { SaveStorageError } from '@core/save/errors';
import type { SaveSlotId } from '@core/state/SaveEnvelope';
import { exportSaveFilename } from '@platform/browser/download-file';
import type { FilePickerResult } from '@platform/browser/read-file';
import { COLORS } from '../theme/colors';
import { truncateText, wrapTextLimited } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { ListView } from '../widgets/ListView';
import { Modal } from '../widgets/Modal';
import { Panel } from '../widgets/Panel';
import {
  selectContinueCandidate,
  selectSaveSlotViews,
  type SaveSlotView,
} from '../selectors/save-selectors';
import { ScreenBase } from './ScreenBase';

export interface SaveLoadScreenDeps {
  filePicker: { pickFile(): Promise<FilePickerResult> };
  downloadJson: (filename: string, jsonText: string) => void;
  listSlots(): Promise<SaveSlotMetadata[]>;
  saveSlot(slotId: SaveSlotId): Promise<unknown>;
  loadSlot(slotId: SaveSlotId): Promise<unknown>;
  deleteSlot(slotId: SaveSlotId): Promise<unknown>;
  exportSlot(slotId: SaveSlotId): Promise<string>;
  importSlot(jsonText: string, targetSlotId: SaveSlotId): Promise<unknown>;
  exportActiveSession(): string;
  canSave(): boolean;
  hasActiveSession(): boolean;
  allowSave?: boolean;
  onClose(): void;
  onLoaded(slotId: SaveSlotId): void;
  onContinueLatest?: () => Promise<void>;
  onSlotsChanged?: () => void;
  /** Removes the queued key when a trusted DOM keydown path already handled it. */
  discardQueuedKey?: (code: string) => boolean;
}

interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  purpose?: 'import';
  onConfirm: () => void;
}

function activationKeyFromDomEvent(event: KeyboardEvent): string | undefined {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) {
    return undefined;
  }
  const code = event.code;
  if (code === 'Enter' || code === 'KeyE' || code === 'Space') return code;
  const key = typeof event.key === 'string' ? event.key.toLowerCase() : '';
  if (key === 'enter') return 'Enter';
  if (key === 'e') return 'KeyE';
  if (key === ' ' || key === 'spacebar') return 'Space';
  return undefined;
}

export class SaveLoadScreen extends ScreenBase {
  private readonly deps: SaveLoadScreenDeps;
  private readonly slotList: ListView;
  private readonly messageLabel: Label;
  private readonly saveButton: Button;
  private readonly loadButton: Button;
  private readonly deleteButton: Button;
  private readonly exportButton: Button;
  private readonly importButton: Button;
  private readonly exportActiveButton: Button;
  private readonly continueButton: Button;
  private readonly closeButton: Button;
  private slots: SaveSlotMetadata[] = [];
  private views: SaveSlotView[] = [];
  private selectedIndex = 0;
  private storageBlocked = false;
  private storageMessage = '';
  private errorMessage = '';
  private statusMessage = '';
  private busy = false;
  private confirmModal: Modal | undefined;
  private confirmReturnToken: string | undefined;
  private confirmIsImport = false;

  constructor(scene: Phaser.Scene, deps: SaveLoadScreenDeps) {
    super(scene);
    this.deps = deps;
    this.setRequestClose(deps.onClose);
    this.views = selectSaveSlotViews([]);

    const x = 8;
    const y = 8;
    const width = 624;
    const height = 344;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, 20, 16, 'Save / Load', {
      size: 16,
      tint: COLORS.accent,
    });
    const backHint = new Label(scene, 620, 20, 'Esc: Back', {
      tint: COLORS.textDim,
      originX: 1,
    });
    this.addToRoot(panel, title, backHint);

    this.slotList = new ListView(scene, 20, 42, {
      id: 'save-slots',
      width: 600,
      itemHeight: 34,
      maxVisibleRows: 4,
      activateOnClick: false,
      onSelectionChange: (_item, index) => {
        if (index < 0) return;
        this.selectedIndex = index;
        this.errorMessage = '';
        this.renderMessage();
        this.updateActionAvailability();
      },
    });
    this.addToRoot(this.slotList);
    this.registerControl(this.slotList, { initialFocus: true });

    this.messageLabel = new Label(scene, 20, 182, '', {
      tint: COLORS.textMuted,
    });
    this.addToRoot(this.messageLabel);

    const actionY = 210;
    this.saveButton = new Button(scene, 20, actionY, {
      id: 'save-slot',
      label: 'Save',
      width: 116,
      height: 24,
      kind: 'primary',
      onClick: () => this.handleSave(),
    });
    this.loadButton = new Button(scene, 140, actionY, {
      id: 'load-slot',
      label: 'Load',
      width: 116,
      height: 24,
      onClick: () => {
        void this.handleLoad();
      },
    });
    this.deleteButton = new Button(scene, 260, actionY, {
      id: 'delete-slot',
      label: 'Delete',
      width: 116,
      height: 24,
      kind: 'danger',
      onClick: () => this.handleDelete(),
    });
    this.exportButton = new Button(scene, 380, actionY, {
      id: 'export-slot',
      label: 'Export',
      width: 116,
      height: 24,
      onClick: () => {
        void this.handleExport();
      },
    });
    this.importButton = new Button(scene, 500, actionY, {
      id: 'import-slot',
      label: 'Import',
      width: 116,
      height: 24,
      onClick: () => this.handleImport(),
    });

    const footerY = 244;
    this.exportActiveButton = new Button(scene, 20, footerY, {
      id: 'export-active-session',
      label: 'Export Current Session',
      width: 198,
      height: 24,
      onClick: () => this.handleExportActive(),
    });
    this.continueButton = new Button(scene, 226, footerY, {
      id: 'continue-latest',
      label: 'Continue Latest',
      width: 150,
      height: 24,
      onClick: () => {
        void this.handleContinueLatest();
      },
    });
    this.closeButton = new Button(scene, 384, footerY, {
      id: 'close-save-load',
      label: 'Close',
      width: 120,
      height: 24,
      onClick: deps.onClose,
    });
    const hint1 = new Label(
      scene,
      20,
      280,
      'Up/Down: Select slot   Left/Right: Actions   Enter / E / Space: Activate',
      { tint: COLORS.textDim },
    );
    const hint2 = new Label(
      scene,
      20,
      292,
      'Autosave supports Load / Delete / Export only. Slot import/export needs storage.',
      { tint: COLORS.textDim },
    );
    this.addToRoot(
      this.saveButton,
      this.loadButton,
      this.deleteButton,
      this.exportButton,
      this.importButton,
      this.exportActiveButton,
      this.continueButton,
      this.closeButton,
      hint1,
      hint2,
    );
    this.registerControl(this.saveButton);
    this.registerControl(this.loadButton);
    this.registerControl(this.deleteButton);
    this.registerControl(this.exportButton);
    this.registerControl(this.importButton);
    this.registerControl(this.exportActiveButton);
    this.registerControl(this.continueButton);
    this.registerControl(this.closeButton);

    this.updateListItems();
    this.updateActionAvailability();
    this.renderMessage();
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onDomKeyDown);
    }
    void this.refreshSlots();
  }

  /**
   * Trusted keyboard gesture path: keep the hidden file input click synchronous
   * with the OS key event (Safari/Firefox file-picker activation rules) and
   * remove the queued key so the frame-loop router does not activate twice.
   */
  private readonly onDomKeyDown = (event: KeyboardEvent): void => {
    if (this.isDestroyed() || this.busy || this.storageBlocked) return;
    const target = event.target as
      | (HTMLElement & { isContentEditable?: boolean })
      | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable === true)
    ) {
      return;
    }
    const code = activationKeyFromDomEvent(event);
    if (!code) return;
    if (this.confirmModal) {
      if (
        this.confirmIsImport &&
        this.confirmModal.getFocusedButtonId() === 'confirm-ok'
      ) {
        const consumed = this.deps.discardQueuedKey?.(code) ?? false;
        if (consumed) {
          event.preventDefault();
          this.confirmModal.activateFocused();
        }
      }
      return;
    }
    const focused = this.getFocusedControl();
    if (
      focused?.id === this.importButton.id &&
      focused.isEnabled()
    ) {
      const consumed = this.deps.discardQueuedKey?.(code) ?? false;
      if (consumed) {
        event.preventDefault();
        this.handleImport();
      }
    }
  };

  private selectedView(): SaveSlotView | undefined {
    return this.views[this.selectedIndex];
  }

  private getSlotTitle(slotId: SaveSlotId): string {
    if (slotId === 'autosave') return 'Autosave';
    return `Slot ${slotId.replace('slot-', '')}`;
  }

  private buildListItems() {
    return this.views.map((view) => ({
      id: view.slotId,
      label: view.title,
      detail: this.storageBlocked
        ? 'Storage unavailable'
        : truncateText(view.lines.join('  |  '), 92),
      ...(view.badge ? { badge: view.badge } : {}),
    }));
  }

  private updateListItems(): void {
    this.slotList.setItems(this.buildListItems(), this.selectedIndex);
    const clamped = Math.min(
      Math.max(0, this.views.length - 1),
      Math.max(0, this.selectedIndex),
    );
    this.selectedIndex = clamped;
    this.slotList.setSelectedIndex(clamped);
  }

  private updateActionAvailability(): void {
    if (this.isDestroyed()) return;
    const view = this.selectedView();
    const storageOk = !this.storageBlocked;
    const notBusy = !this.busy;
    const allowSave = this.deps.allowSave !== false;
    this.saveButton.setEnabled(
      storageOk &&
        notBusy &&
        allowSave &&
        Boolean(view?.canSave) &&
        this.deps.canSave(),
    );
    this.loadButton.setEnabled(
      storageOk && notBusy && Boolean(view?.canLoad),
    );
    this.deleteButton.setEnabled(
      storageOk && notBusy && Boolean(view?.canDelete),
    );
    this.exportButton.setEnabled(
      storageOk && notBusy && Boolean(view?.canExport),
    );
    this.importButton.setEnabled(
      storageOk && notBusy && Boolean(view?.canImport),
    );
    this.exportActiveButton.setEnabled(
      notBusy && this.deps.hasActiveSession(),
    );
    this.continueButton.setEnabled(
      storageOk &&
        notBusy &&
        Boolean(this.deps.onContinueLatest) &&
        selectContinueCandidate(this.slots) !== undefined,
    );
    this.closeButton.setEnabled(true);
  }

  private renderMessage(): void {
    if (this.isDestroyed()) return;
    if (this.storageBlocked) {
      const suffix = this.deps.hasActiveSession()
        ? ' Export Current Session still works without storage.'
        : '';
      const message = `${this.storageMessage || 'Save storage is unavailable.'}${suffix}`;
      this.messageLabel.setText(wrapTextLimited(message, 96, 2));
      this.messageLabel.setTint(COLORS.warning);
      return;
    }
    if (this.errorMessage) {
      this.messageLabel.setText(wrapTextLimited(this.errorMessage, 96, 2));
      this.messageLabel.setTint(COLORS.danger);
      return;
    }
    if (this.statusMessage) {
      this.messageLabel.setText(wrapTextLimited(this.statusMessage, 96, 2));
      this.messageLabel.setTint(COLORS.success);
      return;
    }
    this.messageLabel.setText('');
  }

  private formatError(error: unknown): string {
    if (error instanceof SaveStorageError) {
      if (error.code === 'quota') {
        return `Storage quota exceeded. Existing saves were kept. (${error.message})`;
      }
      return error.message;
    }
    if (error instanceof Error) return error.message;
    return String(error);
  }

  private markStorageBlocked(error: unknown): void {
    const message = this.formatError(error);
    this.storageBlocked = true;
    if (
      error instanceof SaveStorageError &&
      error.code === 'unavailable'
    ) {
      this.storageMessage = `Storage unavailable - slot actions are disabled. ${message}`;
    } else {
      this.storageMessage = `Storage error - slot actions are disabled. ${message}`;
    }
    this.errorMessage = '';
    this.views = selectSaveSlotViews([]);
    this.slots = [];
    this.updateListItems();
    this.renderMessage();
    this.updateActionAvailability();
  }

  private async refreshSlots(): Promise<void> {
    try {
      const slots = await this.deps.listSlots();
      if (this.isDestroyed()) return;
      const currentSlotId = this.selectedView()?.slotId;
      this.storageBlocked = false;
      this.storageMessage = '';
      this.slots = slots;
      this.views = selectSaveSlotViews(slots);
      if (currentSlotId) {
        const index = this.views.findIndex((view) => view.slotId === currentSlotId);
        if (index >= 0) this.selectedIndex = index;
      }
      this.selectedIndex = Math.min(
        Math.max(0, this.views.length - 1),
        Math.max(0, this.selectedIndex),
      );
      this.updateListItems();
      this.renderMessage();
      this.updateActionAvailability();
    } catch (error) {
      if (this.isDestroyed()) return;
      this.markStorageBlocked(error);
    }
  }

  private showConfirm(options: ConfirmOptions): void {
    if (this.confirmModal) return;
    this.confirmReturnToken = this.getFocusToken();
    this.confirmIsImport = options.purpose === 'import';
    const cancel = new Modal(this.scene, {
      title: options.title,
      message: options.message,
      width: 340,
      height: 150,
      buttons: [
        {
          id: 'confirm-cancel',
          label: 'Cancel',
          onClick: () => {
            this.closeConfirm(true);
          },
        },
        {
          id: 'confirm-ok',
          label: options.confirmLabel,
          kind: options.danger ? 'danger' : 'primary',
          onClick: () => {
            const callback = options.onConfirm;
            this.closeConfirm(true);
            callback();
          },
        },
      ],
    });
    this.confirmModal = cancel;
    this.addToRoot(cancel);
  }

  private closeConfirm(restoreFocus: boolean): void {
    if (!this.confirmModal) return;
    const modal = this.confirmModal;
    this.confirmModal = undefined;
    this.confirmIsImport = false;
    modal.destroy(true);
    if (restoreFocus && this.confirmReturnToken) {
      this.focusByToken(this.confirmReturnToken);
    }
    this.confirmReturnToken = undefined;
  }

  private handleSave(): void {
    if (this.busy || this.storageBlocked) return;
    const view = this.selectedView();
    if (!view || !view.canSave || !this.deps.canSave() || this.deps.allowSave === false) {
      return;
    }
    const slotId = view.slotId;
    if (view.requiresOverwrite) {
      this.showConfirm({
        title: 'Overwrite save?',
        message: `${this.getSlotTitle(slotId)} already contains a save. Overwrite it?`,
        confirmLabel: 'Overwrite',
        onConfirm: () => {
          void this.performSave(slotId);
        },
      });
      return;
    }
    void this.performSave(slotId);
  }

  private async performSave(slotId: SaveSlotId): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.updateActionAvailability();
    try {
      await this.deps.saveSlot(slotId);
      if (this.isDestroyed()) return;
      this.errorMessage = '';
      this.statusMessage = `Saved to ${this.getSlotTitle(slotId)}.`;
      await this.refreshSlots();
      this.deps.onSlotsChanged?.();
    } catch (error) {
      if (this.isDestroyed()) return;
      this.statusMessage = '';
      this.handleOperationError(error);
    } finally {
      if (!this.isDestroyed()) {
        this.busy = false;
        this.renderMessage();
        this.updateActionAvailability();
      }
    }
  }

  private handleOperationError(error: unknown): void {
    if (
      error instanceof SaveStorageError &&
      error.code === 'unavailable'
    ) {
      this.markStorageBlocked(error);
      return;
    }
    this.errorMessage = this.formatError(error);
    this.renderMessage();
  }

  private async handleLoad(): Promise<void> {
    if (this.busy || this.storageBlocked) return;
    const view = this.selectedView();
    if (!view || !view.canLoad) return;
    this.busy = true;
    this.errorMessage = '';
    this.updateActionAvailability();
    try {
      await this.deps.loadSlot(view.slotId);
      if (this.isDestroyed()) return;
      this.deps.onLoaded(view.slotId);
    } catch (error) {
      if (this.isDestroyed()) return;
      this.handleOperationError(error);
    } finally {
      if (!this.isDestroyed()) {
        this.busy = false;
        this.renderMessage();
        this.updateActionAvailability();
      }
    }
  }

  private handleDelete(): void {
    if (this.busy || this.storageBlocked) return;
    const view = this.selectedView();
    if (!view || !view.canDelete) return;
    const slotId = view.slotId;
    this.showConfirm({
      title: 'Delete save?',
      message: `Delete ${this.getSlotTitle(slotId)}? This cannot be undone.`,
      confirmLabel: 'Delete',
      danger: true,
      onConfirm: () => {
        void this.performDelete(slotId);
      },
    });
  }

  private async performDelete(slotId: SaveSlotId): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.updateActionAvailability();
    try {
      await this.deps.deleteSlot(slotId);
      if (this.isDestroyed()) return;
      this.errorMessage = '';
      this.statusMessage = `Deleted ${this.getSlotTitle(slotId)}.`;
      await this.refreshSlots();
      this.deps.onSlotsChanged?.();
    } catch (error) {
      if (this.isDestroyed()) return;
      this.statusMessage = '';
      this.handleOperationError(error);
    } finally {
      if (!this.isDestroyed()) {
        this.busy = false;
        this.renderMessage();
        this.updateActionAvailability();
      }
    }
  }

  private async handleExport(): Promise<void> {
    if (this.busy || this.storageBlocked) return;
    const view = this.selectedView();
    if (!view || !view.canExport) return;
    const slotId = view.slotId;
    this.busy = true;
    this.errorMessage = '';
    this.updateActionAvailability();
    try {
      const json = await this.deps.exportSlot(slotId);
      if (this.isDestroyed()) return;
      this.deps.downloadJson(exportSaveFilename(slotId), json);
      this.statusMessage = `Exported ${this.getSlotTitle(slotId)}.`;
    } catch (error) {
      if (this.isDestroyed()) return;
      this.statusMessage = '';
      this.handleOperationError(error);
    } finally {
      if (!this.isDestroyed()) {
        this.busy = false;
        this.renderMessage();
        this.updateActionAvailability();
      }
    }
  }

  private handleExportActive(): void {
    if (this.busy || !this.deps.hasActiveSession()) return;
    this.errorMessage = '';
    try {
      const json = this.deps.exportActiveSession();
      this.deps.downloadJson('candyland-active-session.json', json);
      this.statusMessage = 'Exported current session.';
    } catch (error) {
      this.statusMessage = '';
      this.errorMessage = this.formatError(error);
    }
    this.renderMessage();
  }

  private handleImport(): void {
    if (this.busy || this.storageBlocked) return;
    const view = this.selectedView();
    if (!view || !view.canImport) return;
    const slotId = view.slotId;
    if (view.requiresOverwrite) {
      this.showConfirm({
        title: 'Overwrite with import?',
        message: `Importing into ${this.getSlotTitle(slotId)} will overwrite its current save. Continue?`,
        confirmLabel: 'Import',
        purpose: 'import',
        onConfirm: () => {
          this.startImportPicker(slotId);
        },
      });
      return;
    }
    this.startImportPicker(slotId);
  }

  /**
   * Must be called synchronously from the Import gesture handler (or the
   * confirmation dialog's confirm handler) so the hidden input click remains
   * inside the trusted user activation.
   */
  private startImportPicker(slotId: SaveSlotId): void {
    if (this.busy || this.storageBlocked) return;
    let pickerPromise: Promise<FilePickerResult>;
    try {
      // The file picker invokes input.click() synchronously before returning.
      pickerPromise = this.deps.filePicker.pickFile();
    } catch (error) {
      this.errorMessage = this.formatError(error);
      this.renderMessage();
      return;
    }
    this.busy = true;
    this.errorMessage = '';
    this.statusMessage = 'Choose a save file...';
    this.renderMessage();
    this.updateActionAvailability();

    pickerPromise.then(
      (result) => {
        if (this.isDestroyed()) return;
        this.busy = false;
        this.updateActionAvailability();
        this.restoreFocus(this.importButton.id);
        if (result.status === 'cancelled') {
          this.statusMessage = 'Import cancelled.';
          this.renderMessage();
          return;
        }
        void this.performImport(slotId, result.text);
      },
      (error: unknown) => {
        if (this.isDestroyed()) return;
        this.busy = false;
        this.statusMessage = '';
        this.errorMessage = this.formatError(error);
        this.updateActionAvailability();
        this.restoreFocus(this.importButton.id);
        this.renderMessage();
      },
    );
  }

  private async performImport(
    targetSlotId: SaveSlotId,
    jsonText: string,
  ): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.updateActionAvailability();
    try {
      await this.deps.importSlot(jsonText, targetSlotId);
      if (this.isDestroyed()) return;
      this.errorMessage = '';
      this.statusMessage = `Imported into ${this.getSlotTitle(targetSlotId)}.`;
      await this.refreshSlots();
      this.deps.onSlotsChanged?.();
    } catch (error) {
      if (this.isDestroyed()) return;
      this.statusMessage = '';
      if (error instanceof SaveStorageError && error.code === 'unavailable') {
        this.markStorageBlocked(error);
      } else {
        // Invalid imports must never overwrite existing data; keep slots intact.
        this.errorMessage = `Import failed: ${this.formatError(error)}`;
      }
    } finally {
      if (!this.isDestroyed()) {
        this.busy = false;
        this.updateActionAvailability();
        this.restoreFocus(this.importButton.id);
        this.renderMessage();
      }
    }
  }

  private async handleContinueLatest(): Promise<void> {
    if (this.busy || this.storageBlocked || !this.deps.onContinueLatest) return;
    if (!selectContinueCandidate(this.slots)) return;
    this.busy = true;
    this.errorMessage = '';
    this.updateActionAvailability();
    try {
      await this.deps.onContinueLatest();
    } catch (error) {
      if (this.isDestroyed()) return;
      this.handleOperationError(error);
    } finally {
      if (!this.isDestroyed()) {
        this.busy = false;
        this.renderMessage();
        this.updateActionAvailability();
      }
    }
  }

  override handleBack(): void {
    if (this.confirmModal) {
      this.closeConfirm(true);
      return;
    }
    super.handleBack();
  }

  override destroy(): void {
    if (this.isDestroyed()) return;
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onDomKeyDown);
    }
    super.destroy();
  }

  override moveFocus(direction: 'up' | 'down' | 'left' | 'right'): void {
    if (this.confirmModal) {
      this.confirmModal.handleDirection(direction);
      return;
    }
    super.moveFocus(direction);
  }

  override activateFocused(): void {
    if (this.confirmModal) {
      this.confirmModal.activateFocused();
      return;
    }
    super.activateFocused();
  }
}
