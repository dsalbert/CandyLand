import Phaser from 'phaser';
import { getGameContext, type GameContext } from '../gameContext';
import { createPlaceholderTextures } from '../world/placeholder-textures';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  create(): void {
    let context: GameContext | undefined;
    try {
      context = getGameContext(this.registry);
    } catch {
      context = undefined;
    }
    const npcSpriteKeys =
      context?.content.listNpcs().map((npc) => npc.spriteKey) ?? [];
    createPlaceholderTextures(this, npcSpriteKeys);
    this.scene.start('PreloadScene');
  }
}
