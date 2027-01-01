import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import { COLORS } from '../theme/colors';
import { COURT_SCREEN_PANEL } from '../theme/layout';
import { wrapTextLimited } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import { selectCourtView, type CourtView } from '../selectors/justice-selectors';
import { ScreenBase } from './ScreenBase';

export interface CourtActionResult {
  message: string;
  tone: 'success' | 'danger' | 'warning' | 'muted';
}

export interface CourtScreenOptions {
  content: ContentRegistry;
  getState: () => GameState;
  onPresentArgument: (
    approachId: string,
  ) => Promise<CourtActionResult | undefined>;
}

/** Non-dismissible courtroom screen for argument rounds and verdicts. */
export class CourtScreen extends ScreenBase {
  private readonly options: CourtScreenOptions;
  private view!: CourtView;
  private selectedApproachId: string | undefined;
  private readonly progressLabel: Label;
  private readonly termsLabel: Label;
  private readonly descriptionLabel: Label;
  private readonly messageLabel: Label;
  private readonly approachButtons = new Map<string, Button>();
  private readonly presentButton: Button;
  private resultMessage: { text: string; tone: CourtActionResult['tone'] } | undefined;
  private submitting = false;

  constructor(scene: Phaser.Scene, options: CourtScreenOptions) {
    super(scene);
    this.options = options;
    const { x, y, width, height } = COURT_SCREEN_PANEL;
    const innerX = x + 16;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, innerX, y + 10, 'Court', {
      size: 16,
      tint: COLORS.accent,
    });
    const hint = new Label(scene, x + width - 16, y + 14, 'Esc: disabled', {
      tint: COLORS.textDim,
      originX: 1,
    });
    this.progressLabel = new Label(scene, innerX, y + 38, '', {
      tint: COLORS.text,
    });
    this.termsLabel = new Label(scene, innerX, y + 66, '', {
      tint: COLORS.textMuted,
    });
    const approachesLabel = new Label(
      scene,
      innerX,
      y + 84,
      'Choose an argument:',
      { tint: COLORS.textMuted },
    );

    const initialView = selectCourtView(
      options.getState(),
      options.content,
    );
    const approaches = initialView.approaches;
    const columns = approaches.length <= 3 ? 1 : 2;
    const rows = Math.max(1, Math.ceil(approaches.length / columns));
    const gap = 8;
    const buttonWidth = columns === 1 ? 520 : (520 - gap) / 2;
    const buttonHeight = columns === 1 ? 22 : 20;
    const rowStride = columns === 1 ? 24 : 22;
    const gridBottom = y + 102 + rows * rowStride;
    const descriptionY = Math.max(y + 172, gridBottom + 2);
    const messageY = descriptionY + 26;
    const presentY = Math.max(y + 234, messageY + 28);
    const hintY = presentY + 32;

    this.descriptionLabel = new Label(scene, innerX, descriptionY, '', {
      tint: COLORS.textMuted,
    });
    this.messageLabel = new Label(scene, innerX, messageY, '', {
      tint: COLORS.danger,
    });
    this.addToRoot(
      panel,
      title,
      hint,
      this.progressLabel,
      this.termsLabel,
      approachesLabel,
      this.descriptionLabel,
      this.messageLabel,
    );

    approaches.forEach((approach, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const button = new Button(
        scene,
        innerX + column * (buttonWidth + gap),
        y + 102 + row * rowStride,
        {
          id: `court-approach-${approach.id}`,
          label: approach.name,
          width: buttonWidth,
          height: buttonHeight,
          onClick: () => {
            this.selectApproach(approach.id);
          },
        },
      );
      this.approachButtons.set(approach.id, button);
      this.addToRoot(button);
      this.registerControl(button);
    });

