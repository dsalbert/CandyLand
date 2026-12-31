import Phaser from 'phaser';

/**
 * Reserved UI scene shell. The canvas HUD/menus/modal stack are built by
 * add-canvas-ui-and-saves; world exploration only registers and launches it.
 */
export class UIScene extends Phaser.Scene {
  constructor() {
    super({ key: 'UIScene' });
  }

  create(): void {
    // Intentionally empty until the canvas UI toolkit change.
  }
}
