import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import { COLORS } from '../theme/colors';
import { wrapText } from '../text';
import { Button } from '../widgets/Button';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import { selectArrestSummary } from '../selectors/risk-selectors';
import { ScreenBase } from './ScreenBase';

export interface ArrestScreenOptions {
  content: ContentRegistry;
  getState: () => GameState;
  onLoadGame: () => void;
  onNewGame: () => void;
}

export class ArrestScreen extends ScreenBase {
  constructor(scene: Phaser.Scene, options: ArrestScreenOptions) {
    super(scene);
    const state = options.getState();
    const summary = selectArrestSummary(state, options.content);
    const x = 70;
    const y = 22;
    const width = 500;
    const height = 316;
    const innerX = x + 16;
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.danger,
      borderWidth: 2,
    });
    const title = new Label(scene, innerX, y + 10, 'Arrested', {
      size: 16,
      tint: COLORS.danger,
    });
    const summaryLabel = new Label(
      scene,
      innerX,
      y + 46,
      [
        `Day/time: ${summary.clockText}    Heat: ${summary.heat}`,
        `Money: $${summary.money}    Reputation: ${summary.reputation}`,
        `Sales: ${summary.salesCompleted} completed / ${summary.salesRejected} rejected`,
        `Total earned: $${summary.totalEarned}    Total donated: $${summary.totalDonated}`,
        `Candy on hand: ${summary.candyCount}`,
      ].join('\n'),
      { tint: COLORS.text },
    );
    const note = new Label(
      scene,
      innerX,
      y + 114,
      wrapText(
        'This run is over. World actions and saving are blocked. Load a save or start a new game.',
        72,
      ),
      { tint: COLORS.textMuted },
    );
    this.addToRoot(panel, title, summaryLabel, note);

    const load = new Button(scene, innerX, y + 186, {
      id: 'arrest-load-game',
      label: 'Load Game',
      width: 190,
      height: 24,
      kind: 'primary',
      onClick: options.onLoadGame,
    });
    const newGame = new Button(scene, innerX + 206, y + 186, {
      id: 'arrest-new-game',
      label: 'New Game',
      width: 190,
      height: 24,
      onClick: options.onNewGame,
    });
    const hint = new Label(
      scene,
      innerX,
      y + 232,
      'Enter / E / Space: Select    Escape: disabled',
      { tint: COLORS.textDim },
    );
    this.addToRoot(load, newGame, hint);
    this.registerControl(load, { initialFocus: true });
    this.registerControl(newGame);
    this.focusFirstEnabled();
  }

  override handleBack(): void {
    // Escape never dismisses the arrest screen.
  }
}
