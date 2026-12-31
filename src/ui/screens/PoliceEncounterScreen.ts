import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import { COLORS } from '../theme/colors';
import { wrapText } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import { selectPoliceView } from '../selectors/risk-selectors';
import { ScreenBase } from './ScreenBase';

export interface PoliceEncounterScreenOptions {
  content: ContentRegistry;
  getState: () => GameState;
  onBribe: () => Promise<string | undefined>;
  onAcceptArrest: () => Promise<string | undefined>;
}

export class PoliceEncounterScreen extends ScreenBase {
  private readonly options: PoliceEncounterScreenOptions;
  private readonly messageLabel: Label;
  private submitting = false;

  constructor(scene: Phaser.Scene, options: PoliceEncounterScreenOptions) {
    super(scene);
    this.options = options;
    const state = options.getState();
    const view = selectPoliceView(state, options.content);
    const x = 76;
    const y = 34;
    const width = 488;
    const height = 286;
    const innerX = x + 16;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.danger,
      borderWidth: 2,
    });
    const title = new Label(scene, innerX, y + 10, 'Police Encounter', {
      size: 16,
      tint: COLORS.danger,
    });
    const warning = new Label(
      scene,
      innerX,
      y + 40,
      wrapText(view.warning, 72),
      { tint: COLORS.text },
    );
    const details = new Label(
      scene,
      innerX,
      y + 82,
      [
        `Heat: ${view.heat} (${view.heatLabel})    Money: $${view.money}`,
        `Bribe cost: $${view.bribeCost}  (${view.bribeSuccessPercent}% success, -${view.heatReduction} heat)`,
      ].join('\n'),
      { tint: COLORS.text },
    );
    const eligibility = new Label(
      scene,
      innerX,
      y + 124,
      view.bribeAffordable
        ? 'Bribe is available.'
        : `Bribe unavailable: need $${view.bribeCost}, have $${view.money}.`,
      {
        tint: view.bribeAffordable ? COLORS.success : COLORS.warning,
      },
    );
    this.messageLabel = new Label(scene, innerX, y + 146, '', {
      tint: COLORS.danger,
    });
    this.addToRoot(panel, title, warning, details, eligibility, this.messageLabel);

    const bribe = new Button(scene, innerX, y + 202, {
      id: 'police-bribe',
      label: `Bribe ($${view.bribeCost})`,
      width: 170,
      height: 24,
      kind: 'primary',
      enabled: view.canBribe,
      onClick: () => {
        void this.bribe();
      },
    });
    const arrest = new Button(scene, innerX + 186, y + 202, {
      id: 'police-accept-arrest',
      label: 'Accept Arrest',
      width: 170,
      height: 24,
      kind: 'danger',
      enabled: view.canAcceptArrest,
      onClick: () => {
        void this.acceptArrest();
      },
    });
    const hint = new Label(
      scene,
      innerX,
      y + 240,
      'Resolve this encounter to continue. Escape does not dismiss it.',
      { tint: COLORS.textDim },
    );
    this.addToRoot(bribe, arrest, hint);
    this.registerControl(bribe);
    this.registerControl(arrest);
    this.focusFirstEnabled();
  }

  private async bribe(): Promise<void> {
    if (this.submitting) return;
    this.submitting = true;
    const error = await this.options.onBribe();
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (error) {
      this.messageLabel.setText(wrapText(error, 70));
      this.messageLabel.setTint(COLORS.danger);
    }
  }

  private async acceptArrest(): Promise<void> {
    if (this.submitting) return;
    this.submitting = true;
    const error = await this.options.onAcceptArrest();
    this.submitting = false;
    if (this.isDestroyed()) return;
    if (error) {
      this.messageLabel.setText(wrapText(error, 70));
      this.messageLabel.setTint(COLORS.danger);
    }
  }

  override handleBack(): void {
    // Escape never dismisses a police encounter.
  }
}
