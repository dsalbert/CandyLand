import Phaser from 'phaser';
import { COLORS } from '../theme/colors';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import { ScreenBase } from './ScreenBase';

export interface PauseMenuScreenOptions {
  canSave: boolean;
  muted: boolean;
  onResume: () => void;
  onCityMap: () => void;
  onSaveGame: () => void;
  onLoadGame: () => void;
  onToggleMute: () => boolean;
  onReturnToTitle: () => void;
}

export class PauseMenuScreen extends ScreenBase {
  private readonly muteButton: Button;

  constructor(scene: Phaser.Scene, options: PauseMenuScreenOptions) {
    super(scene);
    this.setRequestClose(options.onResume);
    const x = 180;
    const y = 50;
    const width = 280;
    const height = 260;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, x + width / 2, y + 24, 'Paused', {
      size: 16,
      tint: COLORS.accent,
      originX: 0.5,
      originY: 0.5,
    });
    this.addToRoot(panel, title);

    const buttonX = x + 40;
    const buttonWidth = width - 80;
    const resume = new Button(scene, buttonX, y + 46, {
      id: 'pause-resume',
      label: 'Resume',
      width: buttonWidth,
      kind: 'primary',
      onClick: options.onResume,
    });
    const cityMap = new Button(scene, buttonX, y + 76, {
      id: 'pause-city-map',
      label: 'City Map',
      width: buttonWidth,
      onClick: options.onCityMap,
    });
    const save = new Button(scene, buttonX, y + 106, {
      id: 'pause-save',
      label: 'Save Game',
      width: buttonWidth,
      enabled: options.canSave,
      onClick: options.onSaveGame,
    });
    const load = new Button(scene, buttonX, y + 136, {
      id: 'pause-load',
      label: 'Load Game',
      width: buttonWidth,
      onClick: options.onLoadGame,
    });
    this.muteButton = new Button(scene, buttonX, y + 166, {
      id: 'pause-mute',
      label: options.muted ? 'Sound: Off (Mute)' : 'Sound: On',
      width: buttonWidth,
      onClick: () => {
        const muted = options.onToggleMute();
        this.muteButton.setLabel(muted ? 'Sound: Off (Mute)' : 'Sound: On');
      },
    });
    const titleButton = new Button(scene, buttonX, y + 196, {
      id: 'pause-title',
      label: 'Return to Title',
      width: buttonWidth,
      kind: 'danger',
      onClick: options.onReturnToTitle,
    });
    const hint = new Label(
      scene,
      x + width / 2,
      y + height - 18,
      'Esc / P: Resume',
      { tint: COLORS.textDim, originX: 0.5, originY: 0.5 },
    );
    this.addToRoot(
      resume,
      cityMap,
      save,
      load,
      this.muteButton,
      titleButton,
      hint,
    );
    this.registerControl(resume, { initialFocus: true });
    this.registerControl(cityMap);
    if (options.canSave) this.registerControl(save);
    this.registerControl(load);
    this.registerControl(this.muteButton);
    this.registerControl(titleButton);
    this.focusFirstEnabled();
  }
}
