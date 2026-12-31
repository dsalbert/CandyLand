import Phaser from 'phaser';
import type { ContentRegistry } from '@core/content/ContentRegistry';
import type { GameState } from '@core/state/GameState';
import type { BuildingId, DistrictId } from '@core/types/ids';
import { GameStore } from '../GameStore';
import { PhaserEventBridge } from '../PhaserEventBridge';
import { getGameContext } from '../gameContext';
import type { InputMap } from '../input/InputMap';
import type { WorldInputState } from '../WorldInputState';
import type { CollisionLayers } from '../world/CollisionLayers';
import {
  buildDistrictWorld,
  type DistrictEntity,
} from '../world/district-world';
import type { InteractionTarget } from '../world/InteractionController';
import { buildInteriorWorld } from '../world/interior-world';
import { InteractionController } from '../world/InteractionController';
import { createWorldMap, type LoadedWorldMap } from '../world/MapLoader';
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
  private worldInput!: WorldInputState;
  private playerController: PlayerController | undefined;
  private interactionController: InteractionController | undefined;
  private playerSprite: Phaser.GameObjects.Image | undefined;
  private loadedMap: LoadedWorldMap | undefined;
  private entitySprites: Phaser.GameObjects.Image[] = [];
  private activeDistrictId: DistrictId | undefined;
  private activeInteriorId: BuildingId | undefined;
  private syncAccumulatorMs = 0;
  private unsubscribeBridge: (() => void) | undefined;
  private unsubscribeWorldInput: (() => void) | undefined;
  private lastPromptText = '';

  constructor() {
    super({ key: 'WorldScene' });
  }

  create(): void {
    const context = getGameContext(this.registry);
    this.store = context.store;
    this.content = context.content;
    this.inputMap = context.inputMap;
    this.worldInput = context.worldInput;

    this.bridge = new PhaserEventBridge(this.events);
    this.unsubscribeBridge = this.bridge.connectStore(this.store);
    this.bridge.setInputBlocked(this.worldInput.isBlocked());
    this.cameras.main.setZoom(2);

    this.loadLocation(this.store.getState());

    this.events.on('resume', this.handleResume, this);
    this.events.once('shutdown', this.handleShutdown);

    this.scene.launch('UIScene');
  }

  private readonly handleResume = (): void => {
    this.syncFromState();
  };

  /**
   * Scene shutdown is owned by Phaser for cameras/display objects/listeners,
   * so only flush simulation transforms and detach subscriptions/references.
   */
  private readonly handleShutdown = (): void => {
    try {
      this.events.off('resume', this.handleResume, this);
      if (this.store?.hasActiveSession()) {
        this.store.flushPlayerTransform();
      }
    } finally {
      this.unsubscribeWorldInput?.();
      this.unsubscribeWorldInput = undefined;
      this.unsubscribeBridge?.();
      this.unsubscribeBridge = undefined;
      this.playerController = undefined;
      this.interactionController = undefined;
      this.playerSprite = undefined;
      this.loadedMap = undefined;
      this.entitySprites = [];
      this.activeDistrictId = undefined;
      this.activeInteriorId = undefined;
      this.lastPromptText = '';
    }
  };

  /** Map-switch cleanup while the scene is still live. */
  private disposeDistrict(): void {
    this.unsubscribeWorldInput?.();
    this.unsubscribeWorldInput = undefined;
    try {
      this.cameras.main?.stopFollow();
      for (const sprite of this.entitySprites) {
        sprite.destroy();
      }
      this.playerSprite?.destroy();
      this.loadedMap?.map.destroy();
    } finally {
      this.entitySprites = [];
      this.playerSprite = undefined;
      this.loadedMap = undefined;
      this.playerController = undefined;
      this.interactionController = undefined;
      this.activeDistrictId = undefined;
      this.activeInteriorId = undefined;
      if (this.lastPromptText !== '' && this.bridge) {
        this.lastPromptText = '';
        this.bridge.emitPromptChanged('');
      }
    }
  }

  private loadLocation(state: GameState): void {
    this.disposeDistrict();
    let mapKey: string;
    let bounds: { widthPx: number; heightPx: number };
    let collisions: CollisionLayers;
    let targets: InteractionTarget[];
    let entities: DistrictEntity[] = [];
    let defaultRadius: number;

    if (state.player.interiorId !== undefined) {
      const interior = buildInteriorWorld(this.content, state.player.interiorId);
      this.activeDistrictId = interior.building.districtId;
      this.activeInteriorId = interior.building.id;
      mapKey = interior.building.interiorTilemapKey;
      bounds = interior.building.interiorBounds;
      collisions = interior.collisions;
      targets = interior.targets;
      defaultRadius = this.content.getDistrict(
        interior.building.districtId,
      ).interactionRadiusPx;
    } else {
      const world = buildDistrictWorld(this.content, state.player.districtId);
      this.activeDistrictId = world.district.id;
      this.activeInteriorId = undefined;
      mapKey = world.district.tilemapKey;
      bounds = world.district.bounds;
      collisions = world.collisions;
      targets = world.targets;
      entities = world.entities;
      defaultRadius = world.district.interactionRadiusPx;
    }

    this.loadedMap = createWorldMap(this, mapKey);

    const camera = this.cameras.main;
    camera.setBounds(0, 0, bounds.widthPx, bounds.heightPx);
    camera.setZoom(2);

    this.playerSprite = this.add
      .image(state.player.x, state.player.y, PLAYER_TEXTURE_KEY)
      .setOrigin(0.5, 1)
      .setFlipX(state.player.facing === 'left')
      .setDepth(state.player.y);
    this.entitySprites = [];

    for (const entity of entities) {
      let textureKey: string;
      if (entity.kind === 'npc') {
        textureKey =
          entity.spriteKey && this.textures.exists(entity.spriteKey)
            ? entity.spriteKey
            : NPC_FALLBACK_TEXTURE_KEY;
      } else if (entity.kind === 'supplier') {
        textureKey = SUPPLIER_TEXTURE_KEY;
      } else {
        textureKey = CHARITY_TEXTURE_KEY;
      }
      const sprite = this.add
        .image(entity.x, entity.y, textureKey)
        .setOrigin(0.5, 1)
        .setDepth(entity.y);
      this.entitySprites.push(sprite);
    }

    this.playerController = new PlayerController({
      x: state.player.x,
      y: state.player.y,
      facing: state.player.facing,
      isWalkable: (x, y) => collisions.isWalkable(x, y),
    });

    this.interactionController = new InteractionController({
      targets,
      defaultRadius,
      beforeActivate: () => {
        this.store.flushPlayerTransform();
      },
      onActivate: this.bridge.createInteractionHandler(),
    });
    this.interactionController.setBlocked(this.worldInput.isBlocked());
    this.unsubscribeWorldInput = this.worldInput.subscribe((blocked) => {
      this.interactionController?.setBlocked(blocked);
      this.bridge?.setInputBlocked(blocked);
      if (blocked && this.lastPromptText !== '') {
        this.lastPromptText = '';
        this.bridge?.emitPromptChanged('');
      }
    });
    this.bridge.setInputBlocked(this.worldInput.isBlocked());

    camera.centerOn(this.playerSprite.x, this.playerSprite.y);
    camera.startFollow(this.playerSprite, true, 0.15, 0.15);
    this.syncAccumulatorMs = 0;
    this.syncFromState();
  }

  /** Called by UIScene when a world Interact key is routed to world context. */
  activateNearbyInteraction(): boolean {
    if (!this.interactionController || !this.playerController) return false;
    const state = this.store.getState();
    if (state.status !== 'playing' || this.worldInput.isBlocked()) {
      return false;
    }
    const activation = this.interactionController.activateNearest(
      this.playerController.getTransform(),
    );
    return activation !== null;
  }

  /** Re-synchronizes the active district/interior view after new/load/travel or enter/exit. */
  syncFromState(): void {
    if (!this.store || !this.content) return;
    const state = this.store.getState();
    if (
      this.activeDistrictId !== state.player.districtId ||
      this.activeInteriorId !== state.player.interiorId ||
      !this.playerController ||
      !this.playerSprite ||
      !this.interactionController
    ) {
      this.loadLocation(state);
      return;
    }
    const player = state.player;
    this.playerController.setTransform({
      x: player.x,
      y: player.y,
      facing: player.facing,
    });
    this.playerSprite
      .setPosition(player.x, player.y)
      .setDepth(player.y)
      .setFlipX(player.facing === 'left');
    this.syncAccumulatorMs = 0;
    this.cameras.main.centerOn(player.x, player.y);
    const prompt = this.interactionController.update({
      x: player.x,
      y: player.y,
    });
    this.emitPrompt(prompt ? prompt.text : '');
  }

  private emitPrompt(text: string): void {
    if (text === this.lastPromptText) return;
    this.lastPromptText = text;
    this.bridge?.emitPromptChanged(text);
  }

  override update(_time: number, delta: number): void {
    if (!this.playerController || !this.store || !this.playerSprite || !this.interactionController) {
      return;
    }
    const state = this.store.getState();
    if (
      state.player.districtId !== this.activeDistrictId ||
      state.player.interiorId !== this.activeInteriorId
    ) {
      this.loadLocation(state);
      return;
    }
    const statusBlocked = state.status !== 'playing';
    const blocked =
      statusBlocked ||
      this.worldInput.isBlocked() ||
      this.interactionController.isBlocked();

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
    const promptText = prompt && !blocked ? prompt.text : '';
    this.emitPrompt(promptText);
  }
}
