import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import { GameStore, shallowEqual } from '@game/GameStore';
import { COLORS } from '../theme/colors';
import { GAME_HEIGHT, GAME_WIDTH } from '../theme/layout';
import { Label } from '../widgets/Label';
import { Panel } from '../widgets/Panel';
import { ProgressBar } from '../widgets/ProgressBar';
import {
  selectHudStatus,
  type HudStatusView,
} from '../selectors/risk-selectors';

/**
 * Always-on HUD using selector subscriptions so movement/transform syncs do
 * not re-render money/heat/clock/district labels.
 */
export class HudScreen {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly moneyLabel: Label;
  private readonly heatLabel: Label;
  private readonly heatBar: ProgressBar;
  private readonly clockLabel: Label;
  private readonly districtLabel: Label;
  private readonly reputationLabel: Label;
  private readonly promptBackground: Phaser.GameObjects.Rectangle;
  private readonly promptLabel: Label;
  private readonly unsubscribers: Array<() => void> = [];
  private promptText = '';
  private destroyed = false;

  constructor(scene: Phaser.Scene, store: GameStore, content: ContentRegistry) {
    this.scene = scene;
    this.root = scene.add.container(0, 0);
    this.root.setDepth(20);

    const topPanel = new Panel(scene, 0, 0, GAME_WIDTH, 28, {
      fillColor: COLORS.panel,
      fillAlpha: 0.88,
      borderColor: COLORS.borderDim,
    });
    this.root.add(topPanel);

    this.moneyLabel = new Label(scene, 8, 9, '$0', { tint: COLORS.success });
    this.heatLabel = new Label(scene, 54, 9, 'Heat 0 Low', { tint: COLORS.text });
    this.heatBar = new ProgressBar(scene, 162, 9, 58, 10, {
      fillColor: COLORS.heatLow,
    });
    this.clockLabel = new Label(scene, 228, 9, 'Day 1 08:00', {
      tint: COLORS.text,
    });
    this.districtLabel = new Label(scene, 340, 9, '', {
      tint: COLORS.accent,
    });
    this.reputationLabel = new Label(scene, 560, 9, 'Rep 0', {
      tint: COLORS.textMuted,
    });
    this.root.add([
      this.moneyLabel,
      this.heatLabel,
      this.heatBar,
      this.clockLabel,
      this.districtLabel,
      this.reputationLabel,
    ]);

    this.promptBackground = new Phaser.GameObjects.Rectangle(
      scene,
      0,
      332,
      120,
      16,
      COLORS.panel,
      0.9,
    ).setOrigin(0, 0);
    this.promptBackground.setStrokeStyle(1, COLORS.accent, 1);
    this.promptBackground.setVisible(false);
    this.promptLabel = new Label(scene, GAME_WIDTH / 2, 340, '', {
      tint: COLORS.text,
      originX: 0.5,
      originY: 0.5,
    });
    this.promptLabel.setVisible(false);
    this.root.add([this.promptBackground, this.promptLabel]);

    const apply = (status: HudStatusView): void => {
      if (this.destroyed) return;
      this.moneyLabel.setText(`$${status.money}`);
      this.heatLabel.setText(`Heat ${status.heatValue} ${status.heatLabel}`);
      this.heatLabel.setTint(status.heatColor);
      this.heatBar.setValue(status.heatPercent);
      this.heatBar.setFillColor(status.heatColor);
      this.clockLabel.setText(status.clockText);
      this.districtLabel.setText(status.districtName);
      this.reputationLabel.setText(`Rep ${status.reputation}`);
    };

    const selector = (state: Parameters<typeof selectHudStatus>[0]) =>
      selectHudStatus(state, content);
    apply(selector(store.getState()));
    this.unsubscribers.push(
      store.select(selector, apply, shallowEqual),
    );
    void GAME_HEIGHT;
  }

  setPrompt(text: string | undefined): void {
    const next = text ?? '';
    if (next === this.promptText) return;
    this.promptText = next;
    if (next.length === 0) {
      this.promptLabel.setVisible(false);
      this.promptBackground.setVisible(false);
      return;
    }
    const width = Math.max(90, Math.min(GAME_WIDTH - 16, next.length * 6 + 16));
    const x = Math.round((GAME_WIDTH - width) / 2);
    this.promptBackground.setPosition(x, 332);
    this.promptBackground.setSize(width, 16);
    this.promptLabel.setText(next);
    this.promptLabel.setVisible(true);
    this.promptBackground.setVisible(true);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    for (const unsubscribe of this.unsubscribers) unsubscribe();
    this.unsubscribers.length = 0;
    this.root.destroy(true);
  }
}
