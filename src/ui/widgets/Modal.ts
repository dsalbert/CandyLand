import Phaser from 'phaser';
import { COLORS } from '../theme/colors';
import { GAME_HEIGHT, GAME_WIDTH } from '../theme/layout';
import type { FocusDirection } from '../controls';
import { Button, type ButtonKind } from './Button';
import { Label } from './Label';
import { Panel } from './Panel';
import { wrapTextLimited } from '../text';

export interface ModalButtonSpec {
  id: string;
  label: string;
  kind?: ButtonKind;
  onClick: () => void;
}

export interface ModalOptions {
  title: string;
  message: string;
  width?: number;
  height?: number;
  buttons: ModalButtonSpec[];
}

/**
 * Centered confirmation/dialog overlay with its own button focus loop.
 * Covers the full canvas with an interactive backdrop so clicks cannot reach
 * underlying screens.
 */
export class Modal extends Phaser.GameObjects.Container {
  private readonly buttons: Button[] = [];
  private readonly messageLabel: Label;
  private readonly dialogHeight: number;
  private focusIndex = 0;
  private backdrop: Phaser.GameObjects.Rectangle;

  constructor(scene: Phaser.Scene, options: ModalOptions) {
    super(scene, 0, 0);
    const width = options.width ?? 320;
    const height = options.height ?? 148;
    this.dialogHeight = height;
    this.backdrop = new Phaser.GameObjects.Rectangle(
      scene,
      0,
      0,
      GAME_WIDTH,
      GAME_HEIGHT,
      COLORS.overlay,
      0.55,
    ).setOrigin(0, 0);
    this.backdrop.setInteractive();

    const x = Math.round((GAME_WIDTH - width) / 2);
    const y = Math.round((GAME_HEIGHT - height) / 2);
    const panel = new Panel(scene, x, y, width, height, {
      fillColor: COLORS.panel,
      borderColor: COLORS.accent,
      borderWidth: 2,
    });
    const title = new Label(scene, x + 12, y + 10, options.title, {
      size: 16,
      tint: COLORS.accent,
    });
    const maxMessageChars = Math.max(20, Math.floor((width - 24) / 6));
    this.messageLabel = new Label(
      scene,
      x + 12,
      y + 38,
      wrapTextLimited(options.message, maxMessageChars, 3),
      { size: 8, tint: COLORS.text },
    );

    this.add([this.backdrop, panel, title, this.messageLabel]);

    const buttonHeight = 24;
    const gap = 8;
    const totalButtonWidth = width - 24;
    const count = Math.max(1, options.buttons.length);
    const buttonWidth = Math.floor(
      (totalButtonWidth - gap * (count - 1)) / count,
    );
    const buttonY = y + height - buttonHeight - 12;
    options.buttons.forEach((spec, index) => {
      const button = new Button(
        scene,
        x + 12 + index * (buttonWidth + gap),
        buttonY,
        {
          id: spec.id,
          label: spec.label,
          width: buttonWidth,
          height: buttonHeight,
          ...(spec.kind ? { kind: spec.kind } : {}),
          onClick: spec.onClick,
        },
      );
      button.setFocusRequester(() => {
        this.setFocusIndex(index);
      });
      this.buttons.push(button);
      this.add(button);
    });

    this.setDepth(400);
    scene.add.existing(this);
    this.setFocusIndex(0);
  }

  setMessage(message: string): void {
    const maxChars = 48;
    this.messageLabel.setText(wrapTextLimited(message, maxChars, 3));
  }

  setFocusIndex(index: number): void {
    if (this.buttons.length === 0) return;
    const clamped = Math.min(
      this.buttons.length - 1,
      Math.max(0, Math.round(index)),
    );
    this.focusIndex = clamped;
    this.buttons.forEach((button, i) => {
      if (i === clamped) button.focus();
      else button.blur();
    });
  }

  getFocusedButtonId(): string | undefined {
    return this.buttons[this.focusIndex]?.id;
  }

  handleDirection(direction: FocusDirection): boolean {
    if (this.buttons.length === 0) return true;
    if (direction === 'left' || direction === 'up') {
      this.setFocusIndex((this.focusIndex - 1 + this.buttons.length) % this.buttons.length);
      return true;
    }
    if (direction === 'right' || direction === 'down') {
      this.setFocusIndex((this.focusIndex + 1) % this.buttons.length);
      return true;
    }
    return false;
  }

  activateFocused(): void {
    this.buttons[this.focusIndex]?.activate();
  }

  getPreferredHeight(): number {
    return this.dialogHeight;
  }
}
