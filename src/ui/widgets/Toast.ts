import Phaser from 'phaser';
import { COLORS } from '../theme/colors';
import { GAME_WIDTH } from '../theme/layout';
import { truncateText } from '../text';
import type { ToastEntry, ToastKind } from '../ToastQueue';
import { Label } from './Label';

export interface ToastOptions {
  y?: number;
  width?: number;
  height?: number;
}

/** Non-blocking transient notification panel rendered above menus. */
export class Toast extends Phaser.GameObjects.Container {
  private readonly background: Phaser.GameObjects.Rectangle;
  private readonly label: Label;
  private readonly toastWidth: number;
  private readonly toastHeight: number;

  constructor(scene: Phaser.Scene, options: ToastOptions = {}) {
    super(scene, 0, 0);
    this.toastWidth = options.width ?? 560;
    this.toastHeight = options.height ?? 22;
    const y = options.y ?? 38;
    const x = Math.round((GAME_WIDTH - this.toastWidth) / 2);
    this.setPosition(x, y);
    this.background = new Phaser.GameObjects.Rectangle(
      scene,
      0,
      0,
      this.toastWidth,
      this.toastHeight,
      COLORS.panel,
      0.94,
    ).setOrigin(0, 0);
    this.background.setStrokeStyle(1, COLORS.accent, 1);
    this.label = new Label(
      scene,
      this.toastWidth / 2,
      this.toastHeight / 2,
      '',
      { originX: 0.5, originY: 0.5 },
    );
    this.add([this.background, this.label]);
    this.setSize(this.toastWidth, this.toastHeight);
    this.setDepth(300);
    this.setVisible(false);
    scene.add.existing(this);
  }

  showToast(entry: ToastEntry | undefined): void {
    if (!entry) {
      this.setVisible(false);
      return;
    }
    this.label.setText(truncateText(entry.text, Math.floor((this.toastWidth - 20) / 6)));
    this.applyKind(entry.kind);
    this.setVisible(true);
  }

  private applyKind(kind: ToastKind): void {
    const border =
      kind === 'success'
        ? COLORS.success
        : kind === 'error'
          ? COLORS.danger
          : COLORS.accent;
    this.background.setStrokeStyle(1, border, 1);
    this.label.setTint(kind === 'error' ? COLORS.text : COLORS.text);
  }
}
