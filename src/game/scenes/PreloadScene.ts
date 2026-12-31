import Phaser from 'phaser';
import { queueWorldMap } from '../world/MapLoader';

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
      this.scene.start('WorldScene');
    });

    queueWorldMap(this);
  }
}
