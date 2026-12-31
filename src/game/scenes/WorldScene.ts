import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import { interactionId, npcId } from '@core/types/ids';
import { GameStore } from '../GameStore';
import {
  BRIDGE_EVENT_NAMES,
  PhaserEventBridge,
} from '../PhaserEventBridge';
import { getGameContext } from '../gameContext';
import { InputMap } from '../input/InputMap';
import { CollisionLayers } from '../world/CollisionLayers';
import {
  InteractionController,
  type InteractionTarget,
} from '../world/InteractionController';
import { createWorldMap, WORLD_MAP_KEY } from '../world/MapLoader';
import { extractWorldMarkers } from '../world/map-markers';
import { PlayerController } from '../world/PlayerController';
import {
  CHARITY_TEXTURE_KEY,
  NPC_FALLBACK_TEXTURE_KEY,
  PLAYER_TEXTURE_KEY,
  SUPPLIER_TEXTURE_KEY,
} from '../world/placeholder-textures';

const TRANSFORM_SYNC_INTERVAL_MS = 200;

export class WorldScene extends Phaser.Scene {
  private store!: GameStore;
  private content!: ContentRegistry;
  private bridge!: PhaserEventBridge;
  private inputMap!: InputMap;
  private playerController!: PlayerController;
  private interactionController!: InteractionController;
  private playerSprite!: Phaser.GameObjects.Image;
  private promptText!: Phaser.GameObjects.Text;
  private syncAccumulatorMs = 0;
  private unsubscribeBridge: (() => void) | undefined;
  private readonly onInputBlockedChanged = (blocked: unknown): void => {
    if (typeof blocked === 'boolean' && this.interactionController) {
      this.interactionController.setBlocked(blocked);
    }
  };

  constructor() {
    super({ key: 'WorldScene' });
  }

