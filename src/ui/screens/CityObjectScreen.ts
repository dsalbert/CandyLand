import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import type { CityObjectId } from '@core/types/ids';
import { COLORS } from '../theme/colors';
import { wrapTextLimited } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import {
  selectCityObjectView,
  type CityObjectView,
} from '../selectors/city-object-selectors';
import { ScreenBase } from './ScreenBase';

export interface CityObjectScreenOptions {
  cityObjectId: CityObjectId;
  content: ContentRegistry;
  getState: () => GameState;
  onRest: () => Promise<string | undefined>;
  onClose: () => void;
}

/** Modal for inspecting landmarks and resting on interactive city objects. */
export class CityObjectScreen extends ScreenBase {
  private readonly options: CityObjectScreenOptions;
  private view!: CityObjectView;
  private readonly titleLabel: Label;
  private readonly descriptionLabel: Label;
  private readonly detailLabel: Label;
  private readonly messageLabel: Label;
  private readonly restButton: Button | undefined;
  private submitError: string | undefined;
  private submitting = false;

  constructor(scene: Phaser.Scene, options: CityObjectScreenOptions) {
    super(scene);
    this.options = options;
    this.setRequestClose(options.onClose);
    const initial = selectCityObjectView(
      options.getState(),
      options.content,
      options.cityObjectId,
    );

    const x = 88;
    const y = 36;
    const width = 464;
    const height = 288;
    const innerX = x + 16;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    this.titleLabel = new Label(scene, innerX, y + 10, '', {
      size: 16,
      tint: COLORS.accent,
    });
    const hint = new Label(scene, x + width - 16, y + 14, 'Esc: Close', {
      tint: COLORS.textDim,
      originX: 1,
    });
    this.descriptionLabel = new Label(scene, innerX, y + 46, '', {
      tint: COLORS.text,
    });
    this.detailLabel = new Label(scene, innerX, y + 114, '', {
      tint: COLORS.textMuted,
    });
    this.messageLabel = new Label(scene, innerX, y + 164, '', {
      tint: COLORS.danger,
    });
    this.addToRoot(
      panel,
      this.titleLabel,
      hint,
      this.descriptionLabel,
      this.detailLabel,
      this.messageLabel,
    );

    const closeButton = new Button(
      scene,
      initial.action === 'rest' ? innerX + 206 : innerX,
      y + 236,
      {
        id: 'city-object-close',
        label: 'Close',
        width: 140,
        height: 26,
        kind: initial.action === 'inspect' ? 'primary' : 'default',
        onClick: options.onClose,
      },
    );
    if (initial.action === 'rest') {
      this.restButton = new Button(scene, innerX, y + 236, {
        id: 'city-object-rest',
        label: `Rest for ${initial.restMinutes} min`,
        width: 190,
        height: 26,
        kind: 'primary',
        onClick: () => {
          void this.submitRest();
        },
      });
      this.addToRoot(this.restButton);
      this.registerControl(this.restButton);
      this.addToRoot(closeButton);
      this.registerControl(closeButton);
    } else {
      this.restButton = undefined;
      this.addToRoot(closeButton);
      this.registerControl(closeButton);
    }
    const controlsHint = new Label(
      scene,
      innerX,
      y + 268,
      initial.action === 'rest'
        ? 'Enter / E / Space: Rest    Esc: Close'
        : 'Enter / E / Space: Close    Esc: Close',
      { tint: COLORS.textDim },
    );
    this.addToRoot(controlsHint);
    this.refreshView(initial);
    this.focusFirstEnabled();
  }

  private refreshView(view?: CityObjectView): void {
    if (this.isDestroyed()) return;
    this.view =
      view ??
      selectCityObjectView(
        this.options.getState(),
        this.options.content,
        this.options.cityObjectId,
      );
    this.titleLabel.setText(this.view.name);
    this.descriptionLabel.setText(
      wrapTextLimited(this.view.description, 72, 4),
    );
    if (this.view.action === 'rest') {
      this.detailLabel.setText(
        wrapTextLimited(
          [
            `Time: ${this.view.clockText} -> ${this.view.previewClockText} (${this.view.restMinutes} min)`,
            'Resting may cool heat, trigger daily upkeep, and autosave across midnight.',
          ].join('\n'),
          72,
          3,
        ),
      );
    } else {
      this.detailLabel.setText('');
    }
    this.messageLabel.setText('');
    if (this.restButton) {
      this.restButton.setEnabled(this.view.canRest && !this.submitting);
    }
    const message =
      this.submitError ?? this.view.validationError ?? this.view.unavailableReason;
    if (message) {
      this.messageLabel.setText(wrapTextLimited(message, 72, 2));
      this.messageLabel.setTint(
        this.submitError || this.view.validationError
          ? COLORS.danger
          : COLORS.warning,
      );
    }
  }

  private async submitRest(): Promise<void> {
    if (this.submitting || this.view.action !== 'rest') return;
    if (!this.view.canRest) {
      this.submitError =
        this.view.unavailableReason ??
        this.view.validationError ??
        'Cannot rest right now.';
      this.refreshView();
      return;
    }
    this.submitting = true;
    this.submitError = undefined;
    this.refreshView();
    const error = await this.options.onRest();
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (error) {
      this.submitError = error;
      this.refreshView();
      return;
    }
    this.refreshView();
  }
}
