import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import type { ChannelId, ItemId, NpcId } from '@core/types/ids';
import { COLORS } from '../theme/colors';
import { wrapText } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import { QuantitySelector } from '../widgets/QuantitySelector';
import {
  selectDefaultSaleCandyId,
  selectOwnedSaleCandyIds,
  selectSaleView,
  type SaleView,
} from '../selectors/sale-selectors';
import { shouldConfirmFromQuantityActivation } from '../controls';
import { ScreenBase } from './ScreenBase';

export interface SaleScreenOptions {
  channelId: ChannelId;
  npcId: NpcId;
  content: ContentRegistry;
  getState: () => GameState;
  onConfirm: (candyId: ItemId, quantity: number) => Promise<string | undefined>;
  onClose: () => void;
}

/** Street sale screen with stock-limited quantity and deterministic previews. */
export class SaleScreen extends ScreenBase {
  private readonly options: SaleScreenOptions;
  private readonly quantitySelector: QuantitySelector;
  private readonly detailsLabel: Label;
  private readonly previewLabel: Label;
  private readonly messageLabel: Label;
  private readonly confirmButton: Button;
  private readonly changeCandyButton: Button;
  private readonly ownedCandyIds: ItemId[];
  private selectedCandyId: ItemId;
  private quantity: number;
  private submitting = false;

  constructor(scene: Phaser.Scene, options: SaleScreenOptions) {
    super(scene);
    this.setRequestClose(options.onClose);
    this.options = options;
    const state = options.getState();
    this.ownedCandyIds = selectOwnedSaleCandyIds(state, options.content);
    const candyId = selectDefaultSaleCandyId(
      options.content,
      state,
      options.npcId,
    );
    if (!candyId) {
      throw new Error('Sale screen requires a candy definition.');
    }
    this.selectedCandyId = candyId;
    const initialView = selectSaleView(state, options.content, {
      channelId: options.channelId,
      npcId: options.npcId,
      candyId,
      quantity: 1,
    });
    this.quantity = initialView.outOfStock ? 0 : 1;
    const candy = options.content.getCandy(candyId);

    const x = 84;
    const y = 26;
    const width = 472;
    const height = 308;
    const innerX = x + 16;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, innerX, y + 10, 'Street Sale', {
      size: 16,
      tint: COLORS.accent,
    });
    const hint = new Label(scene, x + width - 16, y + 14, 'Esc: Cancel', {
      tint: COLORS.textDim,
      originX: 1,
    });
    this.detailsLabel = new Label(
      scene,
      innerX,
      y + 42,
      `Candy: ${candy.name}    Owned: ${initialView.ownedQuantity}    Heat: ${state.heat}`,
      { tint: COLORS.text },
    );
    this.changeCandyButton = new Button(scene, x + width - 140, y + 36, {
      id: 'sale-change-candy',
      label: 'Change Candy',
      width: 124,
      height: 20,
      kind: 'default',
      onClick: () => this.cycleCandy(),
    });
    const quantityTag = new Label(scene, innerX, y + 76, 'Quantity:', {
      tint: COLORS.textMuted,
    });
    this.quantitySelector = new QuantitySelector(
      scene,
      innerX + 86,
      y + 68,
      {
        id: 'sale-quantity',
        min: initialView.outOfStock ? 0 : 1,
        max: initialView.outOfStock ? 0 : initialView.maxQuantity,
        value: this.quantity,
        width: 132,
        height: 24,
        enabled: !initialView.outOfStock,
        onChange: (value) => {
          this.quantity = value;
          this.updatePreview();
        },
      },
    );
    this.previewLabel = new Label(scene, innerX, y + 108, '', {
      tint: COLORS.text,
    });
    this.messageLabel = new Label(scene, innerX, y + 196, '', {
      tint: COLORS.warning,
    });
    this.addToRoot(
      panel,
      title,
      hint,
      this.detailsLabel,
      this.changeCandyButton,
      quantityTag,
      this.quantitySelector,
      this.previewLabel,
      this.messageLabel,
    );

