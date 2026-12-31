import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import type { InteractionId } from '@core/types/ids';
import { COLORS } from '../theme/colors';
import { wrapText } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import { TextInput } from '../widgets/TextInput';
import {
  selectCharityView,
  validateDonationInput,
} from '../selectors/risk-selectors';
import { shouldConfirmFromTextEntryActivation } from '../controls';
import { ScreenBase } from './ScreenBase';

export interface CharityScreenOptions {
  charityId: InteractionId;
  content: ContentRegistry;
  getState: () => GameState;
  onConfirm: (amount: number) => Promise<string | undefined>;
  onClose: () => void;
}

export class CharityScreen extends ScreenBase {
  private readonly options: CharityScreenOptions;
  private readonly amountInput: TextInput;
  private readonly messageLabel: Label;
  private readonly previewLabel: Label;
  private submitting = false;

  constructor(scene: Phaser.Scene, options: CharityScreenOptions) {
    super(scene);
    this.setRequestClose(options.onClose);
    this.options = options;
    const state = options.getState();
    const view = selectCharityView(state, options.content, options.charityId);

    const x = 88;
    const y = 24;
    const width = 464;
    const height = 312;
    const innerX = x + 16;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, innerX, y + 10, view.charityName, {
      size: 16,
      tint: COLORS.accent,
    });
    const hint = new Label(scene, x + width - 16, y + 14, 'Esc: Cancel', {
      tint: COLORS.textDim,
      originX: 1,
    });
    const balance = new Label(
      scene,
      innerX,
      y + 44,
      [
        `Money: $${view.money}    Heat: ${view.heat}    Reputation: ${view.reputation}`,
        `Minimum donation: $${view.minDonation}  ($${view.moneyPerHeatPoint} per heat, $${view.moneyPerReputationPoint} per reputation)`,
      ].join('\n'),
      { tint: COLORS.text },
    );
    const amountTag = new Label(scene, innerX, y + 118, 'Amount: $', {
      tint: COLORS.textMuted,
    });
    this.amountInput = new TextInput(scene, innerX + 72, y + 110, {
      id: 'charity-amount',
      value: '',
      placeholder: String(view.minDonation),
      maxLength: 8,
      width: 140,
      height: 24,
      allowedChars: /[0-9.-]/,
      onChange: () => {
        this.updatePreview();
      },
    });
    this.previewLabel = new Label(scene, innerX, y + 146, '', {
      tint: COLORS.text,
    });
    this.messageLabel = new Label(scene, innerX, y + 174, '', {
      tint: COLORS.warning,
    });
    this.addToRoot(
      panel,
      title,
      hint,
      balance,
      amountTag,
      this.amountInput,
      this.previewLabel,
      this.messageLabel,
    );

    this.registerControl(this.amountInput, { initialFocus: true });
    let quickX = innerX;
    view.quickAmounts.forEach((amount, index) => {
      const button = new Button(scene, quickX, y + 198, {
        id: `charity-quick-${index}`,
        label: `$${amount}`,
        width: 68,
        height: 22,
        onClick: () => {
          this.amountInput.setValue(String(amount));
          this.updatePreview();
        },
      });
      quickX += 76;
      this.addToRoot(button);
      this.registerControl(button);
    });

    const confirm = new Button(scene, innerX, y + 240, {
      id: 'charity-confirm',
      label: 'Donate',
      width: 150,
      height: 24,
      kind: 'primary',
      onClick: () => {
        void this.confirm();
      },
    });
    const cancel = new Button(scene, innerX + 166, y + 240, {
      id: 'charity-cancel',
      label: 'Cancel',
      width: 120,
      height: 24,
      onClick: options.onClose,
    });
    const controlsHint = new Label(
      scene,
      innerX,
      y + 276,
      'Type amount   Enter / E / Space: Confirm   Esc: Cancel',
      { tint: COLORS.textDim },
    );
    this.addToRoot(confirm, cancel, controlsHint);
    this.registerControl(confirm);
    this.registerControl(cancel);
    this.updatePreview();
  }

  private validation() {
    return validateDonationInput(
      this.amountInput.getValue(),
      this.options.getState(),
      this.options.content,
    );
  }

  private updatePreview(): void {
    if (this.isDestroyed()) return;
    const raw = this.amountInput.getValue().trim();
    if (raw.length === 0) {
      this.previewLabel.setText('Enter an amount or choose a quick amount.');
      this.previewLabel.setTint(COLORS.textMuted);
      this.messageLabel.setText('');
      return;
    }
    const validation = this.validation();
    if (!validation.valid) {
      this.previewLabel.setText('');
      this.messageLabel.setText(validation.error ?? 'Invalid donation.');
      this.messageLabel.setTint(COLORS.warning);
      return;
    }
    this.messageLabel.setText('');
    this.previewLabel.setText(
      `Donate $${validation.amount}: Heat -${validation.heatReduced} -> ${validation.heatAfter}, Rep +${validation.reputationGained} -> ${validation.reputationAfter}`,
    );
    this.previewLabel.setTint(COLORS.success);
  }

  override handleTextEntryActivation(keyCode: string): boolean {
    const focused = this.getFocusedControl();
    if (
      shouldConfirmFromTextEntryActivation(
        focused?.id,
        this.amountInput.id,
        keyCode,
        this.amountInput.isEnabled(),
      )
    ) {
      void this.confirm();
      return true;
    }
    return false;
  }

  private async confirm(): Promise<void> {
    if (this.submitting) return;
    const validation = this.validation();
    if (!validation.valid || validation.amount === undefined) {
      this.messageLabel.setText(
        wrapText(validation.error ?? 'Invalid donation.', 72),
      );
      this.messageLabel.setTint(COLORS.danger);
      return;
    }
    this.submitting = true;
    const error = await this.options.onConfirm(validation.amount);
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (error) {
      this.messageLabel.setText(wrapText(error, 72));
      this.messageLabel.setTint(COLORS.danger);
    }
  }
}
