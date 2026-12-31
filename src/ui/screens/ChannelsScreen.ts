import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import type { ChannelId, ItemId } from '@core/types/ids';
import { COLORS } from '../theme/colors';
import { wrapTextLimited } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { ListView } from '../widgets/ListView';
import { Panel } from '../widgets/Panel';
import { QuantitySelector } from '../widgets/QuantitySelector';
import {
  describeChannelDetails,
  selectChannelOrderView,
  selectChannelsView,
  selectInitialChannelIndex,
  type ChannelOrderView,
  type ChannelRowView,
  type ChannelsView,
} from '../selectors/channel-selectors';
import { shouldConfirmFromQuantityActivation } from '../controls';
import { ScreenBase } from './ScreenBase';

export interface ChannelsScreenOptions {
  content: ContentRegistry;
  getState: () => GameState;
  onUnlock: (channelId: ChannelId) => Promise<string | undefined>;
  onRunOrder: (
    channelId: ChannelId,
    candyId: ItemId,
    quantity: number,
  ) => Promise<string | undefined>;
  onClose: () => void;
}

/** Pause-submenu channel manager for unlocking channels and running passive orders. */
export class ChannelsScreen extends ScreenBase {
  private readonly options: ChannelsScreenOptions;
  private view!: ChannelsView;
  private readonly channelList: ListView;
  private readonly statsLabel: Label;
  private readonly detailsLabel: Label;
  private readonly previewLabel: Label;
  private readonly candyLabel: Label;
  private readonly changeCandyButton: Button;
  private readonly quantityTag: Label;
  private readonly quantitySelector: QuantitySelector;
  private readonly messageLabel: Label;
  private readonly actionButton: Button;
  private selectedIndex = -1;
  private selectedChannelId: ChannelId | undefined;
  private selectedCandyId: ItemId | undefined;
  private quantity = 1;
  private submitError: string | undefined;
  private submitting = false;

  constructor(scene: Phaser.Scene, options: ChannelsScreenOptions) {
    super(scene);
    this.options = options;
    this.setRequestClose(options.onClose);

    const x = 64;
    const y = 12;
    const width = 512;
    const height = 336;
    const innerX = x + 16;
    const innerWidth = width - 32;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, innerX, y + 10, 'Channels', {
      size: 16,
      tint: COLORS.accent,
    });
    const hint = new Label(scene, x + width - 16, y + 14, 'Esc: Back', {
      tint: COLORS.textDim,
      originX: 1,
    });
    this.statsLabel = new Label(scene, innerX, y + 32, '', {
      tint: COLORS.text,
    });
    this.addToRoot(panel, title, hint, this.statsLabel);

    this.channelList = new ListView(scene, innerX, y + 50, {
      id: 'channels-list',
      width: innerWidth,
      itemHeight: 32,
      maxVisibleRows: 4,
      activateOnClick: false,
      onSelectionChange: (_item, index) => {
        if (index < 0) return;
        this.selectedIndex = index;
        this.selectedChannelId = this.view.channels[index]?.id;
        this.selectedCandyId = undefined;
        this.quantity = 1;
        this.submitError = undefined;
        this.updateSelection();
      },
      onActivate: (item) => {
        const index = this.view.channels.findIndex(
          (channel) => channel.id === item.id,
        );
        if (index >= 0) {
          this.selectedIndex = index;
          this.selectedChannelId = this.view.channels[index]?.id;
        }
        this.triggerPrimaryAction();
      },
    });
    this.addToRoot(this.channelList);
    this.registerControl(this.channelList, { initialFocus: true });

    this.detailsLabel = new Label(scene, innerX, y + 182, '', {
      tint: COLORS.textMuted,
    });
    this.previewLabel = new Label(scene, innerX, y + 204, '', {
      tint: COLORS.text,
    });
    this.candyLabel = new Label(scene, innerX, y + 231, '', {
      tint: COLORS.text,
    });
    this.changeCandyButton = new Button(scene, x + width - 16 - 124, y + 226, {
      id: 'channels-change-candy',
      label: 'Change Candy',
      width: 124,
      height: 18,
      onClick: () => this.cycleCandy(),
    });
    this.quantityTag = new Label(scene, innerX, y + 256, 'Quantity:', {
      tint: COLORS.textMuted,
    });
    this.quantitySelector = new QuantitySelector(scene, innerX + 86, y + 250, {
      id: 'channels-quantity',
      min: 0,
      max: 0,
      value: 0,
      width: 132,
      height: 20,
      enabled: false,
      onChange: (value) => {
        this.quantity = value;
        this.submitError = undefined;
        this.updateSelection();
      },
    });
    this.messageLabel = new Label(scene, innerX, y + 274, '', {
      tint: COLORS.warning,
    });

