import Phaser from 'phaser';
import {
  BITMAP_FONT_KEY,
  FONT_SIZE_BODY,
  LINE_HEIGHT,
} from '../theme/typography';
import { COLORS } from '../theme/colors';

export interface LabelOptions {
  size?: number;
  tint?: number;
  originX?: number;
  originY?: number;
}

/** Bitmap-font label widget. All canvas text uses the preloaded bitmap font. */
export class Label extends Phaser.GameObjects.BitmapText {
  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    text: string,
    options: LabelOptions = {},
  ) {
    super(
      scene,
      x,
      y,
      BITMAP_FONT_KEY,
      text,
      options.size ?? FONT_SIZE_BODY,
    );
    scene.add.existing(this);
    this.setTint(options.tint ?? COLORS.text);
    this.setOrigin(options.originX ?? 0, options.originY ?? 0);
    // Keep glyph positioning crisp at integer scales.
    this.setFontSize(options.size ?? FONT_SIZE_BODY);
    void LINE_HEIGHT;
  }
}
