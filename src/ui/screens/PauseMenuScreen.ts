import Phaser from 'phaser';
import { COLORS } from '../theme/colors';
import { PAUSE_MENU_PANEL, getPauseMenuButtonRect } from '../theme/layout';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import { ScreenBase } from './ScreenBase';

export interface PauseMenuScreenOptions {
  canSave: boolean;
  muted: boolean;
  onResume: () => void;
  onCityMap: () => void;
  onSkills: () => void;
  onChannels: () => void;
  onBribe: () => void;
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
    const { x, y, width, height } = PAUSE_MENU_PANEL;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, x + width / 2, y + 22, 'Paused', {
      size: 16,
      tint: COLORS.accent,
      originX: 0.5,
      originY: 0.5,
    });
    this.addToRoot(panel, title);

    const resumeRect = getPauseMenuButtonRect(0);
    const cityMapRect = getPauseMenuButtonRect(1);
    const skillsRect = getPauseMenuButtonRect(2);
    const channelsRect = getPauseMenuButtonRect(3);
    const bribeRect = getPauseMenuButtonRect(4);
    const saveRect = getPauseMenuButtonRect(5);
    const loadRect = getPauseMenuButtonRect(6);
    const muteRect = getPauseMenuButtonRect(7);
    const titleRect = getPauseMenuButtonRect(8);
    const resume = new Button(scene, resumeRect.x, resumeRect.y, {
      id: 'pause-resume',
      label: 'Resume',
      width: resumeRect.width,
      height: resumeRect.height,
      kind: 'primary',
      onClick: options.onResume,
    });
    const cityMap = new Button(scene, cityMapRect.x, cityMapRect.y, {
      id: 'pause-city-map',
      label: 'City Map',
      width: cityMapRect.width,
      height: cityMapRect.height,
      onClick: options.onCityMap,
    });
    const skills = new Button(scene, skillsRect.x, skillsRect.y, {
      id: 'pause-skills',
      label: 'Skills',
      width: skillsRect.width,
      height: skillsRect.height,
      onClick: options.onSkills,
    });
    const channels = new Button(scene, channelsRect.x, channelsRect.y, {
      id: 'pause-channels',
      label: 'Channels',
      width: channelsRect.width,
      height: channelsRect.height,
      onClick: options.onChannels,
    });
    const bribe = new Button(scene, bribeRect.x, bribeRect.y, {
      id: 'pause-bribe',
      label: 'Bribe',
      width: bribeRect.width,
      height: bribeRect.height,
      onClick: options.onBribe,
    });
    const save = new Button(scene, saveRect.x, saveRect.y, {
      id: 'pause-save',
      label: 'Save Game',
      width: saveRect.width,
      height: saveRect.height,
      enabled: options.canSave,
      onClick: options.onSaveGame,
    });
    const load = new Button(scene, loadRect.x, loadRect.y, {
      id: 'pause-load',
      label: 'Load Game',
      width: loadRect.width,
      height: loadRect.height,
      onClick: options.onLoadGame,
    });
    this.muteButton = new Button(scene, muteRect.x, muteRect.y, {
      id: 'pause-mute',
      label: options.muted ? 'Sound: Off (Mute)' : 'Sound: On',
      width: muteRect.width,
      height: muteRect.height,
      onClick: () => {
        const muted = options.onToggleMute();
        this.muteButton.setLabel(muted ? 'Sound: Off (Mute)' : 'Sound: On');
      },
    });
    const titleButton = new Button(scene, titleRect.x, titleRect.y, {
      id: 'pause-title',
      label: 'Return to Title',
      width: titleRect.width,
      height: titleRect.height,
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
      skills,
      channels,
      bribe,
      save,
      load,
      this.muteButton,
      titleButton,
      hint,
    );
    this.registerControl(resume, { initialFocus: true });
    this.registerControl(cityMap);
    this.registerControl(skills);
    this.registerControl(channels);
    this.registerControl(bribe);
    if (options.canSave) this.registerControl(save);
    this.registerControl(load);
    this.registerControl(this.muteButton);
    this.registerControl(titleButton);
    this.focusFirstEnabled();
  }
}