    this.actionButton = new Button(scene, innerX, y + 290, {
      id: 'channels-action',
      label: 'Unlock',
      width: 150,
      height: 24,
      kind: 'primary',
      onClick: () => this.triggerPrimaryAction(),
    });
    const cancelButton = new Button(scene, innerX + 166, y + 290, {
      id: 'channels-cancel',
      label: 'Cancel',
      width: 120,
      height: 24,
      onClick: options.onClose,
    });
    const controlsHint = new Label(
      scene,
      innerX,
      y + 318,
      'Up/Down: Channel  Change Candy: Order candy  Left/Right: Quantity  Esc: Back',
      { tint: COLORS.textDim },
    );
    this.addToRoot(
      this.detailsLabel,
      this.previewLabel,
      this.candyLabel,
      this.changeCandyButton,
      this.quantityTag,
      this.quantitySelector,
      this.messageLabel,
      this.actionButton,
      cancelButton,
      controlsHint,
    );
    this.registerControl(this.changeCandyButton);
    this.registerControl(this.quantitySelector);
    this.registerControl(this.actionButton);
    this.registerControl(cancelButton);

    this.refreshView();
  }

  private selectedRow(): ChannelRowView | undefined {
    return this.view.channels[this.selectedIndex];
  }

  private currentOrder(): ChannelOrderView | undefined {
    const row = this.selectedRow();
    if (!row) return undefined;
    const state = this.options.getState();
    return selectChannelOrderView(state, this.options.content, {
      channelId: row.id,
      ...(this.selectedCandyId ? { candyId: this.selectedCandyId } : {}),
      quantity: this.quantity,
    });
  }

  private refreshView(preferredChannelId?: ChannelId): void {
    if (this.isDestroyed()) return;
    const state = this.options.getState();
    this.view = selectChannelsView(state, this.options.content);
    this.statsLabel.setText(
      `Money: $${this.view.money}    Inventory cap: ${this.view.inventoryCapacity}/item    Orders cost ${this.view.passiveSaleTimeCostMinutes} min`,
    );
    let preferredIndex = -1;
    const targetId = preferredChannelId ?? this.selectedChannelId;
    if (targetId) {
      preferredIndex = this.view.channels.findIndex(
        (channel) => channel.id === targetId,
      );
    }
    if (preferredIndex < 0) {
      preferredIndex = selectInitialChannelIndex(this.view);
    }
    if (this.view.channels.length === 0) {
      this.selectedIndex = -1;
      this.selectedChannelId = undefined;
      this.channelList.setItems([], -1);
      return;
    }
    this.selectedIndex = Math.max(0, preferredIndex);
    const selected = this.view.channels[this.selectedIndex];
    this.selectedChannelId = selected?.id;
    this.channelList.setItems(
      this.view.channels.map((channel) => ({
        id: channel.id,
        label: channel.name,
        detail: channel.detail,
        badge: channel.badge,
      })),
      this.selectedIndex,
    );
    this.selectedIndex = Math.max(0, this.channelList.getSelectedIndex());
    const current = this.view.channels[this.selectedIndex];
    this.selectedChannelId = current?.id;
    this.updateSelection();
  }

  private updateSelection(): void {
    if (this.isDestroyed()) return;
    const row = this.selectedRow();
    if (!row) {
      this.detailsLabel.setText('');
      this.previewLabel.setText('');
      this.candyLabel.setText('');
      this.clearMessage();
      this.actionButton.setEnabled(false);
      return;
    }
    this.detailsLabel.setText(
      wrapTextLimited(describeChannelDetails(row, this.options.content), 76, 2),
    );
    const order = this.currentOrder();
    if (!order) return;
    this.selectedCandyId = order.candyId;
    this.quantity = order.quantity;
    const isPassiveUnlocked = row.mode === 'passive' && row.unlocked;
    this.candyLabel.setText(
      order.candyName
        ? `Order candy: ${order.candyName}    Owned: ${order.ownedQuantity}`
        : 'Order candy: none',
    );
    const canSwitchCandy =
      order.ownedCandyIds.length > 1 ||
      (order.ownedCandyIds.length === 1 &&
        order.candyId !== order.ownedCandyIds[0]);
    this.changeCandyButton.setEnabled(
      isPassiveUnlocked && canSwitchCandy && !this.submitting,
    );
    const hasStock = !order.outOfStock && order.maxQuantity > 0;
    this.quantitySelector.setRange(
      hasStock ? 1 : 0,
      hasStock ? order.maxQuantity : 0,
      hasStock ? order.quantity : 0,
    );
    this.quantitySelector.setEnabled(isPassiveUnlocked && hasStock && !this.submitting);

    if (isPassiveUnlocked && order.preview) {
      const preview = order.preview;
      this.previewLabel.setText(
        [
          `Unit price: $${preview.unitPrice}    Total: $${preview.totalProceeds}`,
          `Success: ${preview.successPercent}%    Risk: +${preview.successRiskAdded} (success) / +${preview.rejectedRiskAdded} (rejected)`,
        ].join('\n'),
      );
      this.previewLabel.setTint(COLORS.text);
    } else if (row.active) {
      this.previewLabel.setText('Active channels are used from the world.');
      this.previewLabel.setTint(COLORS.textMuted);
    } else if (row.locked) {
      this.previewLabel.setText(`Unlock requirements: ${row.requirementText}`);
      this.previewLabel.setTint(COLORS.textMuted);
    } else if (order.error) {
      this.previewLabel.setText(order.error);
      this.previewLabel.setTint(COLORS.warning);
    } else {
      this.previewLabel.setText('');
    }

    if (row.locked) {
      this.actionButton.setLabel('Unlock');
      this.actionButton.setEnabled(
        row.canUnlock && !this.submitting,
      );
    } else if (isPassiveUnlocked) {
      this.actionButton.setLabel('Run Order');
      this.actionButton.setEnabled(
        order.confirmAvailable && !this.submitting,
      );
    } else {
      this.actionButton.setLabel('Active');
      this.actionButton.setEnabled(false);
    }
    this.applyInlineMessage(row, order);
  }

  private applyInlineMessage(
    row: ChannelRowView,
    order: ChannelOrderView,
  ): void {
    if (this.isDestroyed()) return;
    if (this.submitError) {
      this.setMessage(this.submitError, COLORS.danger);
      return;
    }
    if (row.locked) {
      if (row.unlockBlockedReason) {
        this.setMessage(row.unlockBlockedReason, COLORS.warning);
      } else {
        this.clearMessage();
      }
      return;
    }
    if (row.mode === 'active') {
      this.setMessage('Active channels are used from the world.', COLORS.textMuted);
      return;
    }
    if (order.error) {
      this.setMessage(order.error, COLORS.warning);
      return;
    }
    this.clearMessage();
  }

  private clearMessage(): void {
    if (this.isDestroyed()) return;
    this.messageLabel.setText('');
  }

  private setMessage(text: string, color: number): void {
    if (this.isDestroyed()) return;
    this.messageLabel.setText(wrapTextLimited(text, 76, 1));
    this.messageLabel.setTint(color);
  }

  private cycleCandy(): void {
    if (this.isDestroyed() || this.submitting) return;
    const order = this.currentOrder();
    if (!order || order.ownedCandyIds.length === 0) return;
    const canSwitch =
      order.ownedCandyIds.length > 1 ||
      order.candyId !== order.ownedCandyIds[0];
    if (!canSwitch) return;
    const currentIndex = order.candyId
      ? order.ownedCandyIds.indexOf(order.candyId)
      : -1;
    const nextIndex = (currentIndex + 1) % order.ownedCandyIds.length;
    const nextId = order.ownedCandyIds[nextIndex];
    if (!nextId) return;
    this.selectedCandyId = nextId;
    this.quantity = 1;
    this.submitError = undefined;
    this.updateSelection();
  }

  override activateFocused(): void {
    const focused = this.getFocusedControl();
    if (
      shouldConfirmFromQuantityActivation(
        focused?.id,
        this.quantitySelector.id,
        this.quantitySelector.isEnabled(),
      )
    ) {
      this.triggerPrimaryAction();
      return;
    }
    super.activateFocused();
  }

  private triggerPrimaryAction(): void {
    if (this.submitting) return;
    const row = this.selectedRow();
    if (!row) return;
    if (row.locked) {
      if (!row.canUnlock) {
        this.submitError =
          row.unlockBlockedReason ?? 'Unlock requirements are not met.';
        this.updateSelection();
        return;
      }
      void this.confirmUnlock(row);
      return;
    }
    if (row.mode === 'passive') {
      const order = this.currentOrder();
      if (!order || !order.confirmAvailable) {
        this.submitError =
          order?.error ?? 'Cannot run that order right now.';
        this.updateSelection();
        return;
      }
      void this.confirmOrder(row, order);
      return;
    }
    this.setMessage('Active channels are used from the world.', COLORS.textMuted);
  }

  private async confirmUnlock(row: ChannelRowView): Promise<void> {
    if (this.submitting) return;
    this.submitting = true;
    this.submitError = undefined;
    this.updateSelection();
    const error = await this.options.onUnlock(row.id);
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (error) {
      this.submitError = error;
      this.updateSelection();
      return;
    }
    this.selectedCandyId = undefined;
    this.quantity = 1;
    this.refreshView(row.id);
  }

  private async confirmOrder(
    row: ChannelRowView,
    order: ChannelOrderView,
  ): Promise<void> {
    if (this.submitting || !order.candyId) return;
    const candyId = order.candyId;
    const quantity = order.quantity;
    this.submitting = true;
    this.submitError = undefined;
    this.updateSelection();
    const error = await this.options.onRunOrder(row.id, candyId, quantity);
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (error) {
      this.submitError = error;
      this.updateSelection();
      return;
    }
    this.selectedCandyId = candyId;
    this.refreshView(row.id);
  }
}
