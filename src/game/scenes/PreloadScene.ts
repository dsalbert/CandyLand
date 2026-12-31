import Phaser from 'phaser';
import { getGameContext } from '../gameContext';
import { queueDistrictMaps, queueInteriorMaps } from '../world/MapLoader';
import {
  BITMAP_FONT_IMAGE_URL,
  BITMAP_FONT_KEY,
  BITMAP_FONT_URL,
} from '@ui/theme/typography';

export class PreloadScene extends Phaser.Scene {
  constructor() {
    super({ key: 'PreloadScene' });
  }

  preload(): void {
    const { width, height } = this.scale;
    this.cameras.main.setBackgroundColor('#120b1c');
    this.add
      .rectangle(width / 2, height / 2, 220, 22, 0x261437)
      .setOrigin(0.5);
    const bar = this.add
      .rectangle(width / 2 - 104, height / 2, 0, 14, 0xf4a7c3)
      .setOrigin(0, 0.5);

    this.load.on('progress', (value: number) => {
      bar.width = 208 * value;
    });
    this.load.once('complete', () => {
      this.scene.start('MainMenuScene');
    });

    // Relative URLs only so the build works from nested subpaths.
    this.load.bitmapFont(
      BITMAP_FONT_KEY,
      BITMAP_FONT_IMAGE_URL,
      BITMAP_FONT_URL,
    );
    const { content } = getGameContext(this.registry);
    queueDistrictMaps(this, content.listDistricts());
    queueInteriorMaps(this, content.listBuildings());
  }
}
