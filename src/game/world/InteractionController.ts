import type { WorldMarkerKind } from './map-markers';

export type InteractionTargetType = Exclude<WorldMarkerKind, 'spawn'> | 'exit';

export interface WorldPosition {
  x: number;
  y: number;
}

export interface InteractionTarget {
  id: string;
  type: InteractionTargetType;
  x: number;
  y: number;
  prompt: string;
  /** Per-target configured interaction radius; falls back to the district radius. */
  radius?: number;
}

export interface InteractionPrompt {
  target: InteractionTarget;
  text: string;
  distance: number;
}

export interface InteractionActivation {
  targetId: string;
  targetType: InteractionTargetType;
}

export interface InteractionControllerOptions {
  targets: readonly InteractionTarget[];
  defaultRadius: number;
  beforeActivate?: () => void;
  onActivate?: (activation: InteractionActivation) => void;
}

export class InteractionController {
  private readonly targets: readonly InteractionTarget[];
  private readonly defaultRadius: number;
  private readonly beforeActivate: (() => void) | undefined;
  private readonly onActivate: ((activation: InteractionActivation) => void) | undefined;
  private blocked = false;
  private activeTarget: InteractionTarget | null = null;
  private activePrompt: InteractionPrompt | null = null;

  constructor(options: InteractionControllerOptions) {
    this.targets = options.targets;
    this.defaultRadius = options.defaultRadius;
    this.beforeActivate = options.beforeActivate;
    this.onActivate = options.onActivate;
  }

  setBlocked(blocked: boolean): void {
    this.blocked = blocked;
    if (blocked) {
      this.activeTarget = null;
      this.activePrompt = null;
    }
  }

  isBlocked(): boolean {
    return this.blocked;
  }

  /**
   * Recomputes the nearest valid in-range interaction target and prompt.
   * Returns null while a blocking modal/interaction flag is active.
   */
  update(player: WorldPosition): InteractionPrompt | null {
    if (this.blocked) {
      this.activeTarget = null;
      this.activePrompt = null;
      return null;
    }

    let nearest: InteractionTarget | null = null;
    let nearestDistanceSq = Infinity;
    for (const target of this.targets) {
      const radius = target.radius ?? this.defaultRadius;
      const dx = target.x - player.x;
      const dy = target.y - player.y;
      const distanceSq = dx * dx + dy * dy;
      if (distanceSq <= radius * radius && distanceSq < nearestDistanceSq) {
        nearest = target;
        nearestDistanceSq = distanceSq;
      }
    }

    if (!nearest) {
      this.activeTarget = null;
      this.activePrompt = null;
      return null;
    }

    this.activeTarget = nearest;
    this.activePrompt = {
      target: nearest,
      text: nearest.prompt,
      distance: Math.sqrt(nearestDistanceSq),
    };
    return this.activePrompt;
  }

  getPrompt(): InteractionPrompt | null {
    return this.activePrompt;
  }

  getActiveTarget(): InteractionTarget | null {
    return this.activeTarget;
  }

  /**
   * Activates the current nearest in-range target on an edge-triggered Interact.
   * The world layer only forwards identifier/type; gameplay rules stay in the UI/core.
   */
  activateNearest(player?: WorldPosition): InteractionActivation | null {
    if (this.blocked) return null;
    if (player) this.update(player);
    const target = this.activeTarget;
    if (!target) return null;
    this.beforeActivate?.();
    const activation: InteractionActivation = {
      targetId: target.id,
      targetType: target.type,
    };
    this.onActivate?.(activation);
    return activation;
  }
}