  create(): void {
    const context = getGameContext(this.registry);
    this.store = context.store;
    this.content = context.content;
    const state = this.store.getState();
    const district = this.content.getDistrict(state.player.districtId);
    const mapContract = this.content.getMap(district.tilemapKey);
    if (!mapContract) {
      throw new Error(
        `District '${district.id}' map '${district.tilemapKey}' is not validated.`,
      );
    }

    createWorldMap(this, WORLD_MAP_KEY);
    const collisions = CollisionLayers.fromMap(mapContract);
    const markers = extractWorldMarkers(mapContract);
    if (markers.spawn.contentId !== district.id) {
      throw new Error(
        `Spawn marker '${markers.spawn.contentId}' does not match district '${district.id}'.`,
      );
    }

    this.bridge = new PhaserEventBridge(this.events);
    this.unsubscribeBridge = this.bridge.connectStore(this.store);
    this.events.on(
      BRIDGE_EVENT_NAMES.INPUT_BLOCKED_CHANGED,
      this.onInputBlockedChanged,
    );

    const camera = this.cameras.main;
    camera.setBounds(0, 0, district.bounds.widthPx, district.bounds.heightPx);
    camera.setZoom(2);

    this.playerSprite = this.add
      .image(state.player.x, state.player.y, PLAYER_TEXTURE_KEY)
      .setOrigin(0.5, 1)
      .setFlipX(state.player.facing === 'left')
      .setDepth(state.player.y);

    const targets: InteractionTarget[] = [];
    for (const marker of markers.npcs) {
      const npc = this.content.getNpc(npcId(marker.contentId));
      const textureKey = this.textures.exists(npc.spriteKey)
        ? npc.spriteKey
        : NPC_FALLBACK_TEXTURE_KEY;
      this.add
        .image(marker.x, marker.y, textureKey)
        .setOrigin(0.5, 1)
        .setDepth(marker.y);
      targets.push({
        id: npc.id,
        type: 'npc',
        x: marker.x,
        y: marker.y,
        prompt: `E: Talk to ${npc.name}`,
      });
    }
    for (const marker of markers.suppliers) {
      const supplier = this.content.getSupplier(
        interactionId(marker.contentId),
      );
      this.add
        .image(marker.x, marker.y, SUPPLIER_TEXTURE_KEY)
        .setOrigin(0.5, 1)
        .setDepth(marker.y);
      targets.push({
        id: supplier.id,
        type: 'supplier',
        x: marker.x,
        y: marker.y,
        prompt: `E: Restock from ${supplier.name}`,
      });
    }
    for (const marker of markers.charities) {
      const charity = this.content.getCharity(interactionId(marker.contentId));
      this.add
        .image(marker.x, marker.y, CHARITY_TEXTURE_KEY)
        .setOrigin(0.5, 1)
        .setDepth(marker.y);
      targets.push({
        id: charity.id,
        type: 'charity',
        x: marker.x,
        y: marker.y,
        prompt: `E: Donate to ${charity.name}`,
      });
    }

    this.playerController = new PlayerController({
      x: state.player.x,
      y: state.player.y,
      facing: state.player.facing,
      isWalkable: (x, y) => collisions.isWalkable(x, y),
    });

    this.interactionController = new InteractionController({
      targets,
      defaultRadius: district.interactionRadiusPx,
      beforeActivate: () => {
        this.store.flushPlayerTransform();
      },
      onActivate: this.bridge.createInteractionHandler(),
    });
    this.interactionController.setBlocked(this.bridge.isInputBlocked());

    this.inputMap = new InputMap();

    this.promptText = this.add
      .text(0, 0, '', {
        fontFamily: 'monospace',
        fontSize: '8px',
        color: '#fff0f6',
        backgroundColor: '#261437',
        padding: { x: 2, y: 1 },
      })
      .setOrigin(0.5, 1)
      .setDepth(1000)
      .setVisible(false);

    camera.centerOn(this.playerSprite.x, this.playerSprite.y);
    camera.startFollow(this.playerSprite, true, 0.15, 0.15);

    this.events.once('shutdown', () => {
      this.store.flushPlayerTransform();
      this.inputMap.destroy();
      this.unsubscribeBridge?.();
      this.events.off(
        BRIDGE_EVENT_NAMES.INPUT_BLOCKED_CHANGED,
        this.onInputBlockedChanged,
      );
    });

    this.scene.launch('UIScene');
  }

  override update(_time: number, delta: number): void {
    if (!this.playerController || !this.store) return;
    const state = this.store.getState();
    const statusBlocked = state.status !== 'playing';
    const blocked =
      statusBlocked ||
      this.bridge.isInputBlocked() ||
      this.interactionController.isBlocked();

    const interactPressed = this.inputMap.consumeInteract();
    const movementInput = this.inputMap.getMovementInput();
    const previousFacing = this.playerController.facing;
    const result = this.playerController.update(delta, movementInput, blocked);

    if (result.x !== this.playerSprite.x || result.y !== this.playerSprite.y) {
      this.playerSprite.setPosition(result.x, result.y);
      this.playerSprite.setDepth(result.y);
    }
    if (result.facing !== previousFacing) {
      this.store.setPlayerFacing(result.facing);
      this.playerSprite.setFlipX(result.facing === 'left');
    }
    if (result.movedX || result.movedY || result.facing !== previousFacing) {
      this.store.setTransientPlayerTransform({
        x: result.x,
        y: result.y,
        facing: result.facing,
      });
    }

    this.syncAccumulatorMs += delta;
    if (this.syncAccumulatorMs >= TRANSFORM_SYNC_INTERVAL_MS) {
      this.store.flushPlayerTransform();
      this.syncAccumulatorMs = 0;
    }

    const prompt = this.interactionController.update({
      x: result.x,
      y: result.y,
    });
    if (prompt && !blocked) {
      this.promptText
        .setText(prompt.text)
        .setPosition(prompt.target.x, prompt.target.y - 20)
        .setVisible(true);
    } else {
      this.promptText.setVisible(false);
    }

    if (interactPressed && !blocked) {
      this.interactionController.activateNearest({
        x: result.x,
        y: result.y,
      });
    }
  }
}