    this.presentButton = new Button(scene, innerX, presentY, {
      id: 'court-present-argument',
      label: 'Present Argument',
      width: 200,
      height: 24,
      kind: 'primary',
      onClick: () => {
        void this.submit();
      },
    });
    const controlsHint = new Label(
      scene,
      innerX,
      hintY,
      'Enter / E / Space: Select    Escape: disabled    Saving disabled',
      { tint: COLORS.textDim },
    );
    this.addToRoot(this.presentButton, controlsHint);
    this.registerControl(this.presentButton);
    this.refreshView();
    this.focusFirstEnabled();
  }

  private selectApproach(approachId: string): void {
    if (this.submitting) return;
    const approach = this.view.approaches.find(
      (candidate) => candidate.id === approachId,
    );
    if (!approach || !approach.available) {
      this.resultMessage = {
        text: approach?.unavailableReason ?? 'That argument is unavailable.',
        tone: 'warning',
      };
      this.refreshView();
      return;
    }
    this.selectedApproachId = approachId;
    this.resultMessage = undefined;
    this.refreshView();
  }

  private refreshView(): void {
    if (this.isDestroyed()) return;
    const state = this.options.getState();
    const baseView = selectCourtView(state, this.options.content);
    const availableIds = baseView.approaches
      .filter((approach) => approach.available)
      .map((approach) => approach.id);
    if (
      this.selectedApproachId === undefined ||
      !availableIds.includes(this.selectedApproachId)
    ) {
      this.selectedApproachId = availableIds[0];
    }
    this.view = selectCourtView(
      state,
      this.options.content,
      this.selectedApproachId,
    );
    this.progressLabel.setText(
      [
        `${this.view.roundText}    Persuasion: ${this.view.persuasion}    Reputation: ${this.view.reputation}`,
        `Dismiss at ${this.view.persuasionToDismiss}+ | Reduced bail at ${this.view.persuasionToReduce}+ | Upheld at 1+ | Contempt at 0`,
      ].join('\n'),
    );
    this.termsLabel.setText(
      `Bail: $${this.view.bailAmount}    Release: Day ${this.view.releaseDay}    Argument time: ${this.view.argumentTimeCostMinutes} min`,
    );
    for (const [approachId, button] of this.approachButtons) {
      const approach = this.view.approaches.find((entry) => entry.id === approachId);
      if (!approach) continue;
      const marker = approach.id === this.selectedApproachId ? '> ' : '  ';
      const status = approach.used ? ' [Used]' : '';
      button.setLabel(
        `${marker}${approach.name}  (${approach.successPercent}% success, +${approach.persuasionPoints})${status}`,
      );
      button.setEnabled(!this.submitting && approach.available);
    }
    const selected = this.view.approaches.find(
      (approach) => approach.id === this.selectedApproachId,
    );
    this.descriptionLabel.setText(
      selected
        ? wrapTextLimited(
            `${selected.description} Success ${selected.successPercent}%; +${selected.persuasionPoints} persuasion.`,
            82,
            2,
          )
        : wrapTextLimited(
            this.view.actionUnavailableReason ??
              'No available arguments remain.',
            82,
            2,
          ),
    );
    this.presentButton.setEnabled(
      this.view.canPresentArgument && !this.submitting,
    );
    if (this.resultMessage) {
      this.messageLabel.setText(
        wrapTextLimited(this.resultMessage.text, 82, 2),
      );
      this.messageLabel.setTint(this.toneColor(this.resultMessage.tone));
    } else if (this.view.actionUnavailableReason) {
      this.messageLabel.setText(
        wrapTextLimited(this.view.actionUnavailableReason, 82, 2),
      );
      this.messageLabel.setTint(COLORS.warning);
    } else {
      this.messageLabel.setText('');
    }
  }

  private toneColor(tone: CourtActionResult['tone']): number {
    switch (tone) {
      case 'success':
        return COLORS.success;
      case 'danger':
        return COLORS.danger;
      case 'warning':
        return COLORS.warning;
      default:
        return COLORS.textMuted;
    }
  }

  private async submit(): Promise<void> {
    if (this.submitting) return;
    if (!this.view.canPresentArgument || !this.selectedApproachId) {
      this.resultMessage = {
        text:
          this.view.actionUnavailableReason ??
          'Select an available argument.',
        tone: 'warning',
      };
      this.refreshView();
      return;
    }
    const approachId = this.selectedApproachId;
    this.submitting = true;
    this.resultMessage = undefined;
    this.refreshView();
    const result = await this.options.onPresentArgument(approachId);
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (result) {
      this.resultMessage = { text: result.message, tone: result.tone };
    }
    this.refreshView();
    if (this.getFocusedControl() && !this.getFocusedControl()!.isEnabled()) {
      this.focusFirstEnabled();
    }
  }

  override handleBack(): void {
    // Escape never dismisses the court screen.
  }
}
