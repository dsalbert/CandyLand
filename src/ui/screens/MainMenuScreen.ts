import Phaser from 'phaser';
import type { SaveSlotMetadata } from '@core/save/SaveSlotMetadata';
import { COLORS } from '../theme/colors';
import { GAME_HEIGHT, GAME_WIDTH } from '../theme/layout';
import { FONT_SIZE_TITLE } from '../theme/typography';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import { TextInput } from '../widgets/TextInput';
import { selectContinueCandidate } from '../selectors/save-selectors';
import { wrapTextLimited } from '../text';
import { ScreenBase } from './ScreenBase';

export interface MainMenuScreenOptions {
  defaultSeed: string;
  devMode: boolean;
  onNewGame: (seed: string) => void;
  onContinue: () => void;
  onLoadGame: () => void;
}

/** Title screen: New Game (seed override in DEV), Continue, Load Game. */
export class MainMenuScreen extends ScreenBase {
  private readonly defaultSeed: string;
  private readonly newGameButton: Button;
  private readonly continueButton: Button;
  private readonly loadGameButton: Button;
  private readonly statusLabel: Label;
  private readonly seedInput: TextInput | undefined;

  constructor(scene: Phaser.Scene, options: MainMenuScreenOptions) {
    super(scene, { withBackdrop: false });
    this.defaultSeed = options.defaultSeed;
    this.root.setDepth(50);

    const background = new Phaser.GameObjects.Rectangle(
      scene,
      0,
      0,
      GAME_WIDTH,
      GAME_HEIGHT,
      COLORS.background,
      1,
    ).setOrigin(0, 0);
    this.addToRoot(background);

    const panel = new Panel(scene, 120, 36, 400, 288, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    this.addToRoot(panel);

    const title = new Label(scene, GAME_WIDTH / 2, 66, 'CandyLand', {
      size: FONT_SIZE_TITLE,
      tint: COLORS.accent,
      originX: 0.5,
      originY: 0.5,
    });
    const subtitle = new Label(
      scene,
      GAME_WIDTH / 2,
      95,
      'Street sweets and close calls',
      { tint: COLORS.textMuted, originX: 0.5, originY: 0.5 },
    );
    this.addToRoot(title, subtitle);

    const buttonWidth = 190;
    const buttonX = Math.round((GAME_WIDTH - buttonWidth) / 2);
    this.newGameButton = new Button(scene, buttonX, 122, {
      id: 'title-new-game',
      label: 'New Game',
      width: buttonWidth,
      kind: 'primary',
      onClick: () => options.onNewGame(this.getSeed()),
    });
    this.continueButton = new Button(scene, buttonX, 152, {
      id: 'title-continue',
      label: 'Continue',
      width: buttonWidth,
      enabled: false,
      onClick: options.onContinue,
    });
    this.loadGameButton = new Button(scene, buttonX, 182, {
      id: 'title-load-game',
      label: 'Load Game',
      width: buttonWidth,
      onClick: options.onLoadGame,
    });
    this.statusLabel = new Label(
      scene,
      GAME_WIDTH / 2,
      220,
      'Checking saves...',
      { tint: COLORS.textMuted, originX: 0.5, originY: 0.5 },
    );
    this.addToRoot(
      this.newGameButton,
      this.continueButton,
      this.loadGameButton,
      this.statusLabel,
    );
    this.registerControl(this.newGameButton, { initialFocus: true });
    this.registerControl(this.continueButton);
    this.registerControl(this.loadGameButton);

    if (options.devMode) {
      const seedLabel = new Label(scene, 170, 252, 'Dev seed:', {
        tint: COLORS.textMuted,
      });
      this.seedInput = new TextInput(scene, 260, 244, {
        id: 'title-dev-seed',
        value: options.defaultSeed,
        placeholder: 'candyland',
        width: 200,
        height: 24,
        maxLength: 32,
        allowedChars: /[A-Za-z0-9_-]/,
      });
      this.addToRoot(seedLabel, this.seedInput);
      this.registerControl(this.seedInput);
    }

    const hint = new Label(
      scene,
      GAME_WIDTH / 2,
      306,
      'Arrows: Select   Enter / E / Space: Confirm',
      { tint: COLORS.textDim, originX: 0.5, originY: 0.5 },
    );
    this.addToRoot(hint);
    this.focusFirstEnabled();
  }

  getSeed(): string {
    const typed = this.seedInput?.getValue().trim();
    return typed && typed.length > 0 ? typed : this.defaultSeed;
  }

  setSaveStatus(info: {
    slots?: readonly SaveSlotMetadata[];
    storageUnavailable?: boolean;
    errorMessage?: string;
    message?: string;
  }): void {
    if (info.storageUnavailable) {
      this.continueButton.setEnabled(false);
      this.statusLabel.setText(
        wrapTextLimited(
          info.errorMessage
            ? `Saves unavailable: ${info.errorMessage}`
            : 'Save storage unavailable',
          58,
          2,
        ),
      );
      this.statusLabel.setTint(COLORS.warning);
      return;
    }
    if (info.errorMessage) {
      this.continueButton.setEnabled(false);
      this.statusLabel.setText(wrapTextLimited(info.errorMessage, 58, 2));
      this.statusLabel.setTint(COLORS.danger);
      return;
    }
    if (info.message) {
      this.statusLabel.setText(wrapTextLimited(info.message, 58, 2));
      this.statusLabel.setTint(COLORS.textMuted);
    }
    if (info.slots) {
      const candidate = selectContinueCandidate(info.slots);
      this.continueButton.setEnabled(candidate !== undefined);
      if (candidate) {
        const summary = candidate.summary;
        const where =
          candidate.slotId === 'autosave'
            ? 'Autosave'
            : `Slot ${candidate.slotId.replace('slot-', '')}`;
        this.statusLabel.setText(
          summary
            ? `Continue: ${where} - Day ${summary.day}, $${summary.money}`
            : `Continue: ${where}`,
        );
        this.statusLabel.setTint(COLORS.textMuted);
      } else if (!info.message) {
        this.statusLabel.setText('No saves yet - start a new game.');
        this.statusLabel.setTint(COLORS.textMuted);
      }
    }
  }

  setError(message: string): void {
    this.statusLabel.setText(wrapTextLimited(message, 58, 2));
    this.statusLabel.setTint(COLORS.danger);
  }

  override handleBack(): void {
    // Escape is ignored on the title screen.
  }
}
