import Phaser from 'phaser';
import { COLORS } from '../theme/colors';
import type { FocusDirection, UiControl } from '../controls';
import { Label } from './Label';

export interface QuantitySelectorOptions {
  id?: string;
  min?: number;
  max?: number;
  value?: number;
  width?: number;
  height?: number;
  enabled?: boolean;
  onChange?: (value: number) => void;
}

/**
 * Compact integer quantity control: mouse minus/plus hit zones plus keyboard
 * left/right adjustment when focused.
 */
export class QuantitySelector
  extends Phaser.GameObjects.Container
  implements UiControl
{
  readonly id: string;
  private readonly selectorWidth: number;
  private readonly selectorHeight: number;
  private readonly background: Phaser.GameObjects.Rectangle;
  private readonly minusZone: Phaser.GameObjects.Rectangle;
  private readonly plusZone: Phaser.GameObjects.Rectangle;
  private readonly minusLabel: Label;
  private readonly plusLabel: Label;
  private readonly valueLabel: Label;
  private minValue: number;
  private maxValue: number;
  private currentValue: number;
  private enabled: boolean;
  private focused = false;
  private onChange: ((value: number) => void) | undefined;
  private focusRequester: (() => void) | undefined;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    options: QuantitySelectorOptions = {},
  ) {
    super(scene, x, y);
    this.id = options.id ?? 'quantity';
    this.selectorWidth = options.width ?? 132;
    this.selectorHeight = options.height ?? 24;
    this.minValue = options.min ?? 0;
    this.maxValue = Math.max(this.minValue, options.max ?? 99);
    this.currentValue = this.clamp(options.value ?? this.minValue);
    this.enabled = options.enabled ?? true;
    this.onChange = options.onChange;

    this.background = new Phaser.GameObjects.Rectangle(
      scene,
      0,
      0,
      this.selectorWidth,
      this.selectorHeight,
      COLORS.hpBackdrop,
      1,
    ).setOrigin(0, 0);
    this.background.setStrokeStyle(1, COLORS.border, 1);

    const zoneWidth = 24;
    this.minusZone = new Phaser.GameObjects.Rectangle(
      scene,
      0,
      0,
      zoneWidth,
      this.selectorHeight,
      COLORS.panelAlt,
      1,
    ).setOrigin(0, 0);
    this.plusZone = new Phaser.GameObjects.Rectangle(
      scene,
      this.selectorWidth - zoneWidth,
      0,
      zoneWidth,
      this.selectorHeight,
      COLORS.panelAlt,
      1,
    ).setOrigin(0, 0);
    this.minusZone.setInteractive({ useHandCursor: true });
    this.plusZone.setInteractive({ useHandCursor: true });

    this.minusLabel = new Label(scene, zoneWidth / 2, this.selectorHeight / 2, '-', {
      originX: 0.5,
      originY: 0.5,
    });
    this.plusLabel = new Label(
      scene,
      this.selectorWidth - zoneWidth / 2,
      this.selectorHeight / 2,
      '+',
      { originX: 0.5, originY: 0.5 },
    );
    this.valueLabel = new Label(
      scene,
      this.selectorWidth / 2,
      this.selectorHeight / 2,
      String(this.currentValue),
      { originX: 0.5, originY: 0.5 },
    );

    this.add([
      this.background,
      this.minusZone,
      this.plusZone,
      this.minusLabel,
      this.plusLabel,
      this.valueLabel,
    ]);
    this.setSize(this.selectorWidth, this.selectorHeight);
    scene.add.existing(this);
    this.updateVisual();

    this.minusZone.on('pointerdown', () => {
      this.requestFocus();
      this.changeBy(-1);
    });
    this.plusZone.on('pointerdown', () => {
      this.requestFocus();
      this.changeBy(1);
    });
  }

  private clamp(value: number): number {
    if (!Number.isFinite(value)) return this.minValue;
    return Math.min(this.maxValue, Math.max(this.minValue, Math.round(value)));
  }

  private requestFocus(): void {
    if (this.focusRequester) {
      this.focusRequester();
    } else {
      this.focus();
    }
  }

  private changeBy(delta: number): void {
    this.setValue(this.currentValue + delta);
  }

  setFocusRequester(requester: () => void): void {
    this.focusRequester = requester;
  }

  setRange(min: number, max: number, value?: number): void {
    this.minValue = Math.round(min);
    this.maxValue = Math.max(this.minValue, Math.round(max));
    this.currentValue = this.clamp(value ?? this.currentValue);
    this.updateVisual();
  }

  setValue(value: number): void {
    const next = this.clamp(value);
    if (next === this.currentValue) {
      this.updateVisual();
      return;
    }
    this.currentValue = next;
    this.updateVisual();
    this.onChange?.(next);
  }

  getValue(): number {
    return this.currentValue;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.updateVisual();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  handleDirection(direction: FocusDirection): boolean {
    if (direction === 'left') {
      if (this.enabled) this.changeBy(-1);
      return true;
    }
    if (direction === 'right') {
      if (this.enabled) this.changeBy(1);
      return true;
    }
    return false;
  }

  activate(): void {
    // Value changes use left/right or the +/- mouse zones; Enter moves on.
  }

  focus(): void {
    this.focused = true;
    this.updateVisual();
  }

  blur(): void {
    this.focused = false;
    this.updateVisual();
  }

  private updateVisual(): void {
    this.valueLabel.setText(String(this.currentValue));
    const atMin = this.currentValue <= this.minValue;
    const atMax = this.currentValue >= this.maxValue;
    const disabled = !this.enabled;

    this.minusLabel.setTint(disabled || atMin ? COLORS.textDim : COLORS.text);
    this.plusLabel.setTint(disabled || atMax ? COLORS.textDim : COLORS.text);
    this.valueLabel.setTint(disabled ? COLORS.textDim : COLORS.text);
    this.background.setStrokeStyle(
      this.focused ? 2 : 1,
      this.focused ? COLORS.focus : COLORS.border,
      1,
    );
    this.setAlpha(disabled ? 0.6 : 1);
  }
}
