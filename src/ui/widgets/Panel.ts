import Phaser from 'phaser';
import { COLORS } from '../theme/colors';

export interface PanelOptions {
  fillColor?: number;
  borderColor?: number;
  borderWidth?: number;
  fillAlpha?: number;
  borderAlpha?: number;
}

/** Simple pixel-bordered panel container. Position is its top-left corner. */
export class Panel extends Phaser.GameObjects.Container {
  readonly panelWidth: number;
  readonly panelHeight: number;
  readonly background: Phaser.GameObjects.Rectangle;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    width: number,
    height: number,
    options: PanelOptions = {},
  ) {
    super(scene, x, y);
    this.panelWidth = width;
    this.panelHeight = height;
    this.background = new Phaser.GameObjects.Rectangle(
      scene,
      0,
      0,
      width,
      height,
      options.fillColor ?? COLORS.panel,
      options.fillAlpha ?? 1,
    ).setOrigin(0, 0);
    this.background.setStrokeStyle(
      options.borderWidth ?? 1,
      options.borderColor ?? COLORS.border,
      options.borderAlpha ?? 1,
    );
    this.add(this.background);
    this.setSize(width, height);
    scene.add.existing(this);
  }

  setBorderColor(color: number, width = 1): this {
    this.background.setStrokeStyle(width, color, 1);
    return this;
  }
}
