import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import type { InteractionId } from '@core/types/ids';
import { COLORS } from '../theme/colors';
import { wrapText } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import { QuantitySelector } from '../widgets/QuantitySelector';
import { selectSupplierView } from '../selectors/inventory-selectors';
import { shouldConfirmFromQuantityActivation } from '../controls';
import { ScreenBase } from './ScreenBase';

export interface SupplierScreenOptions {
  supplierId: InteractionId;
  content: ContentRegistry;
  getState: () => GameState;
  onConfirm: (quantity: number) => Promise<string | undefined>;
  onClose: () => void;
}

export class SupplierScreen extends ScreenBase {
  private readonly options: SupplierScreenOptions;
  private readonly totalLabel: Label;
  private readonly messageLabel: Label;
  private readonly quantitySelector: QuantitySelector;
  private submitting = false;

  constructor(scene: Phaser.Scene, options: SupplierScreenOptions) {
    super(scene);
    this.setRequestClose(options.onClose);
    this.options = options;
    const supplier = options.content.getSupplier(options.supplierId);
    const candy = options.content.getCandy(supplier.candyId);
    const state = options.getState();

    const x = 88;
    const y = 30;
    const width = 464;
    const height = 300;
    const innerX = x + 16;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, innerX, y + 10, supplier.name, {
      size: 16,
      tint: COLORS.accent,
    });
    const hint = new Label(scene, x + width - 16, y + 14, 'Esc: Cancel', {
      tint: COLORS.textDim,
      originX: 1,
    });
    this.addToRoot(panel, title, hint);

    const info = [
      `Candy: ${candy.name}`,
      `Unit cost: $${supplier.unitCost}    Money: $${state.money}`,
      `Owned: ${state.inventory[supplier.candyId] ?? 0} / ${options.content.balance.maxInventoryPerItem} cap`,
    ].join('\n');
    const infoLabel = new Label(scene, innerX, y + 44, info, {
      tint: COLORS.text,
    });
    const quantityTag = new Label(scene, innerX, y + 104, 'Quantity:', {
      tint: COLORS.textMuted,
    });

    this.quantitySelector = new QuantitySelector(
      scene,
      innerX + 86,
      y + 96,
      {
        id: 'supplier-quantity',
        min: 1,
        max: supplier.maxStock,
        value: 1,
        width: 132,
        height: 24,
        onChange: () => {
          this.updatePreview();
        },
      },
    );

    this.totalLabel = new Label(scene, innerX, y + 136, 'Total cost: $0', {
      tint: COLORS.text,
    });
    this.messageLabel = new Label(scene, innerX, y + 156, '', {
      tint: COLORS.warning,
    });
    this.addToRoot(
      infoLabel,
      quantityTag,
      this.quantitySelector,
      this.totalLabel,
      this.messageLabel,
    );

    const confirm = new Button(scene, innerX, y + 220, {
      id: 'supplier-confirm',
      label: 'Buy Stock',
      width: 150,
      height: 24,
      kind: 'primary',
      onClick: () => {
        void this.confirm();
      },
    });
    const cancel = new Button(scene, innerX + 166, y + 220, {
      id: 'supplier-cancel',
      label: 'Cancel',
      width: 120,
      height: 24,
      onClick: options.onClose,
    });
    const controlsHint = new Label(
      scene,
      innerX,
      y + 256,
      'Left/Right: Change quantity   Enter / E / Space: Confirm',
      { tint: COLORS.textDim },
    );
    this.addToRoot(confirm, cancel, controlsHint);
    this.registerControl(this.quantitySelector, { initialFocus: true });
    this.registerControl(confirm);
    this.registerControl(cancel);
    this.updatePreview();
  }

  private currentView() {
    const supplier = this.options.content.getSupplier(this.options.supplierId);
    const candy = this.options.content.getCandy(supplier.candyId);
    return selectSupplierView(
      this.options.getState(),
      supplier,
      candy.name,
      this.options.content.balance.maxInventoryPerItem,
      this.quantitySelector.getValue(),
    );
  }

  private updatePreview(): void {
    if (this.isDestroyed()) return;
    const view = this.currentView();
    this.totalLabel.setText(
      `Total cost: $${view.totalCost}    (owned ${view.owned}, cap ${view.stockCap})`,
    );
    if (view.validationError) {
      this.messageLabel.setText(wrapText(view.validationError, 70));
      this.messageLabel.setTint(COLORS.warning);
    } else {
      this.messageLabel.setText('Ready to buy.');
      this.messageLabel.setTint(COLORS.success);
    }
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
    if (!view.valid) {
      this.messageLabel.setText(
        wrapText(view.validationError ?? 'Purchase is invalid.', 70),
      );
      this.messageLabel.setTint(COLORS.danger);
      return;
    }
    this.submitting = true;
    const error = await this.options.onConfirm(view.quantity);
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (error) {
      this.messageLabel.setText(wrapText(error, 70));
      this.messageLabel.setTint(COLORS.danger);
    }
  }
}
