import Phaser from 'phaser';
import { COLORS } from '../theme/colors';

export interface ProgressBarOptions {
  initialValue?: number;
  fillColor?: number;
  backgroundColor?: number;
  borderColor?: number;
}

/** Pixel meter used for heat/status-style values. */
export class ProgressBar extends Phaser.GameObjects.Container {
  private readonly barWidth: number;
  private readonly barHeight: number;
  private readonly fill: Phaser.GameObjects.Rectangle;
  private readonly background: Phaser.GameObjects.Rectangle;
  private value = 0;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    width: number,
    height: number,
    options: ProgressBarOptions = {},
  ) {
    super(scene, x, y);
    this.barWidth = width;
    this.barHeight = height;
    this.background = new Phaser.GameObjects.Rectangle(
      scene,
      0,
      0,
      width,
      height,
      options.backgroundColor ?? COLORS.hpBackdrop,
      1,
    ).setOrigin(0, 0);
    this.background.setStrokeStyle(1, options.borderColor ?? COLORS.border, 1);
    this.fill = new Phaser.GameObjects.Rectangle(
      scene,
      1,
      1,
      Math.max(0, width - 2),
      Math.max(0, height - 2),
      options.fillColor ?? COLORS.accent,
      1,
    ).setOrigin(0, 0);
    this.add([this.background, this.fill]);
    this.setSize(width, height);
    scene.add.existing(this);
    this.setValue(options.initialValue ?? 0);
  }

  setValue(value: number): this {
    const clamped = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
    this.value = clamped;
    this.fill.setSize(
      Math.round(Math.max(0, this.barWidth - 2) * clamped),
      Math.max(0, this.barHeight - 2),
    );
    return this;
  }

  setFillColor(color: number): this {
    this.fill.setFillStyle(color, 1);
    return this;
  }

  getValue(): number {
    return this.value;
  }
}