    this.confirmButton = new Button(scene, innerX, y + 244, {
      id: 'sale-confirm',
      label: 'Sell',
      width: 150,
      height: 24,
      kind: 'primary',
      onClick: () => {
        void this.confirm();
      },
    });
    const cancel = new Button(scene, innerX + 166, y + 244, {
      id: 'sale-cancel',
      label: 'Cancel',
      width: 120,
      height: 24,
      onClick: options.onClose,
    });
    const controlsHint = new Label(
      scene,
      innerX,
      y + 278,
      'Left/Right: Quantity   Enter / E / Space: Confirm',
      { tint: COLORS.textDim },
    );
    this.addToRoot(this.confirmButton, cancel, controlsHint);
    this.changeCandyButton.setEnabled(this.ownedCandyIds.length > 1);
    this.registerControl(this.quantitySelector, {
      initialFocus: !initialView.outOfStock,
    });
    this.registerControl(this.changeCandyButton);
    this.registerControl(this.confirmButton);
    this.registerControl(cancel);

    this.updatePreview();
    if (initialView.outOfStock) {
      this.focusFirstEnabled();
    }
  }

  private currentView(): SaleView {
    const state = this.options.getState();
    return selectSaleView(state, this.options.content, {
      channelId: this.options.channelId,
      npcId: this.options.npcId,
      candyId: this.selectedCandyId,
      quantity: this.quantity,
    });
  }

  private cycleCandy(): void {
    if (this.ownedCandyIds.length <= 1) return;
    const currentIndex = this.ownedCandyIds.indexOf(this.selectedCandyId);
    const nextIndex = (currentIndex + 1) % this.ownedCandyIds.length;
    const nextId = this.ownedCandyIds[nextIndex];
    if (!nextId) return;
    this.selectedCandyId = nextId;
    this.selectCandy(nextId);
  }

  private selectCandy(candyId: ItemId): void {
    const state = this.options.getState();
    const view = selectSaleView(state, this.options.content, {
      channelId: this.options.channelId,
      npcId: this.options.npcId,
      candyId,
      quantity: 1,
    });
    this.quantity = view.outOfStock ? 0 : 1;
    this.quantitySelector.setRange(
      view.outOfStock ? 0 : 1,
      view.outOfStock ? 0 : view.maxQuantity,
      this.quantity,
    );
    this.quantitySelector.setEnabled(!view.outOfStock);
    this.detailsLabel.setText(
      `Candy: ${view.candyName}    Owned: ${view.ownedQuantity}    Heat: ${state.heat}`,
    );
    this.messageLabel.setText('');
    this.updatePreview();
  }

  private updatePreview(): void {
    if (this.isDestroyed()) return;
    const view = this.currentView();
    if (view.outOfStock || !view.preview) {
      this.previewLabel.setText('Out of stock - no candy available to sell.');
      this.previewLabel.setTint(COLORS.danger);
      this.messageLabel.setText(
        view.error ? wrapText(view.error, 72) : 'Out of stock.',
      );
      this.messageLabel.setTint(COLORS.warning);
      this.confirmButton.setEnabled(false);
      return;
    }
    const preview = view.preview;
    this.previewLabel.setText(
      [
        `Unit price: $${preview.unitPrice}    Total: $${preview.totalProceeds}`,
        `Success chance: ${preview.successPercent}%    Risk: +${preview.successRiskAdded} heat (success) / +${preview.rejectedRiskAdded} (rejected)`,
        `Heat preview: ${view.heat} -> ${preview.successHeatPreview} success / ${view.heat} -> ${preview.rejectedHeatPreview} rejected`,
      ].join('\n'),
    );
    this.previewLabel.setTint(COLORS.text);
    this.messageLabel.setText('');
    this.confirmButton.setEnabled(view.confirmAvailable && !this.submitting);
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
      void this.confirm();
      return;
    }
    super.activateFocused();
  }

  private async confirm(): Promise<void> {
    if (this.submitting) return;
    const view = this.currentView();
    if (!view.confirmAvailable) {
      this.messageLabel.setText(
        wrapText(view.error ?? 'Cannot sell that quantity.', 72),
      );
      this.messageLabel.setTint(COLORS.danger);
      return;
    }
    this.submitting = true;
    this.confirmButton.setEnabled(false);
    const error = await this.options.onConfirm(view.candyId, view.quantity);
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (error) {
      this.messageLabel.setText(wrapText(error, 72));
      this.messageLabel.setTint(COLORS.danger);
      this.confirmButton.setEnabled(true);
    }
  }
}
