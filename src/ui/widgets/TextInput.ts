import Phaser from 'phaser';
import { COLORS } from '../theme/colors';
import type { UiControl } from '../controls';
import { Label } from './Label';

export interface TextInputOptions {
  id?: string;
  value?: string;
  placeholder?: string;
  maxLength?: number;
  width?: number;
  height?: number;
  allowedChars?: RegExp;
  enabled?: boolean;
  onChange?: (value: string) => void;
}

/**
 * Canvas-native text field for numeric charity entry and the DEV-only seed
 * input. Printable key tokens and backspace are routed from InputMap.
 */
export class TextInput
  extends Phaser.GameObjects.Container
  implements UiControl
{
  readonly id: string;
  private readonly inputWidth: number;
  private readonly inputHeight: number;
  private readonly background: Phaser.GameObjects.Rectangle;
  private readonly valueLabel: Label;
  private readonly placeholder: string;
  private readonly maxLength: number;
  private readonly allowedChars: RegExp | undefined;
  private inputValue: string;
  private enabled: boolean;
  private focused = false;
  private onChange: ((value: string) => void) | undefined;
  private focusRequester: (() => void) | undefined;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    options: TextInputOptions = {},
  ) {
    super(scene, x, y);
    this.id = options.id ?? 'text-input';
    this.inputWidth = options.width ?? 120;
    this.inputHeight = options.height ?? 24;
    this.inputValue = options.value ?? '';
    this.placeholder = options.placeholder ?? '';
    this.maxLength = options.maxLength ?? 16;
    this.allowedChars = options.allowedChars;
    this.enabled = options.enabled ?? true;
    this.onChange = options.onChange;

    this.background = new Phaser.GameObjects.Rectangle(
      scene,
      0,
      0,
      this.inputWidth,
      this.inputHeight,
      COLORS.hpBackdrop,
      1,
    ).setOrigin(0, 0);
    this.background.setInteractive({ useHandCursor: true });
    this.valueLabel = new Label(
      scene,
      6,
      this.inputHeight / 2,
      this.inputValue,
      { originX: 0, originY: 0.5 },
    );
    this.add([this.background, this.valueLabel]);
    this.setSize(this.inputWidth, this.inputHeight);
    scene.add.existing(this);
    this.background.on('pointerdown', () => {
      this.requestFocus();
    });
    this.updateVisual();
  }

  private requestFocus(): void {
    if (this.focusRequester) {
      this.focusRequester();
    } else {
      this.focus();
    }
  }

  setFocusRequester(requester: () => void): void {
    this.focusRequester = requester;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isTextEntry(): boolean {
    return true;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.updateVisual();
  }

  getValue(): string {
    return this.inputValue;
  }

  setValue(value: string): void {
    this.inputValue = value.slice(0, this.maxLength);
    this.updateVisual();
    this.onChange?.(this.inputValue);
  }

  handleTextToken(token: string): void {
    if (!this.enabled) return;
    if (token === '\b') {
      if (this.inputValue.length === 0) return;
      this.inputValue = this.inputValue.slice(0, -1);
      this.updateVisual();
      this.onChange?.(this.inputValue);
      return;
    }
    if (token.length !== 1) return;
    if (this.allowedChars && !this.allowedChars.test(token)) return;
    if (this.inputValue.length >= this.maxLength) return;
    this.inputValue += token;
    this.updateVisual();
    this.onChange?.(this.inputValue);
  }

  focus(): void {
    this.focused = true;
    this.updateVisual();
  }

  blur(): void {
    this.focused = false;
    this.updateVisual();
  }

  activate(): void {
    // Enter on a text field is handled by the screen (ignored/submit).
  }

  private updateVisual(): void {
    const shown =
      this.inputValue.length > 0
        ? this.inputValue
        : this.placeholder;
    let text = shown;
    if (this.focused && this.enabled) {
      text = `${shown}${this.inputValue.length > 0 ? '_' : '_'}`;
    }
    this.valueLabel.setText(text);
    this.valueLabel.setTint(
      this.enabled
        ? this.inputValue.length > 0
          ? COLORS.text
          : COLORS.textDim
        : COLORS.textDim,
    );
    this.background.setStrokeStyle(
      this.focused ? 2 : 1,
      this.focused ? COLORS.focus : COLORS.border,
      1,
    );
    this.setAlpha(this.enabled ? 1 : 0.65);
  }
}
