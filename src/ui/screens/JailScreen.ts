import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import { COLORS } from '../theme/colors';
import { wrapTextLimited } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import { selectJailView, type JailView } from '../selectors/justice-selectors';
import { ScreenBase } from './ScreenBase';

export interface JailScreenOptions {
  content: ContentRegistry;
  getState: () => GameState;
  onPayBail: () => Promise<string | undefined>;
  onServeTime: () => Promise<string | undefined>;
  onLoadGame: () => void;
  onNewGame: () => void;
}

/** Non-dismissible jail screen with bail, serve-time, and recovery actions. */
export class JailScreen extends ScreenBase {
  private readonly options: JailScreenOptions;
  private view!: JailView;
  private readonly summaryLabel: Label;
  private readonly termsLabel: Label;
  private readonly eligibilityLabel: Label;
  private readonly releaseLabel: Label;
  private readonly messageLabel: Label;
  private readonly payBailButton: Button;
  private readonly serveTimeButton: Button;
  private submitMessage: { text: string; tint: number } | undefined;
  private submitting = false;

  constructor(scene: Phaser.Scene, options: JailScreenOptions) {
    super(scene);
    this.options = options;
    const x = 64;
    const y = 12;
    const width = 512;
    const height = 336;
    const innerX = x + 16;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.danger,
      borderWidth: 2,
    });
    const title = new Label(scene, innerX, y + 10, 'Jailed', {
      size: 16,
      tint: COLORS.danger,
    });
    const hint = new Label(scene, x + width - 16, y + 14, 'Esc: disabled', {
      tint: COLORS.textDim,
      originX: 1,
    });
    this.summaryLabel = new Label(scene, innerX, y + 42, '', {
      tint: COLORS.text,
    });
    this.termsLabel = new Label(scene, innerX, y + 88, '', {
      tint: COLORS.text,
    });
    this.eligibilityLabel = new Label(scene, innerX, y + 106, '', {
      tint: COLORS.textMuted,
    });
    this.releaseLabel = new Label(scene, innerX, y + 124, '', {
      tint: COLORS.textMuted,
    });
    this.messageLabel = new Label(scene, innerX, y + 142, '', {
      tint: COLORS.danger,
    });
    this.addToRoot(
      panel,
      title,
      hint,
      this.summaryLabel,
      this.termsLabel,
      this.eligibilityLabel,
      this.releaseLabel,
      this.messageLabel,
    );

    const buttonWidth = 224;
    this.payBailButton = new Button(scene, innerX, y + 194, {
      id: 'jail-pay-bail',
      label: 'Pay Bail',
      width: buttonWidth,
      height: 24,
      kind: 'primary',
      onClick: () => {
        void this.submitPayBail();
      },
    });
    this.serveTimeButton = new Button(scene, innerX + 240, y + 194, {
      id: 'jail-serve-time',
      label: 'Serve Time',
      width: buttonWidth,
      height: 24,
      onClick: () => {
        void this.submitServeTime();
      },
    });
    const load = new Button(scene, innerX, y + 228, {
      id: 'jail-load-game',
      label: 'Load Game',
      width: buttonWidth,
      height: 24,
      onClick: options.onLoadGame,
    });
    const newGame = new Button(scene, innerX + 240, y + 228, {
      id: 'jail-new-game',
      label: 'New Game',
      width: buttonWidth,
      height: 24,
      onClick: options.onNewGame,
    });
    const controlsHint = new Label(
      scene,
      innerX,
      y + 270,
      'Enter / E / Space: Select    Escape: disabled    Saving disabled',
      { tint: COLORS.textDim },
    );
    this.addToRoot(
      this.payBailButton,
      this.serveTimeButton,
      load,
      newGame,
      controlsHint,
    );
    this.registerControl(this.payBailButton);
    this.registerControl(this.serveTimeButton);
    this.registerControl(load);
    this.registerControl(newGame);
    this.refreshView();
    this.focusFirstEnabled();
  }

  private refreshView(): void {
    if (this.isDestroyed()) return;
    this.view = selectJailView(this.options.getState(), this.options.content);
    this.summaryLabel.setText(
      [
        `Day/time: ${this.view.clockText}    Heat: ${this.view.heat}    Reputation: ${this.view.reputation}`,
        `Money: $${this.view.money}    Candy on hand: ${this.view.candyCount}`,
        `Sales: ${this.view.salesCompleted} completed / ${this.view.salesRejected} rejected`,
        `Total earned: $${this.view.totalEarned}    Total donated: $${this.view.totalDonated}`,
      ].join('\n'),
    );
    this.termsLabel.setText(
      `Bail: $${this.view.bailAmount}    Release: ${this.view.releaseDayText}`,
    );
    if (this.view.bailUnavailableReason) {
      this.eligibilityLabel.setText(
        wrapTextLimited(this.view.bailUnavailableReason, 78, 1),
      );
      this.eligibilityLabel.setTint(COLORS.warning);
    } else {
      this.eligibilityLabel.setText('Bail is affordable.');
      this.eligibilityLabel.setTint(COLORS.success);
    }
    this.releaseLabel.setText(
      wrapTextLimited(this.view.releaseDayDescription, 78, 1),
    );
    if (this.submitMessage) {
      this.messageLabel.setText(
        wrapTextLimited(this.submitMessage.text, 78, 2),
      );
      this.messageLabel.setTint(this.submitMessage.tint);
    } else {
      this.messageLabel.setText('');
    }
    this.payBailButton.setEnabled(
      this.view.canPayBail && !this.submitting,
    );
    this.serveTimeButton.setEnabled(
      this.view.canServeTime && !this.submitting,
    );
  }

  private async submitPayBail(): Promise<void> {
    if (this.submitting) return;
    if (!this.view.canPayBail) {
      this.submitMessage = {
        text: this.view.bailUnavailableReason ?? 'Bail is not available.',
        tint: COLORS.warning,
      };
      this.refreshView();
      return;
    }
    await this.submitRelease(() => this.options.onPayBail());
  }

  private async submitServeTime(): Promise<void> {
    if (this.submitting) return;
    if (!this.view.canServeTime) {
      this.submitMessage = {
        text: this.view.validationError ?? 'Serving time is not available.',
        tint: COLORS.warning,
      };
      this.refreshView();
      return;
    }
    await this.submitRelease(() => this.options.onServeTime());
  }

  private async submitRelease(
    action: () => Promise<string | undefined>,
  ): Promise<void> {
    if (this.submitting) return;
    this.submitting = true;
    this.submitMessage = undefined;
    this.refreshView();
    const error = await action();
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (error) {
      this.submitMessage = { text: error, tint: COLORS.danger };
    } else {
      this.submitMessage = undefined;
    }
    this.refreshView();
    if (
      !this.payBailButton.isEnabled() &&
      this.getFocusedControl() === this.payBailButton
    ) {
      this.focusFirstEnabled();
    }
  }

  override handleBack(): void {
    // Escape never dismisses the jail screen.
  }
}
