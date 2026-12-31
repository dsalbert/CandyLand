import type { Facing } from '@core/types/common';

export interface MovementInput {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

export const NO_MOVEMENT_INPUT: Readonly<MovementInput> = Object.freeze({
  up: false,
  down: false,
  left: false,
  right: false,
});

export const PLAYER_SPEED_PX_PER_SECOND = 80;
export const MAX_FRAME_DELTA_MS = 100;

export interface PlayerTransform {
  x: number;
  y: number;
  facing: Facing;
}

export interface PlayerControllerOptions {
  x: number;
  y: number;
  facing: Facing;
  isWalkable: (x: number, y: number) => boolean;
  speedPxPerSecond?: number;
  maxDeltaMs?: number;
}

export interface PlayerUpdateResult extends PlayerTransform {
  movedX: boolean;
  movedY: boolean;
  blocked: boolean;
}

export function clampFrameDeltaMs(
  deltaMs: number,
  maxDeltaMs = MAX_FRAME_DELTA_MS,
): number {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) return 0;
  return Math.min(deltaMs, maxDeltaMs);
}

export function getMovementVector(input: MovementInput): { x: number; y: number } {
  let x = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  let y = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  if (x !== 0 && y !== 0) {
    x *= Math.SQRT1_2;
    y *= Math.SQRT1_2;
  }
  return { x, y };
}

/**
 * Four-direction facing with horizontal priority on diagonals.
 */
export function getFacingForInput(input: MovementInput): Facing | undefined {
  const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const dy = (input.down ? 1 : 0) - (input.up ? 1 : 0);
  if (dx < 0) return 'left';
  if (dx > 0) return 'right';
  if (dy < 0) return 'up';
  if (dy > 0) return 'down';
  return undefined;
}

export class PlayerController {
  private currentX: number;
  private currentY: number;
  private currentFacing: Facing;
  private readonly isWalkable: (x: number, y: number) => boolean;
  private readonly speedPxPerSecond: number;
  private readonly maxDeltaMs: number;

  constructor(options: PlayerControllerOptions) {
    if (!Number.isFinite(options.x) || !Number.isFinite(options.y)) {
      throw new Error('Player position must be finite.');
    }
    this.currentX = options.x;
    this.currentY = options.y;
    this.currentFacing = options.facing;
    this.isWalkable = options.isWalkable;
    this.speedPxPerSecond =
      options.speedPxPerSecond ?? PLAYER_SPEED_PX_PER_SECOND;
    this.maxDeltaMs = options.maxDeltaMs ?? MAX_FRAME_DELTA_MS;
  }

  get x(): number {
    return this.currentX;
  }

  get y(): number {
    return this.currentY;
  }

  get facing(): Facing {
    return this.currentFacing;
  }

  getTransform(): PlayerTransform {
    return {
      x: this.currentX,
      y: this.currentY,
      facing: this.currentFacing,
    };
  }

  setTransform(transform: PlayerTransform): void {
    if (!Number.isFinite(transform.x) || !Number.isFinite(transform.y)) {
      throw new Error('Player position must be finite.');
    }
    this.currentX = transform.x;
    this.currentY = transform.y;
    this.currentFacing = transform.facing;
  }

  update(
    deltaMs: number,
    input: MovementInput,
    blocked = false,
  ): PlayerUpdateResult {
    if (blocked) {
      return {
        ...this.getTransform(),
        movedX: false,
        movedY: false,
        blocked: true,
      };
    }

    const facing = getFacingForInput(input) ?? this.currentFacing;
    const vector = getMovementVector(input);
    const delta = clampFrameDeltaMs(deltaMs, this.maxDeltaMs);
    const distance = (this.speedPxPerSecond * delta) / 1000;
    let movedX = false;
    let movedY = false;

    if (vector.x !== 0 && distance > 0) {
      const nextX = this.currentX + vector.x * distance;
      if (this.isWalkable(nextX, this.currentY)) {
        this.currentX = nextX;
        movedX = true;
      }
    }
    if (vector.y !== 0 && distance > 0) {
      const nextY = this.currentY + vector.y * distance;
      if (this.isWalkable(this.currentX, nextY)) {
        this.currentY = nextY;
        movedY = true;
      }
    }

    this.currentFacing = facing;
    return {
      ...this.getTransform(),
      movedX,
      movedY,
      blocked:
        (vector.x !== 0 || vector.y !== 0) && !movedX && !movedY,
    };
  }
}
