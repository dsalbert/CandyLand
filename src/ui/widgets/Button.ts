import Phaser from 'phaser';
import { COLORS } from '../theme/colors';
import { FONT_SIZE_BODY } from '../theme/typography';
import { BUTTON_HEIGHT } from '../theme/layout';
import type { UiControl } from '../controls';
import { Label } from './Label';

export type ButtonKind = 'default' | 'primary' | 'danger';

export interface ButtonOptions {
  id?: string;
  label: string;
  width?: number;
  height?: number;
  kind?: ButtonKind;
  enabled?: boolean;
  fontSize?: number;
  onClick?: () => void;
}

/**
 * Focusable canvas button supporting mouse hover/click and keyboard activation
 * through the owning screen's focus manager.
 */
export class Button extends Phaser.GameObjects.Container implements UiControl {
  readonly id: string;
  private readonly background: Phaser.GameObjects.Rectangle;
  private readonly text: Label;
  private readonly buttonWidth: number;
  private readonly buttonHeight: number;
  private readonly kind: ButtonKind;
  private onClick: (() => void) | undefined;
  private enabled: boolean;
  private focused = false;
  private hovered = false;
  private focusRequester: (() => void) | undefined;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    options: ButtonOptions,
  ) {
    super(scene, x, y);
    this.id = options.id ?? options.label;
    this.buttonWidth = options.width ?? 120;
    this.buttonHeight = options.height ?? BUTTON_HEIGHT;
    this.kind = options.kind ?? 'default';
    this.enabled = options.enabled ?? true;
    this.onClick = options.onClick;

    this.background = new Phaser.GameObjects.Rectangle(
      scene,
      0,
      0,
      this.buttonWidth,
      this.buttonHeight,
      COLORS.panelAlt,
      1,
    ).setOrigin(0, 0);
    this.background.setInteractive({ useHandCursor: true });
    this.text = new Label(
      scene,
      this.buttonWidth / 2,
      this.buttonHeight / 2,
      options.label,
      {
        size: options.fontSize ?? FONT_SIZE_BODY,
        originX: 0.5,
        originY: 0.5,
      },
    );

    this.add([this.background, this.text]);
    this.setSize(this.buttonWidth, this.buttonHeight);
    scene.add.existing(this);
    this.updateVisual();

    this.background.on('pointerover', () => {
      this.hovered = true;
      this.updateVisual();
    });
    this.background.on('pointerout', () => {
      this.hovered = false;
      this.updateVisual();
    });
    this.background.on('pointerdown', () => {
      if (!this.enabled) return;
      this.requestFocus();
      this.activate();
    });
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

  setOnClick(onClick: (() => void) | undefined): void {
    this.onClick = onClick;
  }

  setLabel(label: string): void {
    this.text.setText(label);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.focusRequester && !enabled) {
      // Keep current focus state; screens skip disabled controls on activation.
    }
    this.updateVisual();
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  focus(): void {
    this.focused = true;
    this.updateVisual();
  }

  blur(): void {
    this.focused = false;
    this.hovered = false;
    this.updateVisual();
  }

  activate(): void {
    if (!this.enabled) return;
    this.onClick?.();
  }

  private updateVisual(): void {
    let fill: number = COLORS.panelAlt;
    let border: number = COLORS.border;
    let borderWidth = 1;
    let textTint: number = COLORS.text;

    if (this.kind === 'primary') {
      fill = COLORS.accentDark;
      border = COLORS.accent;
    } else if (this.kind === 'danger') {
      fill = COLORS.borderDim;
      border = COLORS.danger;
    }

    if (this.hovered) {
      fill = COLORS.panelRaised;
    }
    if (this.focused) {
      border = COLORS.focus;
      borderWidth = 2;
    }
    if (!this.enabled) {
      fill = COLORS.hpBackdrop;
      border = COLORS.borderDim;
      textTint = COLORS.textDim;
    }

    this.background.setFillStyle(fill, 1);
    this.background.setStrokeStyle(borderWidth, border, 1);
    this.text.setTint(textTint);
    this.setAlpha(this.enabled ? 1 : 0.72);
  }
}
