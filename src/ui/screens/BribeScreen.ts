import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import { COLORS } from '../theme/colors';
import { wrapTextLimited } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import {
  selectProactiveBribeView,
  type ProactiveBribeView,
} from '../selectors/justice-selectors';
import { ScreenBase } from './ScreenBase';

export type BribeOutcomeTone = 'success' | 'danger' | 'warning' | 'muted';

export interface BribeActionResult {
  error?: string;
  message?: string;
  tone?: BribeOutcomeTone;
}

export interface BribeScreenOptions {
  content: ContentRegistry;
  getState: () => GameState;
  onOfferBribe: () => Promise<BribeActionResult | undefined>;
  onClose: () => void;
}

/** Pause-submenu proactive bribery screen; stays open while playing after resolution. */
export class BribeScreen extends ScreenBase {
  private readonly options: BribeScreenOptions;
  private view!: ProactiveBribeView;
  private readonly statsLabel: Label;
  private readonly termsLabel: Label;
  private readonly eligibilityLabel: Label;
  private readonly messageLabel: Label;
  private readonly offerButton: Button;
  private submitMessage: { text: string; tint: number } | undefined;
  private submitting = false;

  constructor(scene: Phaser.Scene, options: BribeScreenOptions) {
    super(scene);
    this.options = options;
    this.setRequestClose(options.onClose);

    const x = 80;
    const y = 24;
    const width = 480;
    const height = 312;
    const innerX = x + 16;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, innerX, y + 10, 'Bribe', {
      size: 16,
      tint: COLORS.accent,
    });
    const hint = new Label(scene, x + width - 16, y + 14, 'Esc: Back', {
      tint: COLORS.textDim,
      originX: 1,
    });
    this.statsLabel = new Label(scene, innerX, y + 44, '', {
      tint: COLORS.text,
    });
    this.termsLabel = new Label(scene, innerX, y + 68, '', {
      tint: COLORS.text,
    });
    this.eligibilityLabel = new Label(scene, innerX, y + 104, '', {
      tint: COLORS.textMuted,
    });
    this.messageLabel = new Label(scene, innerX, y + 126, '', {
      tint: COLORS.danger,
    });
    const note = new Label(
      scene,
      innerX,
      y + 166,
      wrapTextLimited(
        'A failed proactive bribe raises heat and may trigger a police encounter.',
        72,
        2,
      ),
      { tint: COLORS.textMuted },
    );
    this.addToRoot(
      panel,
      title,
      hint,
      this.statsLabel,
      this.termsLabel,
      this.eligibilityLabel,
      this.messageLabel,
      note,
    );

    this.offerButton = new Button(scene, innerX, y + 208, {
      id: 'bribe-offer',
      label: 'Offer Bribe',
      width: 180,
      height: 24,
      kind: 'primary',
      onClick: () => {
        void this.submitOffer();
      },
    });
    const backButton = new Button(scene, innerX + 196, y + 208, {
      id: 'bribe-back',
      label: 'Back',
      width: 140,
      height: 24,
      onClick: options.onClose,
    });
    const controlsHint = new Label(
      scene,
      innerX,
      y + 244,
      'Enter / E / Space: Offer Bribe    Esc: Back',
      { tint: COLORS.textDim },
    );
    this.addToRoot(this.offerButton, backButton, controlsHint);
    this.registerControl(this.offerButton);
    this.registerControl(backButton);
    this.refreshView();
    this.focusFirstEnabled();
  }

  private refreshView(): void {
    if (this.isDestroyed()) return;
    this.view = selectProactiveBribeView(
      this.options.getState(),
      this.options.content,
    );
    this.statsLabel.setText(
      `Heat: ${this.view.heat} (${this.view.heatLabel})    Money: $${this.view.money}`,
    );
    this.termsLabel.setText(
      [
        `Cost: $${this.view.cost}    Success: ${this.view.successPercent}%    Time: ${this.view.timeCostMinutes} min`,
        `Success: -${this.view.heatReduction} heat    Failure: +${this.view.failureHeatIncrease} heat    Min heat: ${this.view.minHeat}`,
      ].join('\n'),
    );
    if (this.view.unavailableReason) {
      this.eligibilityLabel.setText(
        wrapTextLimited(this.view.unavailableReason, 72, 1),
      );
      this.eligibilityLabel.setTint(COLORS.warning);
    } else {
      this.eligibilityLabel.setText('Bribe is available.');
      this.eligibilityLabel.setTint(COLORS.success);
    }
    if (this.submitMessage) {
      this.messageLabel.setText(
        wrapTextLimited(this.submitMessage.text, 72, 2),
      );
      this.messageLabel.setTint(this.submitMessage.tint);
    } else {
      this.messageLabel.setText('');
    }
    this.offerButton.setEnabled(this.view.canBribe && !this.submitting);
  }

  private async submitOffer(): Promise<void> {
    if (this.submitting) return;
    if (!this.view.canBribe) {
      this.submitMessage = {
        text: this.view.unavailableReason ?? 'Bribe is not available.',
        tint: COLORS.warning,
      };
      this.refreshView();
      return;
    }
    this.submitting = true;
    this.submitMessage = undefined;
    this.refreshView();
    const result = await this.options.onOfferBribe();
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (result?.error) {
      this.submitMessage = { text: result.error, tint: COLORS.danger };
    } else if (result?.message) {
      const tint =
        result.tone === 'success'
          ? COLORS.success
          : result.tone === 'warning'
            ? COLORS.warning
            : result.tone === 'danger'
              ? COLORS.danger
              : COLORS.textMuted;
      this.submitMessage = { text: result.message, tint };
    } else {
      this.submitMessage = undefined;
    }
    this.refreshView();
    if (!this.view.canBribe && this.getFocusedControl() === this.offerButton) {
      this.focusFirstEnabled();
    }
  }
}
